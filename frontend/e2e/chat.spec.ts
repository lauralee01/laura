import { expect, test, type Page, type Route } from '@playwright/test';
import { signUpViaApi } from './helpers';

/**
 * Replaces the chat stream with a scripted reply, in the same format the backend sends
 * (`data: {...}` lines). This keeps the tests free, fast and repeatable: they check how the
 * app handles a streamed reply, not what the AI model says. Sign-in, the chat page and every
 * other call still go to the real backend.
 */
async function fakeChatStream(
  page: Page,
  events: Record<string, unknown>[],
): Promise<void> {
  await page.route('**/api/chat/stream', (route: Route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
      body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    }),
  );
}

test.describe('chat', () => {
  test('a message gets a streamed reply and the box clears', async ({
    page,
  }) => {
    await signUpViaApi(page);
    await fakeChatStream(page, [
      { started: true },
      { chunk: 'Hello ' },
      { chunk: 'from ' },
      { chunk: 'Laura.' },
      { done: true, conversationId: 'e2e-conversation' },
    ]);
    await page.goto('/');

    const box = page.getByLabel('Message', { exact: true });
    await box.fill('Hi Laura');
    await page.getByRole('button', { name: 'Send message' }).click();

    await expect(page.getByText('Hi Laura')).toBeVisible();
    // The chunks are joined into one reply.
    await expect(page.getByText('Hello from Laura.')).toBeVisible();
    await expect(box).toHaveValue('');
    // Done streaming: the send button is back instead of the stop button.
    await expect(
      page.getByRole('button', { name: 'Send message' }),
    ).toBeVisible();
  });

  test('a failed reply shows an error the user can dismiss', async ({
    page,
  }) => {
    await signUpViaApi(page);
    await fakeChatStream(page, [
      { started: true },
      { error: 'The model is unavailable.' },
    ]);
    await page.goto('/');

    await page.getByLabel('Message', { exact: true }).fill('Hi Laura');
    await page.getByRole('button', { name: 'Send message' }).click();

    await expect(page.getByText('The model is unavailable.')).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss error' }).click();
    await expect(page.getByText('The model is unavailable.')).toBeHidden();
  });
});
