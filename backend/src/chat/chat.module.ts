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
import { UserPreferencesService } from './user-preferences.service';
import { PendingRequestService } from './pending-request.service';
import { IntentRouterService, IntentShadowService } from './intent';
import { GoogleOAuthModule } from '../integrations/google/google-oauth.module';
import { AuthModule } from '../auth/auth.module';
import { ToolRoutingService } from './tool-routing.service';
import { AccountabilityNudgeService } from './accountability-nudge.service';

@Module({
  imports: [
    DatabaseModule,
    LlmModule,
    MemoryModule,
    WritingDeskModule,
    EmailModule,
    CalendarModule,
    WebSearchModule,
    GoogleOAuthModule,
    AuthModule,
  ],
  exports: [UserPreferencesService],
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
    UserPreferencesService,
    PendingRequestService,
  ],
})
export class ChatModule {}
