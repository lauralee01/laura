import type { CookieOptions, Request, Response } from 'express';

/** HttpOnly cookie that holds the opaque sign-in token. */
export const AUTH_COOKIE = 'laura_auth';

function sameSite(): 'lax' | 'strict' | 'none' {
  const value = process.env.SESSION_COOKIE_SAME_SITE?.trim().toLowerCase();
  return value === 'none' || value === 'strict' ? value : 'lax';
}

function baseOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: sameSite(),
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

export function setAuthCookie(
  res: Response,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(AUTH_COOKIE, token, { ...baseOptions(), expires: expiresAt });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, baseOptions());
}

export function readAuthCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[AUTH_COOKIE];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}
