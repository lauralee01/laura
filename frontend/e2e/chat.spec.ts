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

  test('Send returns the revision displayed on the email preview', async ({ page }) => {
    await signUpViaApi(page);
    await fakeChatStream(page, [
      { chunk: 'Review draft' },
      { confirmPrompt: { kind: 'email_send', approvalId: 'revision-1',
        confirmLabel: 'Send', cancelLabel: 'Cancel', confirmText: 'send', cancelText: 'cancel' } },
      { done: true, conversationId: 'thread-1' },
    ]);
    await page.goto('/');
    await page.getByLabel('Message', { exact: true }).fill('Draft an email');
    await page.getByRole('button', { name: 'Send message' }).click();
    const sent = page.waitForRequest('**/api/chat/stream');
    await page.getByRole('button', {name:'Send',exact:true}).click();
    expect((await sent).postDataJSON()).toMatchObject({
      conversationId: 'thread-1', approvalId: 'revision-1', message: 'send',
    });
  });

  test('a history warning keeps the reply and action receipt on screen', async ({ page }) => {
    await signUpViaApi(page);
    await fakeChatStream(page, [
      { chunk: 'Lunch is scheduled.' },
      { receipt: { kind: 'calendar_created', title: 'Event added to Calendar' } },
      { done: true, conversationId: 'thread-1', historyWarning: 'Reply may be missing from history.' },
    ]);
    await page.goto('/');
    const box = page.getByLabel('Message', { exact: true });
    await box.fill('Schedule lunch');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText('Reply may be missing from history.')).toBeVisible();
    await expect(page.getByText('Lunch is scheduled.')).toBeVisible();
    await expect(page.getByText('Event added to Calendar')).toBeVisible();
    await expect(box).toHaveValue('');
  });

  // These transport-only scenarios need no new accounts or live actions.
  async function mockChatSession(page: Page) {
    await page.route('**/api/**', route => route.fulfill({ json: {} }));
    await page.route('**/api/auth/me', route => route.fulfill({
      json: { user: {id: 'test', email: 'test@example.com'} },
    }));
    await page.route('**/api/chat/history', route => route.fulfill({
      json: {conversationId: 'thread-1', messages: []},
    }));
  }

  for (const partial of ['', 'Once upon a time']) {
    test('Stop cancels ' + (partial ? 'mid-reply' : 'while thinking') + ' and releases the composer', async ({ page }) => {
      await mockChatSession(page);
      await page.addInitScript((text) => {
        const nativeFetch = window.fetch.bind(window);
        let first = true;
        window.fetch = async (url, init) => {
          if (!String(url).endsWith('/chat/stream')) return nativeFetch(url, init);
          if (!first) return new Response('data: {"chunk":"Next answer"}\n\ndata: {"done":true}\n\n');
          first = false;
          init?.signal?.addEventListener('abort', () => {
            document.body.dataset.fetchAborted = 'yes';
          });
          return new Response(new ReadableStream({
            start(controller) {
              const event = text ? { chunk: text } : { status: { label: 'Still thinking' } };
              controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(event) + '\n\n'));
            },
            cancel() { document.body.dataset.readerCancelled = 'yes'; },
          }));
        };
      }, partial);
      await page.goto('/');
      const box = page.getByLabel('Message', { exact: true });
      await box.fill('Tell me a story');
      await box.press('Enter');
      await expect(page.getByText(partial || 'Still thinking')).toBeVisible();
      await page.getByRole('button', { name: 'Stop generating' }).click();
      await expect(page.locator('body')).toHaveAttribute('data-fetch-aborted', 'yes');
      await expect(page.locator('body')).toHaveAttribute('data-reader-cancelled', 'yes');
      await expect(page.getByText('Generation stopped')).toBeVisible();
      await expect(page.getByText('Reply interrupted')).toHaveCount(0);
      if (partial) await expect(page.getByText(partial)).toBeVisible();
      await expect(box).toBeEditable();
      await box.fill('Continue');
      await box.press('Enter');
      await expect(page.getByText('Next answer')).toBeVisible();
    });
  }

  test('an interrupted reply stays visible and can be continued without replay', async ({page}) => {
    await mockChatSession(page);
    const requests: Array<{message: string; history: {content: string}[]}> = [];
    await page.route('**/api/chat/stream', async (route) => {
      requests.push(route.request().postDataJSON());
      const events = requests.length === 1
        ? [{started: true}, {chunk: 'The first '}, {chunk: 'part'}]
        : [{chunk: 'The next part'}, {done: true}];
      await route.fulfill({
        contentType: 'text/event-stream',
        body: events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
      });
    });
    await page.goto('/');
    const box = page.getByLabel('Message', {exact:true});
    await box.fill('Tell me a story');
    await box.press('Enter');
    await expect(page.getByText('Reply interrupted', {exact:true})).toBeVisible();
    await expect(page.getByText('The first part')).toBeVisible();
    await expect(page.getByText('Tell me a story')).toBeVisible();
    await expect(box).toHaveValue('');
    await box.fill('Continue');
    await box.press('Enter');
    await expect(page.getByText('The next part')).toBeVisible();
    expect(requests.map(r => r.message)).toEqual(['Tell me a story','Continue']);
    expect(requests[1].history.at(-1)?.content).toBe('The first part');
  });

  test('a cut before any text does not queue the message for resending', async ({page}) => {
    await mockChatSession(page);
    await fakeChatStream(page, [{started:true}]);
    await page.goto('/');
    const box = page.getByLabel('Message', {exact:true});
    await box.fill('Schedule lunch');
    await box.press('Enter');
    await expect(page.getByText('No reply confirmed')).toBeVisible();
    await expect(box).toHaveValue('');
  });

  test('a provider error after a chunk keeps the partial answer', async ({page}) => {
    await mockChatSession(page);
    await fakeChatStream(page, [{chunk:'Opening sentence'}, {error:'Model interrupted', interrupted:true}]);
    await page.goto('/');
    const box = page.getByLabel('Message', {exact:true});
    await box.fill('Write a story');
    await box.press('Enter');
    await expect(page.getByText('Reply interrupted', {exact:true})).toBeVisible();
    await expect(page.getByText('Opening sentence')).toBeVisible();
    await expect(box).toHaveValue('');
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
