import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import type { AuthService } from './auth.service';
import type { AuthSessionService } from './auth-session.service';
import type { AuthedRequest } from './auth.types';
import { Public } from './public.decorator';

class SampleController {
  @Public()
  open(): void {}

  closed(): void {}
}

function contextFor(
  handler: keyof SampleController,
  req: Partial<AuthedRequest>,
): ExecutionContext {
  return {
    getHandler: () => SampleController.prototype[handler],
    getClass: () => SampleController,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('AuthGuard', () => {
  let sessions: { findUserIdForToken: jest.Mock };
  let auth: { getUser: jest.Mock };
  let guard: AuthGuard;

  beforeEach(() => {
    sessions = { findUserIdForToken: jest.fn() };
    auth = { getUser: jest.fn() };
    guard = new AuthGuard(
      new Reflector(),
      sessions as unknown as AuthSessionService,
      auth as unknown as AuthService,
    );
  });

  it('lets a @Public() route through without a cookie', async () => {
    await expect(
      guard.canActivate(contextFor('open', { headers: {} })),
    ).resolves.toBe(true);
    expect(sessions.findUserIdForToken).not.toHaveBeenCalled();
  });

  it('refuses a route without a sign-in cookie', async () => {
    await expect(
      guard.canActivate(contextFor('closed', { headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses an unknown or expired cookie', async () => {
    sessions.findUserIdForToken.mockResolvedValueOnce(null);

    await expect(
      guard.canActivate(
        contextFor('closed', { cookies: { laura_auth: 'old' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the signed-in user when the cookie is live', async () => {
    const user = { id: 'u1', email: 'a@b.co' };
    sessions.findUserIdForToken.mockResolvedValueOnce('u1');
    auth.getUser.mockResolvedValueOnce(user);
    const req: Partial<AuthedRequest> = {
      cookies: { laura_auth: 'tok-abc' },
    };

    await expect(guard.canActivate(contextFor('closed', req))).resolves.toBe(
      true,
    );
    expect(req.authUser).toEqual(user);
    expect(req.authToken).toBe('tok-abc');
  });
});
