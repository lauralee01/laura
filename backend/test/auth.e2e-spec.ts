/**
 * Integration tests for accounts, sessions and data isolation. These run the real app
 * module against a real Postgres database and clear its tables between tests.
 *
 * Safety: they refuse to run unless DATABASE_URL points at a database whose name contains
 * "test", so they can never wipe development data. See the README for setup.
 */
import { Test, TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const COOKIE_NAME = 'laura_auth';

/** Every table that holds user data, plus the auth tables. `schema_migrations` is left alone. */
const TABLES = [
  'auth_sessions',
  'messages',
  'conversations',
  'memories',
  'writing_drafts',
  'oauth_states',
  'google_oauth_tokens',
  'user_preferences',
  'users',
];

/** Response shapes the tests read. Supertest types bodies as `any`, so we name them here. */
type UserBody = { user: { id: string; email: string } };
type ExistsBody = { exists: boolean };
type ErrorBody = { message: string };
type CreatedBody = { conversationId: string };
type ListBody = { conversations: Array<{ id: string }> };
type HistoryBody = { messages: unknown[] };

function bodyAs<T>(res: request.Response): T {
  return res.body as T;
}

function conversationIds(res: request.Response): string[] {
  return bodyAs<ListBody>(res).conversations.map((c) => c.id);
}

const databaseUrl = process.env.DATABASE_URL ?? '';

function assertTestDatabase(): void {
  let name = '';
  try {
    name = new URL(databaseUrl).pathname.replace(/^\//, '');
  } catch {
    name = '';
  }
  if (!/test/i.test(name)) {
    throw new Error(
      `Refusing to run integration tests against "${name || '(no database)'}". ` +
        'Set DATABASE_URL to a database whose name contains "test" (for example laura_test).',
    );
  }
}

async function resetDatabase(pool: Pool): Promise<void> {
  await pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}

/** All Set-Cookie headers on a response, as a list. */
function setCookies(res: request.Response): string[] {
  const raw: unknown = res.headers['set-cookie'];
  if (Array.isArray(raw)) {
    return raw.map(String);
  }
  return typeof raw === 'string' ? [raw] : [];
}

/** Returns the `laura_auth=...` pair from a response, ready to send back as a Cookie header. */
function cookieFrom(res: request.Response): string {
  const header = setCookies(res).find((c) => c.startsWith(`${COOKIE_NAME}=`));
  if (!header) {
    throw new Error('Response did not set the sign-in cookie');
  }
  return header.split(';')[0];
}

describe('Accounts, sessions and data isolation (integration)', () => {
  let pool: Pool;
  let moduleRef: TestingModule;
  let app: NestExpressApplication;
  let server: App;

  beforeAll(() => {
    assertTestDatabase();
    pool = new Pool({ connectionString: databaseUrl });
  });

  afterAll(async () => {
    await pool.end();
  });

  /**
   * A fresh app per test, so the in-memory rate limiter starts empty for each one.
   * The same HTTP setup as main.ts (cookies, proxy trust, CORS).
   */
  beforeEach(async () => {
    await resetDatabase(pool);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();
  });

  afterEach(async () => {
    await app.close();
  });

  async function signUp(email: string, password = PASSWORD) {
    return request(server)
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ email, password });
  }

  it('signs up, sets an HttpOnly sign-in cookie, and /auth/me returns the account', async () => {
    const res = await signUp('first@example.com');
    expect(res.status).toBe(201);
    expect(bodyAs<UserBody>(res).user.email).toBe('first@example.com');

    const setCookie = setCookies(res).join(';');
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);

    const me = await request(server)
      .get('/auth/me')
      .set('Cookie', cookieFrom(res));
    expect(me.status).toBe(200);
    expect(bodyAs<UserBody>(me).user.email).toBe('first@example.com');
  });

  it('check-email reports whether an account exists, ignoring email case', async () => {
    const before = await request(server)
      .post('/auth/check-email')
      .set('Origin', ORIGIN)
      .send({ email: 'laura@example.com' });
    expect(bodyAs<ExistsBody>(before).exists).toBe(false);

    await signUp('Laura@Example.com');

    const after = await request(server)
      .post('/auth/check-email')
      .set('Origin', ORIGIN)
      .send({ email: 'laura@example.com' });
    expect(bodyAs<ExistsBody>(after).exists).toBe(true);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    await signUp('known@example.com');

    const wrongPassword = await request(server)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'known@example.com', password: 'not the password' });
    const unknownEmail = await request(server)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'nobody@example.com', password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    const wrongMessage = bodyAs<ErrorBody>(wrongPassword).message;
    expect(wrongMessage).toBe(bodyAs<ErrorBody>(unknownEmail).message);
    expect(wrongMessage).toBe("Email or password didn't match.");
  });

  it('signs in with the right password and sets a new sign-in cookie', async () => {
    await signUp('returning@example.com');

    const res = await request(server)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'returning@example.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(bodyAs<UserBody>(res).user.email).toBe('returning@example.com');

    const me = await request(server)
      .get('/auth/me')
      .set('Cookie', cookieFrom(res));
    expect(me.status).toBe(200);
  });

  it('logout ends the session on the server, so the old cookie stops working', async () => {
    const signedUp = await signUp('leaving@example.com');
    const cookie = cookieFrom(signedUp);

    const out = await request(server)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie);
    expect(out.status).toBe(200);

    const me = await request(server).get('/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(401);

    const chats = await request(server)
      .get('/chat/conversations')
      .set('Cookie', cookie);
    expect(chats.status).toBe(401);
  });

  it('refuses data routes without a valid sign-in cookie', async () => {
    const noCookie = await request(server).get('/chat/conversations');
    expect(noCookie.status).toBe(401);

    const forged = await request(server)
      .get('/chat/conversations')
      .set('Cookie', `${COOKIE_NAME}=${'a'.repeat(64)}`);
    expect(forged.status).toBe(401);
  });

  it('refuses a session whose expiry has passed', async () => {
    const signedUp = await signUp('expiring@example.com');
    const cookie = cookieFrom(signedUp);

    await pool.query(
      "UPDATE auth_sessions SET expires_at = now() - interval '1 minute'",
    );

    const me = await request(server).get('/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(401);
  });

  it("keeps one account's conversations away from another account", async () => {
    const aliceCookie = cookieFrom(await signUp('alice@example.com'));
    const bobCookie = cookieFrom(await signUp('bob@example.com'));

    const created = await request(server)
      .post('/chat/conversations')
      .set('Cookie', aliceCookie);
    expect(created.status).toBe(201);
    const conversationId = bodyAs<CreatedBody>(created).conversationId;

    const bobList = await request(server)
      .get('/chat/conversations')
      .set('Cookie', bobCookie);
    expect(bobList.status).toBe(200);
    expect(conversationIds(bobList)).not.toContain(conversationId);

    const bobRename = await request(server)
      .patch(`/chat/conversations/${conversationId}`)
      .set('Cookie', bobCookie)
      .send({ title: 'Bob was here' });
    expect(bobRename.status).toBe(404);

    const bobDelete = await request(server)
      .delete(`/chat/conversations/${conversationId}`)
      .set('Cookie', bobCookie);
    expect(bobDelete.status).toBe(404);

    const bobHistory = await request(server)
      .get('/chat/history')
      .query({ conversationId })
      .set('Cookie', bobCookie);
    expect(bodyAs<HistoryBody>(bobHistory).messages).toEqual([]);

    // Alice's conversation is still there after Bob's attempts.
    const aliceList = await request(server)
      .get('/chat/conversations')
      .set('Cookie', aliceCookie);
    expect(conversationIds(aliceList)).toContain(conversationId);
  });

  it('refuses sign-up requests from an untrusted browser origin', async () => {
    const res = await request(server)
      .post('/auth/signup')
      .set('Origin', 'https://evil.example')
      .send({ email: 'phish@example.com', password: PASSWORD });
    expect(res.status).toBe(403);
  });

  it('limits sign-up attempts per IP', async () => {
    // The limit is 10 sign-ups per IP per hour. The 11th attempt is refused.
    for (let i = 0; i < 10; i++) {
      const res = await signUp(`bulk-${i}@example.com`);
      expect(res.status).toBe(201);
    }
    const blocked = await signUp('bulk-10@example.com');
    expect(blocked.status).toBe(429);
  });

  it('changing the password signs out every other device', async () => {
    const phone = cookieFrom(await signUp('travel@example.com'));
    const laptop = cookieFrom(
      await request(server)
        .post('/auth/login')
        .set('Origin', ORIGIN)
        .send({ email: 'travel@example.com', password: PASSWORD }),
    );

    const changed = await request(server)
      .post('/auth/password')
      .set('Origin', ORIGIN)
      .set('Cookie', laptop)
      .send({ currentPassword: PASSWORD, newPassword: 'a new long password' });
    expect(changed.status).toBe(200);

    const otherDevice = await request(server)
      .get('/auth/me')
      .set('Cookie', phone);
    expect(otherDevice.status).toBe(401);

    const thisDevice = await request(server)
      .get('/auth/me')
      .set('Cookie', laptop);
    expect(thisDevice.status).toBe(200);
  });
});
