/**
 * Every browser call to the API goes through `authedFetch`, so an expired or
 * signed-out session sends the user to `/login` from one place.
 */

/** Sends the browser to the sign-in page. Does nothing if it is already there. */
export function redirectToLogin(): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (window.location.pathname === '/login') {
    return;
  }
  window.location.assign('/login');
}

/** `fetch` with the sign-in cookie attached. A `401` redirects to `/login`. */
export async function authedFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const res = await fetch(url, { ...init, credentials: 'include' });
  if (res.status === 401) {
    redirectToLogin();
  }
  return res;
}

export async function readJson(res: Response, feature: string): Promise<unknown> {
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `${feature} request failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }
  if (!rawText.trim()) {
    return null;
  }
  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new Error(`${feature} response was not valid JSON.`);
  }
}
