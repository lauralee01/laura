import type { Pool } from 'pg';
import { AuthSessionService, hashSessionToken } from './auth-session.service';

type QueryFn = jest.Mock<
  Promise<{ rows: unknown[]; rowCount?: number }>,
  unknown[]
>;

function setup(): { service: AuthSessionService; query: QueryFn } {
  const query = jest
    .fn()
    .mockResolvedValue({ rows: [], rowCount: 0 }) as QueryFn;
  const service = new AuthSessionService({ query } as unknown as Pool);
  return { service, query };
}

describe('AuthSessionService', () => {
  const originalDays = process.env.AUTH_SESSION_DAYS;

  afterEach(() => {
    if (originalDays === undefined) {
      delete process.env.AUTH_SESSION_DAYS;
    } else {
      process.env.AUTH_SESSION_DAYS = originalDays;
    }
  });

  it('returns a raw token but stores only its hash', async () => {
    const { service, query } = setup();
    const expiresAt = new Date('2030-01-01T00:00:00Z');
    query.mockResolvedValueOnce({ rows: [{ expires_at: expiresAt }] });

    const created = await service.createSession('user-1', 'Mozilla/5.0');

    expect(created.token.length).toBeGreaterThanOrEqual(40);
    expect(created.expiresAt).toEqual(expiresAt);
    const params = query.mock.calls[0][1] as unknown[];
    expect(params[0]).toBe(hashSessionToken(created.token));
    expect(params).not.toContain(created.token);
    expect(params[1]).toBe('user-1');
    expect(params[3]).toBe(30);
  });

  it('uses AUTH_SESSION_DAYS when it is a positive integer', async () => {
    process.env.AUTH_SESSION_DAYS = '7';
    const { service, query } = setup();
    query.mockResolvedValueOnce({ rows: [{ expires_at: new Date() }] });

    await service.createSession('user-1');

    expect((query.mock.calls[0][1] as unknown[])[3]).toBe(7);
  });

  it('falls back to 30 days for an invalid AUTH_SESSION_DAYS', async () => {
    process.env.AUTH_SESSION_DAYS = 'soon';
    const { service, query } = setup();
    query.mockResolvedValueOnce({ rows: [{ expires_at: new Date() }] });

    await service.createSession('user-1');

    expect((query.mock.calls[0][1] as unknown[])[3]).toBe(30);
  });

  it('truncates a long user agent', async () => {
    const { service, query } = setup();
    query.mockResolvedValueOnce({ rows: [{ expires_at: new Date() }] });

    await service.createSession('user-1', 'x'.repeat(1000));

    expect(((query.mock.calls[0][1] as unknown[])[2] as string).length).toBe(
      255,
    );
  });

  it('returns null for an unknown or expired token', async () => {
    const { service, query } = setup();

    await expect(service.findUserIdForToken('nope')).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('expires_at > now()');
  });

  it('returns the user id without writing when the session was seen recently', async () => {
    const { service, query } = setup();
    query.mockResolvedValueOnce({
      rows: [{ user_id: 'user-1', stale: false }],
    });

    await expect(service.findUserIdForToken('tok')).resolves.toBe('user-1');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('slides the expiry once the session has gone stale', async () => {
    const { service, query } = setup();
    query
      .mockResolvedValueOnce({ rows: [{ user_id: 'user-1', stale: true }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(service.findUserIdForToken('tok')).resolves.toBe('user-1');
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain('expires_at = now()');
    expect(query.mock.calls[1][1]).toEqual([hashSessionToken('tok'), 30]);
  });

  it('revokes only the given token by its hash', async () => {
    const { service, query } = setup();

    await service.revokeToken('tok');

    expect(query.mock.calls[0][1]).toEqual([hashSessionToken('tok')]);
  });

  it("revokes all of a user's sessions except the current one", async () => {
    const { service, query } = setup();
    query.mockResolvedValueOnce({ rows: [], rowCount: 2 });

    const count = await service.revokeAllForUser('user-1', 'current-tok');

    expect(count).toBe(2);
    expect(query.mock.calls[0][1]).toEqual([
      'user-1',
      hashSessionToken('current-tok'),
    ]);
  });

  it('revokes every session when no token is kept', async () => {
    const { service, query } = setup();

    await service.revokeAllForUser('user-1');

    expect(query.mock.calls[0][1]).toEqual(['user-1', null]);
  });
});
