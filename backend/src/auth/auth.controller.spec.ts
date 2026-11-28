import { ConflictException, INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Server } from 'http';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { RateLimiter } from './rate-limiter';

const USER = { id: 'u1', email: 'a@b.co' };

describe('AuthController (HTTP)', () => {
  let app: INestApplication;
  let server: Server;
  let auth: {
    emailHasAccount: jest.Mock;
    signup: jest.Mock;
    login: jest.Mock;
    getUser: jest.Mock;
    changePassword: jest.Mock;
  };
  let sessions: { findUserIdForToken: jest.Mock; revokeToken: jest.Mock };

  beforeEach(async () => {
    auth = {
      emailHasAccount: jest.fn().mockResolvedValue(false),
      signup: jest.fn(),
      login: jest.fn().mockResolvedValue(null),
      getUser: jest.fn().mockResolvedValue(USER),
      changePassword: jest.fn().mockResolvedValue(undefined),
    };
    sessions = {
      findUserIdForToken: jest.fn().mockResolvedValue(null),
      revokeToken: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: AuthSessionService, useValue: sessions },
        { provide: APP_GUARD, useClass: AuthGuard },
        RateLimiter,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterEach(async () => {
    await app.close();
  });

  it('check-email reports whether an account exists', async () => {
    auth.emailHasAccount.mockResolvedValueOnce(true);

    const res = await request(server)
      .post('/auth/check-email')
      .send({ email: 'A@B.co' })
      .expect(200);

    expect(res.body).toEqual({ exists: true });
    expect(auth.emailHasAccount).toHaveBeenCalledWith('a@b.co');
  });

  it('login with a wrong password gives a generic 401 and sets no cookie', async () => {
    const res = await request(server)
      .post('/auth/login')
      .send({ email: 'a@b.co', password: 'wrong-password' })
      .expect(401);

    expect((res.body as { message: string }).message).toBe(
      "Email or password didn't match.",
    );
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('login with the right password sets an HttpOnly cookie and returns the user', async () => {
    auth.login.mockResolvedValueOnce({
      user: USER,
      token: 'tok-abc',
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const res = await request(server)
      .post('/auth/login')
      .send({ email: 'a@b.co', password: 'correct-horse' })
      .expect(200);

    expect(res.body).toEqual({ user: USER });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('laura_auth=tok-abc');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
  });

  it('limits repeated login attempts for the same email', async () => {
    for (let i = 0; i < 10; i += 1) {
      await request(server)
        .post('/auth/login')
        .send({ email: 'a@b.co', password: 'nope-nope' })
        .expect(401);
    }

    await request(server)
      .post('/auth/login')
      .send({ email: 'a@b.co', password: 'nope-nope' })
      .expect(429);
  });

  it('signup with an existing email returns 409', async () => {
    auth.signup.mockRejectedValueOnce(
      new ConflictException('An account already exists for this email.'),
    );

    await request(server)
      .post('/auth/signup')
      .send({ email: 'a@b.co', password: 'correct-horse' })
      .expect(409);
  });

  it('me without a cookie is 401; with a live cookie it returns the user', async () => {
    await request(server).get('/auth/me').expect(401);

    sessions.findUserIdForToken.mockResolvedValueOnce('u1');
    const res = await request(server)
      .get('/auth/me')
      .set('Cookie', 'laura_auth=tok-abc')
      .expect(200);

    expect(res.body).toEqual({ user: USER });
    expect(sessions.findUserIdForToken).toHaveBeenCalledWith('tok-abc');
  });

  it('me with an expired or revoked cookie is 401', async () => {
    sessions.findUserIdForToken.mockResolvedValueOnce(null);

    await request(server)
      .get('/auth/me')
      .set('Cookie', 'laura_auth=old-token')
      .expect(401);
  });

  it('logout revokes the session and clears the cookie', async () => {
    const res = await request(server)
      .post('/auth/logout')
      .set('Cookie', 'laura_auth=tok-abc')
      .expect(200);

    expect(sessions.revokeToken).toHaveBeenCalledWith('tok-abc');
    expect(String(res.headers['set-cookie'])).toMatch(/laura_auth=;.*Expires=/);
  });

  it('refuses state-changing requests from an untrusted browser origin', async () => {
    await request(server)
      .post('/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@b.co', password: 'correct-horse' })
      .expect(403);

    await request(server)
      .post('/auth/logout')
      .set('Origin', 'https://evil.example')
      .expect(403);

    expect(auth.login).not.toHaveBeenCalled();
  });

  it('accepts the frontend origin', async () => {
    await request(server)
      .post('/auth/logout')
      .set('Origin', 'http://localhost:3000')
      .expect(200);
  });

  it('change password needs a signed-in user', async () => {
    await request(server)
      .post('/auth/password')
      .send({ currentPassword: 'old-password', newPassword: 'new-password' })
      .expect(401);
    expect(auth.changePassword).not.toHaveBeenCalled();
  });

  it('change password passes the current token so this device stays signed in', async () => {
    sessions.findUserIdForToken.mockResolvedValueOnce('u1');

    await request(server)
      .post('/auth/password')
      .set('Cookie', 'laura_auth=tok-abc')
      .send({ currentPassword: 'old-password', newPassword: 'new-password' })
      .expect(200);

    expect(auth.changePassword).toHaveBeenCalledWith(
      'u1',
      'old-password',
      'new-password',
      'tok-abc',
    );
  });
});
