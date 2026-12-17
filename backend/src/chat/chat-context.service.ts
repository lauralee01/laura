import { turnSignal } from '../common/chat-turn';
import { Injectable } from '@nestjs/common';
import type { LlmChatTurn } from '../llm/llm.service';
import { MemoryService } from '../memory/memory.service';
import { GoogleOAuthService } from '../integrations/google/google-oauth.service';
import { AuthService } from '../auth/auth.service';
import { ChatHistoryService } from './chat-history.service';
import { PendingRequestService } from './pending-request.service';
import { UserPreferencesService } from './user-preferences.service';
import { buildPendingHintFromSnapshot, IntentRouterService } from './intent';
import { envelopeNeedsMemory } from './memory-policy';
import type { ToolPendingMap } from './user-pending.types';
import { DEFAULT_MEETING_MINUTES, DEFAULT_USER_TONE } from './user-prefs.types';
import { inferWritingDeskEnvelopeFromMessage } from './writing-desk-intent-fallback';

@Injectable()
export class ChatContextService {
  constructor(
    private readonly memoryService: MemoryService,
    private readonly chatHistoryService: ChatHistoryService,
    private readonly pendingRequestService: PendingRequestService,
    private readonly userPreferences: UserPreferencesService,
    private readonly intentRouter: IntentRouterService,
    private readonly googleOAuthService: GoogleOAuthService,
    private readonly auth: AuthService,
  ) {}

  async prepare(
    userId: string,
    message: string,
    history?: LlmChatTurn[],
    dbConversationId?: string,
    ensureConversationMs = 0,
  ) {
    /*
     * Bootstrap in parallel: account + one user_preferences read
     * (tz, location, pending JSON). Tools are pruned in-memory from that row.
     */
    const bootstrapStart = performance.now();
    const [preferences, account] = await Promise.all([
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
    const pendingAction = preferences.webSearch;
    const writingDeskPending = preferences.writingDesk ?? null;
    const userTz = preferences.timeZone;
    const storedLocation = preferences.location;
    const userTone = preferences.tone ?? DEFAULT_USER_TONE;
    const toolPending = userId
      ? await this.pendingRequestService.activateToolsSnapshot(
          userId,
          preferences.tools,
        )
      : ({} as ToolPendingMap);
    const bootstrapMs = Math.round(performance.now() - bootstrapStart);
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

    const pendingHint = buildPendingHintFromSnapshot({
      tools: toolPending,
      webSearch: pendingAction,
      writingDesk: writingDeskPending,
    });
    // Overlap classification with the insert, but never dispatch tools before commit.
    const [classification] = await Promise.all([
      this.classify(userId, message, pendingHint, userTz, priorTurns),
      dbConversationId
        ? this.chatHistoryService
            .appendMessage(dbConversationId, 'user', message)
            .catch((error: unknown) => {
              console.error('[chat] User message save failed', error);
              throw new Error(
                'Could not confirm your message was saved. No action was taken. Refresh before retrying.',
              );
            })
        : undefined,
    ]);
    const { envelope, routingClassifyFailed, googleConnected, intentMs } =
      classification;

    /*
     * Memory retrieve is opt-in via Stage-1 slots.needsMemory. Running after
     * classify avoids the old regex gate and skips embeds on tool/trivial turns.
     */
    let memories: Awaited<ReturnType<MemoryService['searchMemories']>> = [];
    let memoryMs = 0;
    const memorySkipped =
      !!turnSignal()?.aborted || !(userId && envelopeNeedsMemory(envelope));
    if (!memorySkipped) {
      const memoryStart = performance.now();
      memories = await this.memoryService.searchMemories({
        userId,
        query: message,
        topK: 3,
      });
      memoryMs = Math.round(performance.now() - memoryStart);
    }

    console.log('[intent-classify-local]', {
      userId,
      message,
      envelope,
      routingClassifyFailed,
    });

    return {
      userId,
      message,
      conversationId: dbConversationId ?? undefined,
      pendingAction,
      writingDeskPending,
      toolPending,
      userTz,
      storedLocation,
      userTone,
      accountEmail,
      priorTurns,
      pendingHint,
      envelope,
      routingClassifyFailed,
      googleConnected,
      memories,
      timings: {
        ensureConversationMs,
        prefetchMs,
        historyMs,
        intentMs,
        memoryMs,
        memorySkipped,
      },
    };
  }

  private async classify(
    userId: string,
    message: string,
    pendingHint: ReturnType<typeof buildPendingHintFromSnapshot>,
    userTz: string | null,
    priorTurns?: LlmChatTurn[],
  ) {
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
          if (!turnSignal()?.aborted)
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

    return {
      envelope: precomputedEnvelope,
      routingClassifyFailed,
      googleConnected,
      intentMs,
    };
  }
}

export type ChatContext = Awaited<ReturnType<ChatContextService['prepare']>>;
