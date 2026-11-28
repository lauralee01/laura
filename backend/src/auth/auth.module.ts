import { Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Pool } from 'pg';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { PG_POOL } from './auth.tokens';
import { PasswordService } from './password.service';
import { RateLimiter } from './rate-limiter';

@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: PG_POOL,
      useFactory: (): Pool => {
        const databaseUrl = process.env.DATABASE_URL;
        if (!databaseUrl) {
          throw new Error('DATABASE_URL is missing. Set it in backend/.env');
        }
        return new Pool({ connectionString: databaseUrl });
      },
    },
    PasswordService,
    AuthSessionService,
    AuthService,
    RateLimiter,
    // Every route requires sign-in unless it is marked @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [PasswordService, AuthSessionService, AuthService],
})
export class AuthModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
  }
}
