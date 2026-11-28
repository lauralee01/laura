/**
 * Chat bootstrap calls. Replaced by the signed-in user check (`GET /auth/me`) in step 6 of
 * docs/AUTH_MIGRATION_PLAN.md. Call `ensureSession` before other API calls.
 */

import { getApiBaseUrl } from './api-base';

/**
 * Hits `GET /me/preferences` with credentials so the API can set/refresh the anonymous cookie.
 * Safe to call more than once.
 */
export async function ensureSession(): Promise<void> {
  const url = `${getApiBaseUrl()}/me/preferences`;
  const res = await fetch(url, { method: 'GET', credentials: 'include' });
  if (!res.ok) {
    throw new Error(`Session bootstrap failed (${res.status})`);
  }
}

/**
 * Syncs the browser timezone with the server. This should be called after `ensureSession`.
 */
export async function syncBrowserTimeZone(): Promise<void> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (!timeZone) return;

  await fetch(`${getApiBaseUrl()}/me/preferences`, {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ timeZone }),
  });
}
