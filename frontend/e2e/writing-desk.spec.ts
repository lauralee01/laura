import { expect, test, type Page } from '@playwright/test';

const endpoint = '**/api/writing-desk';
const updatedAt = '2026-01-01T00:00:00Z';
const first = {
  id: 1, title: 'First', body: 'First body', preview: 'First body',
  tone: null, updatedAt, createdAt: updatedAt, versions: [],
};
const second = { ...first, id: 2, title: 'Second', body: 'Second body', preview: 'Second body' };

function button(page: Page, name: string | RegExp) {
  return page.getByRole('button', { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: { id: 'test', email: 'test@example.com' } } }),
  );
  await page.route('**/api/chat/history', (route) =>
    route.fulfill({ json: { messages: [] } }),
  );
  await page.route(endpoint, (route) =>
    route.fulfill({ json: { drafts: [first, second] } }),
  );
  await page.goto('/');
  await button(page, 'Writing desk').click();
  await expect(button(page, /First/)).toBeVisible();
});

for (const next of ['second draft', 'new draft', 'reopened panel']) {
  test('a late response cannot replace the ' + next, async ({ page }) => {
    const url = endpoint + '/1';
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route(url, async (route) => {
      await gate;
      await route.fulfill({ json: { draft: first } });
    });
    await page.route(endpoint + '/2', (route) =>
      route.fulfill({ json: { draft: second } }),
    );
    const pending = page.waitForRequest(url);
    await button(page, /First/).click();
    await pending;
    if (next === 'reopened panel') {
      await button(page, 'Close').click();
      await button(page, 'Writing desk').click();
    } else {
      await button(page, next === 'new draft' ? /New draft/ : /Second/).click();
      await expect(page.getByRole('dialog').locator('textarea')).toBeVisible();
    }
    const finished = page.waitForResponse(url);
    release();
    await (await finished).finished();
    await page.evaluate(() => new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    ));
    if (next === 'reopened panel') {
      await expect(button(page, /New draft/)).toBeVisible();
    } else {
      await expect(page.getByRole('dialog').locator('textarea')).toHaveValue(
        next === 'new draft' ? '' : second.body,
      );
    }
  });
}

test('edits during creation survive and the next save updates the same draft', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const methods: string[] = [];
  await page.route(endpoint + '**', async (route) => {
    const request = route.request();
    methods.push(request.method());
    if (request.method() === 'GET') return route.fulfill({ status: 503 });
    await gate;
    await route.fulfill({ json: { draft: { ...first, id: 3, ...request.postDataJSON() } } });
  });
  await button(page, /New draft/).click();
  const panel = page.getByRole('dialog');
  const body = panel.locator('textarea');
  await body.fill('Original');
  const started = page.waitForRequest(endpoint);
  await button(page, 'Save').click();
  await started;
  await body.fill('Revised');
  await panel.getByLabel('Title').fill('New title');
  await panel.getByLabel('Tone').fill('Warm');
  release();
  await expect(panel.getByText('Unsaved changes')).toBeVisible();
  await expect(body).toHaveValue('Revised');
  await expect(panel.getByLabel('Title')).toHaveValue('New title');
  await expect(panel.getByLabel('Tone')).toHaveValue('Warm');
  const patch = page.waitForRequest(endpoint + '/3');
  await button(page, 'Save').click();
  expect((await patch).postDataJSON()).toEqual({
    title: 'New title', tone: 'Warm', body: 'Revised',
  });
  await expect(panel.getByText('Draft saved.')).toBeVisible();
  await button(page, /All drafts/).click();
  await expect(button(page, /New title/)).toContainText('Revised');
  expect(methods).toEqual(['POST', 'PATCH']);
});

test('a failed save leaves the text available for retry', async ({ page }) => {
  await page.route(endpoint, (route) => route.fulfill({ status: 503 }));
  await button(page, /New draft/).click();
  const panel = page.getByRole('dialog');
  await panel.locator('textarea').fill('Keep me');
  await button(page, 'Save').click();
  await expect(panel.getByText(/request failed/)).toBeVisible();
  await expect(panel.locator('textarea')).toHaveValue('Keep me');
  await expect(button(page, 'Save')).toBeEnabled();
});
