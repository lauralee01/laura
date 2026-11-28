import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Pool } from 'pg';
import { AuthService, normalizeEmail } from './auth.service';
import type { AuthSessionService } from './auth-session.service';
import { PasswordService } from './password.service';

type QueryResult = { rows: unknown[]; rowCount?: number };

function setup() {
  const query = jest.fn<Promise<QueryResult>, unknown[]>();
  const pool = { query } as unknown as Pool;
  const passwords = new PasswordService();
  const sessions = {
    createSession: jest.fn().mockResolvedValue({
      token: 'tok-1',
      expiresAt: new Date('2030-01-01T00:00:00Z'),
    }),
    revokeAllForUser: jest.fn().mockResolvedValue(1),
  };
  const service = new AuthService(
    pool,
    passwords,
    sessions as unknown as AuthSessionService,
  );
  return { service, query, passwords, sessions };
}

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Laura@Example.COM ')).toBe('laura@example.com');
  });

  it('rejects malformed, empty, too long, and non-string values', () => {
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(normalizeEmail('a @b.com')).toBeNull();
    expect(normalizeEmail('   ')).toBeNull();
    expect(normalizeEmail(`${'a'.repeat(250)}@b.co`)).toBeNull();
    expect(normalizeEmail(42)).toBeNull();
  });
});

describe('AuthService.signup', () => {
  it('rejects an invalid email before touching the database', async () => {
    const { service, query } = setup();

    await expect(service.signup('nope', 'long-enough')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a password outside the length rules', async () => {
    const { service, query } = setup();

    await expect(service.signup('a@b.co', 'short')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.signup('a@b.co', 42)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('stores a hash, never the plain password, and starts a session', async () => {
    const { service, query, sessions } = setup();
    query.mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'a@b.co' }] });

    const result = await service.signup(' A@B.co ', 'correct horse', 'UA/1');

    const params = query.mock.calls[0][1] as unknown[];
    expect(params[0]).toBe('a@b.co');
    expect(params[1]).not.toBe('correct horse');
    expect(String(params[1])).toMatch(/^scrypt\$/);
    expect(result.user).toEqual({ id: 'u1', email: 'a@b.co' });
    expect(result.token).toBe('tok-1');
    expect(sessions.createSession).toHaveBeenCalledWith('u1', 'UA/1');
  });

  it('returns a conflict when the email already exists', async () => {
    const { service, query } = setup();
    query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.signup('a@b.co', 'correct horse'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('AuthService.login', () => {
  it('returns null for an unknown email, but still runs a password check', async () => {
    const { service, query, passwords } = setup();
    query.mockResolvedValueOnce({ rows: [] });
    const verify = jest.spyOn(passwords, 'verifyPassword');

    await expect(
      service.login('ghost@b.co', 'whatever-123'),
    ).resolves.toBeNull();
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('returns null for a wrong password', async () => {
    const { service, query, passwords } = setup();
    const hash = await passwords.hashPassword('correct horse');
    query.mockResolvedValueOnce({
      rows: [{ id: 'u1', email: 'a@b.co', password_hash: hash }],
    });

    await expect(service.login('a@b.co', 'wrong horse')).resolves.toBeNull();
  });

  it('returns null for an account without a password (e.g. Google-only later)', async () => {
    const { service, query } = setup();
    query.mockResolvedValueOnce({
      rows: [{ id: 'u1', email: 'a@b.co', password_hash: null }],
    });

    await expect(service.login('a@b.co', 'anything-here')).resolves.toBeNull();
  });

  it('returns the user and a new session for the right password', async () => {
    const { service, query, passwords, sessions } = setup();
    const hash = await passwords.hashPassword('correct horse');
    query.mockResolvedValueOnce({
      rows: [{ id: 'u1', email: 'a@b.co', password_hash: hash }],
    });

    const result = await service.login('A@b.co', 'correct horse', 'UA/2');

    expect(result?.user).toEqual({ id: 'u1', email: 'a@b.co' });
    expect(result?.token).toBe('tok-1');
    expect(sessions.createSession).toHaveBeenCalledWith('u1', 'UA/2');
  });
});

describe('AuthService.changePassword', () => {
  it('rejects a wrong current password and changes nothing', async () => {
    const { service, query, passwords, sessions } = setup();
    const hash = await passwords.hashPassword('old-password');
    query.mockResolvedValueOnce({ rows: [{ password_hash: hash }] });

    await expect(
      service.changePassword('u1', 'not-it', 'new-password', 'keep'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('rejects a new password outside the length rules', async () => {
    const { service, query, passwords } = setup();
    const hash = await passwords.hashPassword('old-password');
    query.mockResolvedValueOnce({ rows: [{ password_hash: hash }] });

    await expect(
      service.changePassword('u1', 'old-password', 'short', 'keep'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates the hash and signs out every other device, keeping this one', async () => {
    const { service, query, passwords, sessions } = setup();
    const hash = await passwords.hashPassword('old-password');
    query
      .mockResolvedValueOnce({ rows: [{ password_hash: hash }] })
      .mockResolvedValueOnce({ rows: [] });

    await service.changePassword(
      'u1',
      'old-password',
      'new-password-1',
      'keep',
    );

    const updateParams = query.mock.calls[1][1] as unknown[];
    expect(updateParams[0]).toBe('u1');
    expect(String(updateParams[1])).toMatch(/^scrypt\$/);
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith('u1', 'keep');
  });
});

describe('AuthService.getUser', () => {
  it('returns null when the user no longer exists', async () => {
    const { service, query } = setup();
    query.mockResolvedValueOnce({ rows: [] });

    await expect(service.getUser('gone')).resolves.toBeNull();
  });
});
