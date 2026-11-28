import { Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { AuthSessionService } from './auth-session.service';
import { PG_POOL } from './auth.tokens';
import { PasswordService } from './password.service';

@Module({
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
  ],
  exports: [PasswordService, AuthSessionService],
})
export class AuthModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
  }
}
