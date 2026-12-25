import { DatabaseModule } from '../database/database.module';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { PasswordService } from './password.service';
import { RateLimiter } from './rate-limiter';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [
    PasswordService,
    AuthSessionService,
    AuthService,
    RateLimiter,
    // Every route requires sign-in unless it is marked @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [PasswordService, AuthSessionService, AuthService],
})
export class AuthModule {}
