import { expect, test } from '@playwright/test';
import { PASSWORD, signUpViaApi, submitEmail, uniqueEmail } from './helpers';

test.describe('signing in and out', () => {
  test('a signed-out visitor to the chat is sent to /login', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page).toHaveURL('/login');
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  });

  test('a new visitor can create an account and reach the chat', async ({
    page,
  }) => {
    const email = uniqueEmail();
    await page.goto('/login');

    await submitEmail(page, email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();

    // An unknown email gets offered a new account instead of an error.
    await expect(
      page.getByRole('heading', { name: /couldn't find an account/i }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Create my account' }).click();

    await expect(page).toHaveURL('/');
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible();
  });

  test('an existing account can sign in, and a wrong password is refused', async ({
    page,
    context,
  }) => {
    const email = await signUpViaApi(page);
    await context.clearCookies();

    await page.goto('/login');
    await submitEmail(page, email);

    await page.getByLabel('Password', { exact: true }).fill('not the right password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText("That password didn't match")).toBeVisible();
    await expect(page).toHaveURL('/login');

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL('/');
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible();
  });

  test('/login sends an already signed-in user to the chat', async ({
    page,
  }) => {
    await signUpViaApi(page);

    await page.goto('/login');

    await expect(page).toHaveURL('/');
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible();
  });

  test('signing out ends the session', async ({ page }) => {
    await signUpViaApi(page);
    await page.goto('/');
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL('/login');

    // The session is really gone: the chat is not reachable any more.
    await page.goto('/');
    await expect(page).toHaveURL('/login');
  });

  test('a failed sign-out says so and keeps the user signed in', async ({
    page,
  }) => {
    await signUpViaApi(page);
    await page.goto('/');
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible();

    await page.route('**/api/auth/logout', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'boom' }),
      }),
    );

    await page.getByRole('button', { name: 'Log out' }).click();

    await expect(
      page.getByRole('button', { name: "Couldn't log out. Try again" }),
    ).toBeVisible();
    await expect(page).toHaveURL('/');

    // Once the server works again, the same button signs out.
    await page.unroute('**/api/auth/logout');
    await page
      .getByRole('button', { name: "Couldn't log out. Try again" })
      .click();
    await expect(page).toHaveURL('/login');
  });
});

test('skipping prompts and switching email clears the pending signup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 401 }));
  await page.route('**/api/auth/check-email', (route) =>
    route.fulfill({ json: { exists: false } }),
  );
  await page.goto('/login');
  await page.getByRole('button', { name: 'Skip' }).click();
  const email = page.getByLabel('Email', { exact: true });
  await expect(email).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await email.fill('new@example.test');
  await email.press('Enter');

  const password = page.getByLabel('Password', { exact: true });
  await expect(password).toHaveAttribute('autocomplete', 'new-password');
  await password.fill(PASSWORD);
  await password.press('Enter');
  await page.getByRole('button', { name: 'Use a different email' }).click();
  await expect(email).toHaveValue('');
  await email.fill('other@example.test');
  await email.press('Enter');
  await expect(password).toHaveValue('');
});
