import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import type { Pool } from 'pg';
import {
  AuthSessionService,
  type CreatedSession,
} from './auth-session.service';
import type { AuthUser } from './auth.types';
import { PG_POOL } from './auth.tokens';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PasswordService,
} from './password.service';

const MAX_EMAIL_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trims and lowercases an email. Returns null when it isn't a plausible address. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const email = raw.trim().toLowerCase();
  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return null;
  }
  return email;
}

export type AuthResult = CreatedSession & { user: AuthUser };

@Injectable()
export class AuthService {
  /** Hash checked when an email has no account, so unknown emails take as long as wrong passwords. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly passwords: PasswordService,
    private readonly sessions: AuthSessionService,
  ) {}

  async emailHasAccount(email: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'SELECT 1 FROM users WHERE lower(email) = $1',
      [email],
    );
    return (rowCount ?? 0) > 0;
  }

  async signup(
    rawEmail: unknown,
    password: unknown,
    userAgent?: string,
  ): Promise<AuthResult> {
    const email = normalizeEmail(rawEmail);
    if (!email) {
      throw new BadRequestException('Enter a valid email address.');
    }
    if (!this.isNewPasswordAcceptable(password)) {
      throw new BadRequestException(
        `Password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`,
      );
    }

    const passwordHash = await this.passwords.hashPassword(password);
    const { rows } = await this.pool.query<AuthUser>(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING
       RETURNING id, email`,
      [email, passwordHash],
    );
    const row = rows[0];
    if (!row) {
      throw new ConflictException('An account already exists for this email.');
    }

    const session = await this.sessions.createSession(row.id, userAgent);
    return { user: { id: row.id, email: row.email }, ...session };
  }

  /** Returns null for any failure, so callers can't tell an unknown email from a wrong password. */
  async login(
    rawEmail: unknown,
    password: string,
    userAgent?: string,
  ): Promise<AuthResult | null> {
    const email = normalizeEmail(rawEmail);
    if (!email) {
      return null;
    }

    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      password_hash: string | null;
    }>('SELECT id, email, password_hash FROM users WHERE lower(email) = $1', [
      email,
    ]);
    const row = rows[0];

    // Always run one scrypt check, so timing doesn't reveal which emails exist.
    const stored = row?.password_hash ?? (await this.getDummyHash());
    const matches = await this.passwords.verifyPassword(password, stored);
    if (!row?.password_hash || !matches) {
      return null;
    }

    const session = await this.sessions.createSession(row.id, userAgent);
    return { user: { id: row.id, email: row.email }, ...session };
  }

  /** Checks the current password, then signs out every other device. */
  async changePassword(
    userId: string,
    currentPassword: unknown,
    newPassword: unknown,
    keepToken: string,
  ): Promise<void> {
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string'
    ) {
      throw new BadRequestException('Enter your current and new password.');
    }

    const { rows } = await this.pool.query<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [userId],
    );
    const row = rows[0];
    const matches = await this.passwords.verifyPassword(
      currentPassword,
      row?.password_hash ?? null,
    );
    if (!matches) {
      throw new BadRequestException('Your current password is incorrect.');
    }
    if (!this.isNewPasswordAcceptable(newPassword)) {
      throw new BadRequestException(
        `Password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`,
      );
    }

    const hash = await this.passwords.hashPassword(newPassword);
    await this.pool.query(
      'UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1',
      [userId, hash],
    );
    await this.sessions.revokeAllForUser(userId, keepToken);
  }

  async getUser(userId: string): Promise<AuthUser | null> {
    const { rows } = await this.pool.query<AuthUser>(
      'SELECT id, email FROM users WHERE id = $1',
      [userId],
    );
    return rows[0] ?? null;
  }

  private isNewPasswordAcceptable(password: unknown): password is string {
    return (
      typeof password === 'string' &&
      this.passwords.isAcceptablePassword(password)
    );
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.passwords.hashPassword(
      randomBytes(32).toString('hex'),
    );
    return this.dummyHash;
  }
}
