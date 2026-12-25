import { DatabaseModule } from '../database/database.module';
import { ChatContextService } from './chat-context.service';
import { ChatPendingService } from './chat-pending.service';
import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { LlmModule } from '../llm/llm.module';
import { MemoryModule } from '../memory/memory.module';
import { WritingDeskModule } from '../writing-desk/writing-desk.module';
import { EmailModule } from '../integrations/email/email.module';
import { CalendarModule } from '../integrations/calendar/calendar.module';
import { WebSearchModule } from '../integrations/web-search/web-search.module';
import { WebSearchToolHandler } from './tool-orchestrator/web-search/web-search-tool.handler';
import {
  CalendarTimezoneService,
  CalendarListHandler,
  CalendarCreateHandler,
  CalendarMutationHandler,
  CalendarPendingDeleteFlow,
  CalendarPendingUpdateFlow,
  CalendarPendingTimezoneFlow,
  MorningBriefingHandler,
  EveningWindDownHandler,
  WeeklyReviewHandler,
  WritingDeskToolHandler,
  EmailToolHandler,
  ToolOrchestratorService,
  ToolPendingFlowService,
} from './tool-orchestrator';
import { MemoryPersistenceService } from './memory-persistence.service';
import { ChatHistoryService } from './chat-history.service';
import { PreferencesModule } from '../preferences/preferences.module';
import { PendingDocumentStore } from './pending-document.store';
import { PendingStateService } from './pending-state.service';
import { EmailStateService } from './email-state.service';
import { PendingRequestService } from './pending-request.service';
import { IntentRouterService, IntentShadowService } from './intent';
import { GoogleOAuthModule } from '../integrations/google/google-oauth.module';
import { AuthModule } from '../auth/auth.module';
import { ToolRoutingService } from './tool-routing.service';
import { AccountabilityNudgeService } from './accountability-nudge.service';

@Module({
  imports: [
    DatabaseModule,
    PreferencesModule,
    LlmModule,
    MemoryModule,
    WritingDeskModule,
    EmailModule,
    CalendarModule,
    WebSearchModule,
    GoogleOAuthModule,
    AuthModule,
  ],
  controllers: [ChatController],
  providers: [
    ChatService,
    ChatContextService,
    ChatPendingService,
    AccountabilityNudgeService,
    ToolRoutingService,
    IntentRouterService,
    IntentShadowService,
    WebSearchToolHandler,
    CalendarTimezoneService,
    CalendarListHandler,
    CalendarCreateHandler,
    CalendarMutationHandler,
    CalendarPendingDeleteFlow,
    CalendarPendingUpdateFlow,
    CalendarPendingTimezoneFlow,
    MorningBriefingHandler,
    EveningWindDownHandler,
    WeeklyReviewHandler,
    WritingDeskToolHandler,
    EmailToolHandler,
    ToolPendingFlowService,
    ToolOrchestratorService,
    MemoryPersistenceService,
    ChatHistoryService,
    PendingDocumentStore,
    PendingStateService,
    EmailStateService,
    PendingRequestService,
  ],
})
export class ChatModule {}
