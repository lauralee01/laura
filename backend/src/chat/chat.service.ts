import { chatTurn } from '../common/chat-turn';
import { ChatContextService, type ChatContext } from './chat-context.service';
import { ChatPendingService } from './chat-pending.service';
import { Injectable } from '@nestjs/common';
import { LlmChatTurn, LlmService } from '../llm/llm.service';
import { MemoryPersistenceService } from './memory-persistence.service';
import { ChatHistoryService } from './chat-history.service';
import { PendingRequestService } from './pending-request.service';
import { UserPreferencesService } from '../preferences/user-preferences.service';
import {
  IntentShadowService,
  IntentRouterService,
  isConfidenceGatedIntent,
} from './intent';
import { pendingActionsInterruptedByIntent } from './pending-policy';
import { shouldSkipMemoryExtract } from './memory-policy';
import { buildLauraChatSystemPrompt } from './laura-system-prompt';
import { ToolRoutingService } from './tool-routing.service';
import type { ActionReceipt, ConfirmPrompt } from './action-receipt.types';
import { logChatPerf } from './chat-perf';
import { labelForToolTurn } from './tool-status';

type ChatReply = {
  historyWarning?: string;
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
    private readonly contextService: ChatContextService,
    private readonly pending: ChatPendingService,
    private readonly llmService: LlmService,
    private readonly toolRouting: ToolRoutingService,
    private readonly memoryPersistenceService: MemoryPersistenceService,
    private readonly chatHistoryService: ChatHistoryService,
    private readonly pendingRequestService: PendingRequestService,
    private readonly userPreferences: UserPreferencesService,
    private readonly intentShadowService: IntentShadowService,
    private readonly intentRouter: IntentRouterService,
  ) {}

  async replyTo(
    userId: string,
    message: string,
    history?: LlmChatTurn[],
    conversationId?: string,
    onChunk?: (chunk: string) => void,
    signal?: AbortSignal,
    onStatus?: (label: string) => void,
    approvalId?: string,
  ): Promise<ChatReply> {
    const requestStart = performance.now();
    const id = await this.chatHistoryService.ensureConversation(
      userId,
      conversationId,
    );
    if (!id) throw new Error('Conversation unavailable');
    if (signal?.aborted) return { reply: '', conversationId: id };
    const result = await chatTurn.run(
      { conversationId: id, approvalId, signal },
      () =>
        this.replyInThread(
          userId,
          message,
          id,
          requestStart,
          history,
          onChunk,
          signal,
          onStatus,
        ),
    );

    // All replies, including resumed tools, share one completion boundary.
    if (result.reply.trim()) {
      try {
        await this.chatHistoryService.appendMessage(
          id,
          'assistant',
          result.reply,
        );
      } catch (error) {
        // The tool may already have succeeded. Preserve its receipt and never replay it.
        console.error('[chat] Assistant reply save failed', error);
        return {
          ...result,
          historyWarning:
            'This reply may be missing from chat history. Copy it before refreshing and check any completed actions before retrying.',
        };
      }
    }
    return result;
  }

  private async replyInThread(
    userId: string,
    message: string,
    conversationId: string,
    requestStart: number,
    history?: LlmChatTurn[],
    onChunk?: (chunk: string) => void,
    signal?: AbortSignal,
    onStatus?: (label: string) => void,
  ): Promise<ChatReply> {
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

    const context = await this.contextService.prepare(
      userId,
      message,
      history,
      conversationId,
      Math.round(performance.now() - requestStart),
    );
    if (signal?.aborted) return { reply: '', conversationId };
    const approvalId = chatTurn.getStore()?.approvalId;
    if (
      approvalId &&
      approvalId !== context.toolPending.email_send?.approvalId
    ) {
      const reply =
        'That email approval is no longer current. Check the latest draft in Gmail before trying again.';
      trackedOnChunk?.(reply);
      return { reply, conversationId };
    }
    const {
      conversationId: dbConversationId,
      envelope,
      userTz,
      timings,
    } = context;
    const reportStatus = (label: string) => {
      if (!signal?.aborted) onStatus?.(label);
    };
    const resumed = await this.pending.resolve(
      context,
      trackedOnChunk,
      reportStatus,
    );
    if (signal?.aborted && !resumed?.receipt) {
      return { reply: streamedVisible, conversationId };
    }
    if (resumed) {
      if (!resumed.alreadyStreamed) trackedOnChunk?.(resumed.text);
      return {
        reply: resumed.text,
        conversationId: dbConversationId,
        receipt: resumed.receipt,
        confirmPrompt: resumed.confirmPrompt,
      };
    }

    const { toolResult, routeMs, effectiveLocation } = await this.routeTurn(
      context,
      trackedOnChunk,
      reportStatus,
    );

    // An already-dispatched action can finish after Stop. Preserve its result.
    if (signal?.aborted && !toolResult?.receipt) {
      return { reply: streamedVisible, conversationId };
    }
    let reply: string;
    let llmMs: number | undefined;
    if (toolResult) {
      reply = toolResult.text;
      if (!toolResult.alreadyStreamed) trackedOnChunk?.(reply);
    } else {
      const { memories, userTone, accountEmail, priorTurns } = context;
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

      const generated = trackedOnChunk
        ? await this.llmService.generateStream(
            chatLlmInput,
            trackedOnChunk,
            signal,
          )
        : await this.llmService.generate(chatLlmInput);

      llmMs = Math.round(performance.now() - llmStart);
      // After Stop the model may return more than the client actually saw.
      reply = onChunk ? streamedVisible : generated;
    }

    if (signal?.aborted)
      return { reply, conversationId, receipt: toolResult?.receipt };
    const totalMs = Math.round(performance.now() - requestStart);
    logChatPerf({
      type: toolResult ? 'tool' : 'llm_generation',
      intent: envelope?.intent ?? 'unknown',
      ...timings,
      routeMs,
      ...(toolResult ? {} : { llmMs }),
      ttftMs: firstTokenMs ?? totalMs,
      totalMs,
    });

    if (toolResult) {
      void this.intentShadowService
        .maybeLogLlmIntent({
          userId,
          message,
          pendingHint: context.pendingHint,
          userTimeZone: userTz ?? undefined,
          precomputedEnvelope: envelope,
          skipDuplicateClassify: context.routingClassifyFailed,
        })
        .catch(() => undefined);
    }

    if (toolResult || reply.trim()) {
      this.extractMemories(context);
    }

    return {
      reply,
      conversationId: dbConversationId,
      ...(toolResult && {
        receipt: toolResult.receipt,
        confirmPrompt: toolResult.confirmPrompt,
      }),
    };
  }

  private async routeTurn(
    context: ChatContext,
    trackedOnChunk: ((chunk: string) => void) | undefined,
    reportStatus: (label: string) => void,
  ) {
    const { userId, message, envelope, toolPending, userTz, googleConnected } =
      context;
    const minToolConfidence = this.intentRouter.getToolRoutingMinConfidence();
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

    const userLocationHint =
      typeof envelope?.slots?.userLocationHint === 'string'
        ? envelope.slots.userLocationHint.trim()
        : '';

    let effectiveLocation = context.storedLocation;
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
    if (chatTurn.getStore()?.signal?.aborted) {
      return { toolResult: null, routeMs: 0, effectiveLocation };
    }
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

    if (statusLabel) reportStatus(statusLabel);
    const toolResult = await this.toolRouting.resolveToolReply({
      userId,
      message,
      envelope,
      toolPending,
      userTz,
      storedLocation: effectiveLocation,
      conversationId: context.conversationId,
      googleConnected,
      isGatedToolBlocked,
      isChatLikeIntent,
      onChunk: trackedOnChunk,
    });
    const routeMs = Math.round(performance.now() - routeStart);

    return { toolResult, routeMs, effectiveLocation };
  }

  private extractMemories(context: ChatContext): void {
    const { userId, message, envelope } = context;
    if (!shouldSkipMemoryExtract(envelope?.intent, message)) {
      void this.memoryPersistenceService
        .writeExtractedMemoriesIfAny(userId, message)
        .catch((e) => console.log('background memory write failed:', e));
    }
  }
}
