import { PendingStateService } from './pending-state.service';
import { turnSignal } from '../common/chat-turn';
import { Injectable } from '@nestjs/common';
import type { ChatContext } from './chat-context.service';
import type { IntentEnvelope } from './intent';
import { ToolOrchestratorService } from './tool-orchestrator';
import { UserPreferencesService } from '../preferences/user-preferences.service';
import { coerceToolReply } from './action-receipt.types';
import type { ToolRoutingResult } from './tool-routing.service';
import {
  shouldClearWebSearchLocationPending,
  shouldClearWritingDeskBodyPending,
  shouldResumeWebSearchLocation,
  shouldResumeWritingDeskBody,
} from './pending-policy';

@Injectable()
export class ChatPendingService {
  constructor(
    private readonly toolOrchestrator: ToolOrchestratorService,
    private readonly pendingState: PendingStateService,
    private readonly userPreferences: UserPreferencesService,
  ) {}

  async resolve(
    context: ChatContext,
    trackedOnChunk?: (chunk: string) => void,
    onStatus?: (label: string) => void,
  ): Promise<ToolRoutingResult | null> {
    const {
      userId,
      message,
      pendingAction,
      writingDeskPending,
      envelope,
      userTz,
    } = context;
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
      await this.pendingState.clearPendingAction(userId);

      const priorEnvelope = pendingAction.envelope ?? {};
      const resumedEnvelope = {
        ...priorEnvelope,
        slots: {
          ...(priorEnvelope.slots ?? {}),
          locationHint: location,
          userLocationHint: location,
        },
      } as unknown as IntentEnvelope;

      onStatus?.('Searching the web…');

      if (turnSignal()?.aborted) return null;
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
        await this.pendingState.setPendingAction(userId, {
          type: 'web_search_missing_location',
          message: pendingAction.message,
          envelope: resumedEnvelope,
        });
      }

      return {
        text: reply,
        alreadyStreamed:
          searchResult.kind === 'reply' && !!searchResult.streamed,
      };
    }

    if (
      pendingAction?.type === 'web_search_missing_location' &&
      shouldClearWebSearchLocationPending(envelope?.intent)
    ) {
      await this.pendingState.clearPendingAction(userId);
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

      onStatus?.('Saving to your writing desk…');

      if (turnSignal()?.aborted) return null;
      const saveReply = coerceToolReply(
        await this.toolOrchestrator.handleWritingDeskSaveIntent(
          userId,
          message,
          resumedEnvelope,
        ),
      );
      const reply = saveReply?.text ?? 'Could not save that draft.';

      return {
        text: reply,
        alreadyStreamed: false,
        receipt: saveReply?.receipt,
        confirmPrompt: saveReply?.confirmPrompt,
      };
    }

    if (
      writingDeskPending?.type === 'writing_desk_awaiting_body' &&
      shouldClearWritingDeskBodyPending(envelope?.intent)
    ) {
      await this.pendingState.clearWritingDeskPending(userId);
    }

    return null;
  }
}
