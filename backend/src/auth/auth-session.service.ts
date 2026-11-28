import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import type { Pool } from 'pg';
import { PG_POOL } from './auth.tokens';

const DEFAULT_SESSION_DAYS = 30;
const MAX_USER_AGENT_LENGTH = 255;
/** Extend the session at most this often, so an active user doesn't write on every request. */
const SLIDE_INTERVAL = '1 day';

export type CreatedSession = {
  /** Raw token for the browser cookie. Never stored; only its hash is. */
  token: string;
  expiresAt: Date;
};

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Opaque signed-in sessions, one per device. Sliding expiry (default 30 days). */
@Injectable()
export class AuthSessionService {
  private readonly sessionDays: number;

  constructor(@Inject(PG_POOL) private readonly pool: Pool) {
    const raw = Number(process.env.AUTH_SESSION_DAYS);
    this.sessionDays =
      Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_SESSION_DAYS;
  }

  async createSession(
    userId: string,
    userAgent?: string | null,
  ): Promise<CreatedSession> {
    const token = randomBytes(32).toString('base64url');
    const { rows } = await this.pool.query<{ expires_at: Date }>(
      `INSERT INTO auth_sessions (id, user_id, user_agent, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(days => $4))
       RETURNING expires_at`,
      [
        hashSessionToken(token),
        userId,
        userAgent ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
        this.sessionDays,
      ],
    );
    return { token, expiresAt: rows[0].expires_at };
  }

  /** Returns the user id for a live session, or null if missing, expired or revoked. */
  async findUserIdForToken(token: string): Promise<string | null> {
    const id = hashSessionToken(token);
    const { rows } = await this.pool.query<{
      user_id: string;
      stale: boolean;
    }>(
      `SELECT user_id, last_seen_at < now() - interval '${SLIDE_INTERVAL}' AS stale
         FROM auth_sessions
        WHERE id = $1 AND expires_at > now()`,
      [id],
    );
    const row = rows[0];
    if (!row) {
      return null;
    }

    if (row.stale) {
      await this.pool.query(
        `UPDATE auth_sessions
            SET last_seen_at = now(),
                expires_at = now() + make_interval(days => $2)
          WHERE id = $1`,
        [id, this.sessionDays],
      );
    }

    return row.user_id;
  }

  async revokeToken(token: string): Promise<void> {
    await this.pool.query('DELETE FROM auth_sessions WHERE id = $1', [
      hashSessionToken(token),
    ]);
  }

  /** Signs out every device for a user, optionally keeping the current one (e.g. after a password change). */
  async revokeAllForUser(userId: string, keepToken?: string): Promise<number> {
    const keepId = keepToken ? hashSessionToken(keepToken) : null;
    const result = await this.pool.query(
      `DELETE FROM auth_sessions
        WHERE user_id = $1 AND ($2::text IS NULL OR id <> $2)`,
      [userId, keepId],
    );
    return result.rowCount ?? 0;
  }
}
