import { Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is missing. Set it in backend/.env');
  }
  const pool = new Pool({ connectionString });
  pool.on('error', (error) => {
    Logger.error(
      'Idle PostgreSQL connection failed',
      error.stack,
      'DatabaseModule',
    );
  });
  return pool;
}

@Module({
  providers: [{ provide: Pool, useFactory: createPool }],
  exports: [Pool],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
