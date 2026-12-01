import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'correct horse battery';

/** A new address every call, so tests never collide with each other or with earlier runs. */
export function uniqueEmail(): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `e2e-${Date.now()}-${random}@example.test`;
}

/**
 * Creates an account through the API and leaves the browser signed in as it.
 * Faster than clicking through the sign-up screen, which one test covers on its own.
 * The call goes through the frontend's `/api` route, like the real app, so the cookie
 * is set on the frontend's own address.
 */
export async function signUpViaApi(
  page: Page,
  email: string = uniqueEmail(),
): Promise<string> {
  const res = await page.request.post('/api/auth/signup', {
    data: { email, password: PASSWORD },
  });
  expect(res.ok(), `sign-up failed with status ${res.status()}`).toBe(true);
  return email;
}

/** Types an email on the sign-in screen and moves on to the password step. */
export async function submitEmail(page: Page, email: string): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
}
