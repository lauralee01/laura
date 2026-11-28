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
