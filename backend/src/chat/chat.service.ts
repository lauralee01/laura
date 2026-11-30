import { Injectable } from '@nestjs/common';
import { LlmChatTurn, LlmService } from '../llm/llm.service';
import { MemoryService } from '../memory/memory.service';
import { GoogleOAuthService } from '../integrations/google/google-oauth.service';
import { AuthService } from '../auth/auth.service';
import { MemoryPersistenceService } from './memory-persistence.service';
import { ChatHistoryService } from './chat-history.service';
import { PendingRequestService } from './pending-request.service';
import { UserPreferencesService } from './user-preferences.service';
import {
  buildPendingHintFromSnapshot,
  IntentShadowService,
  IntentRouterService,
  isConfidenceGatedIntent,
  type IntentEnvelope,
} from './intent';
import { ToolOrchestratorService } from './tool-orchestrator';
import {
  pendingActionsInterruptedByIntent,
  shouldClearWebSearchLocationPending,
  shouldClearWritingDeskBodyPending,
  shouldResumeWebSearchLocation,
  shouldResumeWritingDeskBody,
} from './pending-policy';
import {
  envelopeNeedsMemory,
  shouldSkipMemoryExtract,
} from './memory-policy';
import { buildLauraChatSystemPrompt } from './laura-system-prompt';
import { ToolRoutingService } from './tool-routing.service';
import {
  coerceToolReply,
  type ActionReceipt,
  type ConfirmPrompt,
} from './action-receipt.types';
import { logChatPerf } from './chat-perf';
import type { ToolPendingMap } from './user-pending.types';
import { labelForToolTurn } from './tool-status';
import {
  DEFAULT_MEETING_MINUTES,
  DEFAULT_USER_TONE,
} from './user-prefs.types';
import { inferWritingDeskEnvelopeFromMessage } from './writing-desk-intent-fallback';

type ChatReply = {
  reply: string;
  conversationId?: string;
  /** Completed tool action for the chat UI receipt strip. */
  receipt?: ActionReceipt;
  /** Inline Confirm/Cancel chips for a pending yes/no tool turn. */
  confirmPrompt?: ConfirmPrompt;
};

@Injectable()
export class ChatService {
  constructor(
    private readonly llmService: LlmService,
    private readonly memoryService: MemoryService,
    private readonly toolOrchestrator: ToolOrchestratorService,
    private readonly toolRouting: ToolRoutingService,
    private readonly memoryPersistenceService: MemoryPersistenceService,
    private readonly chatHistoryService: ChatHistoryService,
    private readonly pendingRequestService: PendingRequestService,
    private readonly userPreferences: UserPreferencesService,
    private readonly intentShadowService: IntentShadowService,
    private readonly intentRouter: IntentRouterService,
    private readonly googleOAuthService: GoogleOAuthService,
    private readonly auth: AuthService,
  ) { }

  async replyTo(
    userId: string,
    message: string,
    history?: LlmChatTurn[],
    conversationId?: string,
    onChunk?: (chunk: string) => void,
    signal?: AbortSignal,
    onStatus?: (label: string) => void,
  ): Promise<ChatReply> {
    const requestStart = performance.now();
    let firstTokenMs: number | undefined;
    /*
     * Only tokens actually delivered to the client. On Stop, Gemini may
     * return a longer string than we streamed — persist the visible partial
     * so "continue" history matches the UI instead of duplicating a full reply.
     */
    let streamedVisible = '';

    const trackedOnChunk = onChunk
      ? (chunk: string) => {
        if (signal?.aborted) {
          return;
        }
        if (firstTokenMs === undefined) {
          firstTokenMs = Math.round(performance.now() - requestStart);
        }
        streamedVisible += chunk;
        onChunk(chunk);
      }
      : undefined;

    /*
     * Bootstrap in parallel: conversation row + one user_preferences read
     * (tz, location, pending JSON). Tools are pruned in-memory from that row.
     */
    const bootstrapStart = performance.now();
    const [dbConversationId, getPreferences, account] = await Promise.all([
      this.chatHistoryService.ensureConversation(userId, conversationId),
      userId
        ? this.userPreferences.getChatBootstrap(userId)
        : Promise.resolve({
            timeZone: null as string | null,
            location: null as string | null,
            tone: DEFAULT_USER_TONE,
            defaultMeetingMinutes: DEFAULT_MEETING_MINUTES,
            webSearch: null,
            writingDesk: null,
            tools: {} as ToolPendingMap,
          }),
      // Lets Laura say who she is talking to. A failed lookup should not block the chat.
      userId
        ? this.auth.getUser(userId).catch(() => null)
        : Promise.resolve(null),
    ]);
    const accountEmail = account?.email ?? null;
    const pendingAction = getPreferences.webSearch;
    const writingDeskPending = getPreferences.writingDesk ?? null;
    const userTz = getPreferences.timeZone;
    const storedLocation = getPreferences.location;
    const userTone = getPreferences.tone ?? DEFAULT_USER_TONE;
    const toolPending = userId
      ? await this.pendingRequestService.activateToolsSnapshot(
          userId,
          getPreferences.tools,
        )
      : ({} as ToolPendingMap);
    const bootstrapMs = Math.round(performance.now() - bootstrapStart);
    const ensureConversationMs = bootstrapMs;
    const prefetchMs = bootstrapMs;

    let historyMs = 0;
    let priorTurnsFromDb: LlmChatTurn[] | undefined;
    if (!history && dbConversationId) {
      const historyStart = performance.now();
      priorTurnsFromDb =
        await this.chatHistoryService.listTurnsForLlm(dbConversationId);
      historyMs = Math.round(performance.now() - historyStart);
    }

    const priorTurns: LlmChatTurn[] | undefined = history ?? priorTurnsFromDb;

    // Append user message in background so intent classification is not blocked by SQL insert
    if (dbConversationId) {
      void this.chatHistoryService
        .appendMessage(dbConversationId, 'user', message)
        .catch((e) =>
          console.error('[chat.service] Failed to persist user message:', e),
        );
    }

    const pendingHint = buildPendingHintFromSnapshot({
      tools: toolPending,
      webSearch: pendingAction,
      writingDesk: writingDeskPending,
    });

    /*
     * Speculative Google OAuth during classify — calendar/email intents need
     * it on the tool path; overlapping hides Redis latency behind the LLM.
     */
    const googleConnectedPromise = userId
      ? this.googleOAuthService.isConnected(userId)
      : Promise.resolve(false);

    const intentStart = performance.now();
    const classifyPromise = this.intentRouter
      .classify({
        userMessage: message,
        pendingHint,
        userTimeZone: userTz ?? undefined,
        history: priorTurns,
      })
      .then(
        (result) => ({ ok: true as const, result }),
        (err: unknown) => {
          console.warn(
            '[intent-classify] failed:',
            err instanceof Error ? err.message : String(err),
          );
          return { ok: false as const, result: undefined };
        },
      );

    const [classifyOutcome, googleConnected] = await Promise.all([
      classifyPromise,
      googleConnectedPromise.catch(() => false),
    ]);
    const routingClassifyFailed = !classifyOutcome.ok;
    const classifiedEnvelope = classifyOutcome.ok
      ? classifyOutcome.result
      : undefined;
    /*
     * Classify often fails when Gemini truncates JSON (MAX_TOKENS) after
     * stuffing a long draft into slots.body. Fall back for clear desk phrases.
     */
    const precomputedEnvelope =
      classifiedEnvelope ??
      inferWritingDeskEnvelopeFromMessage(message) ??
      undefined;
    const intentMs = Math.round(performance.now() - intentStart);

    /*
     * Memory retrieve is opt-in via Stage-1 slots.needsMemory. Running after
     * classify avoids the old regex gate and skips embeds on tool/trivial turns.
     */
    let memories: Awaited<
      ReturnType<MemoryService['searchMemories']>
    > = [];
    let memoryMs = 0;
    const memorySkipped = !(
      userId && envelopeNeedsMemory(precomputedEnvelope)
    );
    if (!memorySkipped) {
      const memoryStart = performance.now();
      memories = await this.memoryService.searchMemories({
        userId,
        query: message,
        topK: 3,
      });
      memoryMs = Math.round(performance.now() - memoryStart);
    }

    const envelope = precomputedEnvelope;
    console.log('[intent-classify-local]', {
      userId,
      message,
      envelope,
      routingClassifyFailed,
    });

    /*
     * Web-search location pending: resume only when the classifier still looks
     * like an answer to the city ask. A new calendar/email/datetime topic clears it.
     */
    if (
      pendingAction?.type === 'web_search_missing_location' &&
      shouldResumeWebSearchLocation(envelope?.intent)
    ) {
      const location = message.trim();

      await this.userPreferences.setLocation(userId, location);
      await this.userPreferences.clearPendingAction(userId);

      const priorEnvelope = pendingAction.envelope ?? {};
      const resumedEnvelope = {
        ...priorEnvelope,
        slots: {
          ...(priorEnvelope.slots ?? {}),
          locationHint: location,
          userLocationHint: location,
        },
      } as unknown as IntentEnvelope;

      if (!signal?.aborted) {
        onStatus?.('Searching the web…');
      }

      const searchResult = await this.toolOrchestrator.handleWebSearchIntent(
        userId,
        pendingAction.message,
        resumedEnvelope,
        trackedOnChunk,
        { location, timeZone: userTz },
      );

      const reply =
        searchResult.kind === 'needs_location'
          ? 'Which town or city should I use for this search?'
          : searchResult.text;

      if (searchResult.kind === 'needs_location') {
        await this.userPreferences.setPendingAction(userId, {
          type: 'web_search_missing_location',
          message: pendingAction.message,
          envelope: resumedEnvelope,
        });
      }

      if (dbConversationId) {
        await this.chatHistoryService.appendMessage(
          dbConversationId,
          'assistant',
          reply,
        );
      }

      /*
       * Synthesis may already have streamed; only dump once for
       * needs_location / non-stream paths.
       */
      if (
        trackedOnChunk &&
        !(searchResult.kind === 'reply' && searchResult.streamed)
      ) {
        trackedOnChunk(reply);
      }

      return {
        reply,
        conversationId: dbConversationId ?? undefined,
      };
    }

    if (
      pendingAction?.type === 'web_search_missing_location' &&
      shouldClearWebSearchLocationPending(envelope?.intent)
    ) {
      await this.userPreferences.clearPendingAction(userId);
    }

    /*
     * Writing desk awaiting body: the next paste often classifies as
     * general_chat. Resume the save tool so Laura cannot hallucinate a save.
     */
    if (
      writingDeskPending?.type === 'writing_desk_awaiting_body' &&
      shouldResumeWritingDeskBody(envelope?.intent)
    ) {
      const resumedEnvelope = {
        version: 1,
        intent: 'writing_desk_save',
        confidence: 1,
        confidenceKnown: true,
        missingSlots: [],
        slots: {
          title: writingDeskPending.title,
          tone: writingDeskPending.tone ?? undefined,
          draftId: writingDeskPending.draftId ?? undefined,
          body: message,
        },
      } as IntentEnvelope;

      if (!signal?.aborted) {
        onStatus?.('Saving to your writing desk…');
      }

      const saveReply = coerceToolReply(
        await this.toolOrchestrator.handleWritingDeskSaveIntent(
          userId,
          message,
          resumedEnvelope,
        ),
      );
      const reply = saveReply?.text ?? 'Could not save that draft.';

      if (dbConversationId) {
        await this.chatHistoryService.appendMessage(
          dbConversationId,
          'assistant',
          reply,
        );
      }

      if (trackedOnChunk) {
        trackedOnChunk(reply);
      }

      return {
        reply,
        conversationId: dbConversationId ?? undefined,
        receipt: saveReply?.receipt,
        confirmPrompt: saveReply?.confirmPrompt,
      };
    }

    if (
      writingDeskPending?.type === 'writing_desk_awaiting_body' &&
      shouldClearWritingDeskBodyPending(envelope?.intent)
    ) {
      await this.userPreferences.clearWritingDeskPending(userId);
    }

    const minToolConfidence =
      this.intentRouter.getToolRoutingMinConfidence();
    /*
     * Only a known-low score gates tools. Omitted confidence used to default
     * to 0.5 and incorrectly blocked general_chat with a canned rephrase.
     */
    const isKnownLowConfidence =
      !!envelope &&
      envelope.confidenceKnown &&
      envelope.confidence < minToolConfidence;
    const isGatedToolBlocked =
      !!envelope &&
      isConfidenceGatedIntent(envelope.intent) &&
      isKnownLowConfidence;
    const isChatLikeIntent =
      envelope?.intent === 'general_chat' ||
      envelope?.intent === 'clarify' ||
      isGatedToolBlocked;

    const shadowLog = (e?: IntentEnvelope) => ({
      userId,
      message,
      pendingHint,
      userTimeZone: userTz ?? undefined,
      precomputedEnvelope: e,
      skipDuplicateClassify: routingClassifyFailed,
    });

    const userLocationHint =
      typeof envelope?.slots?.userLocationHint === 'string'
        ? envelope.slots.userLocationHint.trim()
        : '';

    let effectiveLocation = storedLocation;
    if (userId && userLocationHint) {
      effectiveLocation = userLocationHint;
      await this.userPreferences
        .setLocation(userId, userLocationHint)
        .catch(() => undefined);
    }

    /*
     * Pending policy: Stage-1 intent from a different family clears stale
     * tool pending so new topics are not trapped in old multi-turn flows.
     */
    const interruptedActions = pendingActionsInterruptedByIntent(
      toolPending,
      envelope?.intent,
    );
    if (interruptedActions.length > 0) {
      await this.pendingRequestService.clearMany(userId, interruptedActions);
      for (const actionType of interruptedActions) {
        delete toolPending[actionType];
      }
    }

    const routeStart = performance.now();
    const statusLabel = labelForToolTurn(envelope?.intent, toolPending);
    if (statusLabel && !signal?.aborted) {
      onStatus?.(statusLabel);
    }

    const toolResult = await this.toolRouting.resolveToolReply({
      userId,
      message,
      envelope,
      toolPending,
      userTz,
      storedLocation: effectiveLocation,
      conversationId: dbConversationId ?? undefined,
      googleConnected,
      isGatedToolBlocked,
      isChatLikeIntent,
      onChunk: trackedOnChunk,
    });
    const routeMs = Math.round(performance.now() - routeStart);

    if (toolResult !== null) {
      if (trackedOnChunk && !toolResult.alreadyStreamed) {
        trackedOnChunk(toolResult.text);
      }

      const totalMs = Math.round(performance.now() - requestStart);
      logChatPerf({
        type: 'tool',
        intent: envelope?.intent ?? 'unknown',
        ensureConversationMs,
        prefetchMs,
        historyMs,
        intentMs,
        memoryMs,
        memorySkipped,
        routeMs,
        ttftMs: firstTokenMs ?? totalMs,
        totalMs,
      });

      void this.intentShadowService
        .maybeLogLlmIntent(shadowLog(precomputedEnvelope))
        .catch(() => undefined);

      if (dbConversationId) {
        void this.chatHistoryService
          .appendMessage(dbConversationId, 'assistant', toolResult.text)
          .catch((e) =>
            console.error('[chat.service] Failed to persist tool reply:', e),
          );
      }

      if (!shouldSkipMemoryExtract(envelope?.intent, message)) {
        void this.memoryPersistenceService
          .writeExtractedMemoriesIfAny(userId, message)
          .catch((e) => {
            console.log('background memory write failed:', e);
          });
      }

      return {
        reply: toolResult.text,
        conversationId: dbConversationId ?? undefined,
        receipt: toolResult.receipt,
        confirmPrompt: toolResult.confirmPrompt,
      };
    }

    const systemPrompt = buildLauraChatSystemPrompt({
      userTimeZone: userTz,
      storedLocation: effectiveLocation,
      memories,
      intent: envelope?.intent,
      tone: userTone,
      accountEmail,
    });

    const llmStart = performance.now();
    /*
     * Chat replies feel slow when Gemini spends the budget on hidden
     * thinking before the first visible token. Disable thinking here so
     * TTFT tracks answer tokens, not internal deliberation.
     */
    const chatLlmInput = {
      systemPrompt,
      userMessage: message,
      history: priorTurns,
      thinkingBudget: 0 as const,
    };

    if (signal?.aborted) {
      return {
        reply: '',
        conversationId: dbConversationId ?? undefined,
      };
    }

    const reply = trackedOnChunk
      ? await this.llmService.generateStream(
          chatLlmInput,
          trackedOnChunk,
          signal,
        )
      : await this.llmService.generate(chatLlmInput);

    const llmMs = Math.round(performance.now() - llmStart);
    const totalMs = Math.round(performance.now() - requestStart);

    logChatPerf({
      type: 'llm_generation',
      intent: envelope?.intent ?? 'unknown',
      ensureConversationMs,
      prefetchMs,
      historyMs,
      intentMs,
      memoryMs,
      memorySkipped,
      routeMs,
      llmMs,
      ttftMs: firstTokenMs ?? totalMs,
      totalMs,
    });

    const textToPersist = onChunk ? streamedVisible : reply;

    /*
     * Persist whatever the user actually saw — including a Stop-aborted
     * partial — so the next turn's history matches the UI.
     */
    if (dbConversationId && textToPersist.trim()) {
      void this.chatHistoryService
        .appendMessage(dbConversationId, 'assistant', textToPersist)
        .catch((e) =>
          console.error(
            '[chat.service] Failed to persist assistant reply:',
            e,
          ),
        );
    }

    if (
      textToPersist.trim() &&
      !shouldSkipMemoryExtract(envelope?.intent, message)
    ) {
      void this.memoryPersistenceService
        .writeExtractedMemoriesIfAny(userId, message)
        .catch((e) => {
          console.log('background memory write failed:', e);
        });
    }

    return {
      reply: textToPersist,
      conversationId: dbConversationId ?? undefined,
    };
  }
}
