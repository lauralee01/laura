import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UserPreferencesService } from './chat/user-preferences.service';
import { ChatModule } from './chat/chat.module';
import { ConfigModule } from '@nestjs/config';
import { MemoryModule } from './memory/memory.module';
import { WritingDeskModule } from './writing-desk/writing-desk.module';
import { EmailModule } from './integrations/email/email.module';
import { CalendarModule } from './integrations/calendar/calendar.module';
import { GoogleOAuthModule } from './integrations/google/google-oauth.module';
import { WebSearchModule } from './integrations/web-search/web-search.module';
import { AuthModule } from './auth/auth.module';

@Module({
  // Loads `backend/.env` into `process.env` for the whole application.
  // `isGlobal: true` means we don't need to import ConfigModule in every feature module.
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ChatModule,
    MemoryModule,
    WritingDeskModule,
    EmailModule,
    CalendarModule,
    GoogleOAuthModule,
    WebSearchModule,
    // Global sign-in guard lives here (APP_GUARD).
    AuthModule,
  ],
  controllers: [AppController],
  providers: [AppService, UserPreferencesService],
})
export class AppModule {}
