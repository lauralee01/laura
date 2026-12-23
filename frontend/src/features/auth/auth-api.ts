/**
 * Sign-in calls for `/auth/*`. These use plain `fetch`, not `authedFetch`, because
 * a `401` here means "wrong password" or "not signed in", not "send me to /login".
 */

import { getApiBaseUrl } from '@/lib/api-base';

export type AuthUser = {
  id: string;
  email: string;
};

export class AuthApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
  }
}

const GENERIC_ERROR = 'Something went wrong. Please try again.';

async function request(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<Response> {
  return fetch(`${getApiBaseUrl()}${path}`, {
    method,
    credentials: 'include',
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text.trim()) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Nest puts the user-facing text in `message`. */
function messageFrom(data: unknown, fallback: string): string {
  if (typeof data === 'object' && data !== null && 'message' in data) {
    const message = (data as { message: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }
  return fallback;
}

async function postJson(path: string, body?: unknown): Promise<unknown> {
  const res = await request(path, 'POST', body);
  const data = await readJson(res);
  if (!res.ok) {
    throw new AuthApiError(res.status, messageFrom(data, GENERIC_ERROR));
  }
  return data;
}

/** Whether an account already exists for this email. Rate-limited on the server. */
export async function checkEmail(email: string): Promise<boolean> {
  const data = await postJson('/auth/check-email', { email });
  return Boolean((data as { exists?: unknown } | null)?.exists);
}

export async function login(email: string, password: string): Promise<void> {
  await postJson('/auth/login', { email, password });
}

export async function signup(email: string, password: string): Promise<void> {
  await postJson('/auth/signup', { email, password });
}

/** The signed-in user, or `null` when there is no valid session. */
export async function fetchMe(): Promise<AuthUser | null> {
  const res = await request('/auth/me', 'GET');
  if (res.status === 401) {
    return null;
  }
  const data = await readJson(res);
  if (!res.ok) {
    throw new AuthApiError(res.status, messageFrom(data, GENERIC_ERROR));
  }
  const user = (data as { user?: unknown } | null)?.user;
  if (typeof user !== 'object' || user === null) {
    throw new AuthApiError(res.status, GENERIC_ERROR);
  }
  return user as AuthUser;
}

/**
 * Ends this device's session, then goes to the sign-in page. Throws when the session
 * was not ended, so the caller can say so. Leaving the page anyway would let `/login`
 * see the still-valid session and send the user straight back to the chat.
 */
export async function signOut(): Promise<void> {
  const res = await request('/auth/logout', 'POST');
  // 401 means there was no session left to end, which is the result we wanted.
  if (!res.ok && res.status !== 401) {
    const data = await readJson(res);
    throw new AuthApiError(res.status, messageFrom(data, GENERIC_ERROR));
  }
  window.location.assign('/login');
}
