import { Injectable } from '@nestjs/common';
import type { ToolReplyInput } from '../action-receipt.types';
import { EveningWindDownHandler } from './briefing/evening-wind-down.handler';
import { MorningBriefingHandler } from './briefing/morning-briefing.handler';
import { WeeklyReviewHandler } from './briefing/weekly-review.handler';
import { CalendarListHandler } from './calendar/calendar-list.handler';
import { CalendarCreateHandler } from './calendar/calendar-create.handler';
import { CalendarMutationHandler } from './calendar/calendar-mutation.handler';
import { EmailToolHandler } from './email/email-tool.handler';
import { WritingDeskToolHandler } from './writing-desk/writing-desk-tool.handler';
import { WebSearchToolHandler } from './web-search/web-search-tool.handler';
import type {
  WebSearchSessionContext,
  WebSearchToolResult,
} from './web-search/web-search-tool.types';
import { ToolPendingFlowService } from './tool-pending-flow.service';
import type { IntentEnvelope } from '../intent/intent.types';

/**
 * Facade for chat tool actions. Delegates to:
 * - CalendarHandlers — list/create/update/delete via Google Calendar + LLM extractors
 * - {@link EmailToolHandler} — Gmail drafts, send, revise while pending
 * - {@link MorningBriefingHandler} / {@link EveningWindDownHandler} / {@link WeeklyReviewHandler} — rituals
 * - {@link WritingDeskToolHandler} — durable writing artifacts
 * - {@link ToolPendingFlowService} — multi-turn pending state and `set_timezone` resumes
 *
 * ChatService calls these methods directly for LLM-routed intents; `tryHandle` covers everything else.
 */
@Injectable()
export class ToolOrchestratorService {
  constructor(
    private readonly calendarListHandler: CalendarListHandler,
    private readonly calendarCreateHandler: CalendarCreateHandler,
    private readonly calendarMutationHandler: CalendarMutationHandler,
    private readonly emailTools: EmailToolHandler,
    private readonly webSearchTools: WebSearchToolHandler,
    private readonly morningBriefingHandler: MorningBriefingHandler,
    private readonly eveningWindDownHandler: EveningWindDownHandler,
    private readonly weeklyReviewHandler: WeeklyReviewHandler,
    private readonly writingDeskTools: WritingDeskToolHandler,
    private readonly pendingFlow: ToolPendingFlowService,
  ) { }

  handleMorningBriefingIntent(
    userId: string,
    sessionTz: string | null,
    storedLocation: string | null,
    googleConnected = false,
  ): Promise<string> {
    return this.morningBriefingHandler.handleMorningBriefing(
      userId,
      sessionTz,
      storedLocation,
      googleConnected,
    );
  }

  handleEveningWindDownIntent(
    userId: string,
    sessionTz: string | null,
    storedLocation: string | null,
    googleConnected = false,
  ): Promise<string> {
    return this.eveningWindDownHandler.handleEveningWindDown(
      userId,
      sessionTz,
      storedLocation,
      googleConnected,
    );
  }

  handleWeeklyReviewIntent(
    userId: string,
    sessionTz: string | null,
  ): Promise<string> {
    return this.weeklyReviewHandler.handleWeeklyReview(userId, sessionTz);
  }

  handleWritingDeskSaveIntent(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
  ): Promise<ToolReplyInput> {
    return this.writingDeskTools.handleSave(userId, message, envelope);
  }

  handleWritingDeskListIntent(userId: string): Promise<ToolReplyInput> {
    return this.writingDeskTools.handleList(userId);
  }

  handleCalendarListIntent(
    userId: string,
    envelope?: IntentEnvelope,
  ): Promise<string> {
    return this.calendarListHandler.handleCalendarListIntent(
      userId,
      envelope,
    );
  }

  handleCalendarCreateIntent(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
  ): Promise<ToolReplyInput> {
    return this.calendarCreateHandler.handleCalendarCreateIntent(
      userId,
      message,
      envelope,
    );
  }

  handleCalendarMutationIntent(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
  ): Promise<ToolReplyInput> {
    return this.calendarMutationHandler.handleCalendarMutationIntent(
      userId,
      message,
      envelope,
    );
  }

  handleEmailDraftIntent(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
    conversationId?: string,
  ): Promise<ToolReplyInput> {
    return this.emailTools.handleEmailDraftIntent(
      userId,
      message,
      envelope,
      conversationId,
    );
  }

  handlePendingEmailSendTurn(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
  ): Promise<ToolReplyInput | null> {
    return this.emailTools.handlePendingEmailSendTurn(
      userId,
      message,
      envelope,
    );
  }

  handleEmailDraftFollowUp(
    userId: string,
    message: string,
    envelope: IntentEnvelope,
    conversationId?: string,
  ): Promise<ToolReplyInput> {
    return this.emailTools.handleEmailDraftFollowUp(
      userId,
      message,
      envelope,
      conversationId,
    );
  }

  handleWebSearchIntent(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
    onChunk?: (chunk: string) => void,
    sessionContext?: WebSearchSessionContext,
  ): Promise<WebSearchToolResult> {
    return this.webSearchTools.handleWebSearchIntent(
      userId,
      message,
      envelope,
      onChunk,
      sessionContext,
    );
  }

  tryLlmRoutedEmail(
    userId: string,
    message: string,
    envelope: IntentEnvelope,
    conversationId?: string,
  ): Promise<ToolReplyInput | null> {
    return this.emailTools.tryLlmRoutedEmail(
      userId,
      message,
      envelope,
      conversationId,
    );
  }

  tryHandle(
    userId: string,
    message: string,
    envelope?: IntentEnvelope,
  ): Promise<ToolReplyInput | null> {
    return this.pendingFlow.tryHandle(userId, message, envelope);
  }
}
