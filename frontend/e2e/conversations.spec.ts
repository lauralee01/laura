import { expect, test, type Page } from '@playwright/test';

const updatedAt = '2026-01-01T00:00:00Z';
const active = { id: 'a', preview: 'Active chat', updatedAt };
const other = { id: 'b', preview: 'Other chat', updatedAt };
const endpoint = '**/api/chat/conversations';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { user: { id: 'test', email: 'test@example.com' } },
    }),
  );
  await page.route('**/api/chat/history', (route) =>
    route.fulfill({
      json: {
        conversationId: active.id,
        messages: [{ role: 'user', content: 'Original transcript' }],
      },
    }),
  );
  await page.route(endpoint, (route) =>
    route.fulfill({ json: { conversations: [active, other] } }),
  );
  await page.route(endpoint + '/*', (route) => route.fulfill({ json: {} }));
  await page.goto('/');
  await expect(page.getByText('Original transcript')).toBeVisible();
});

async function deleteChat(page: Page, title: string) {
  await page.getByRole('button', { name: 'Chat options: ' + title }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();
}

test('failed fallback history cannot restore a deleted transcript', async ({
  page,
}) => {
  await page.route(endpoint, (route) =>
    route.fulfill({ json: { conversations: [other] } }),
  );
  await page.route('**/api/chat/history?conversationId=b', (route) =>
    route.fulfill({ status: 500 }),
  );
  await deleteChat(page, active.preview);
  await expect(page.getByText('Could not load this chat.')).toBeVisible();
  await expect(page.getByText('Original transcript')).toHaveCount(0);
  await expect(page.getByText(active.preview)).toHaveCount(0);
});

test('a late rename refresh cannot bring back a deleted chat', async ({
  page,
}) => {
  const renamed = { ...active, preview: 'Renamed' };
  const pending = page.waitForRequest('**/api/chat/conversations');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route(endpoint, async (route) => {
    if (++requests === 1) {
      await gate;
      await route.fulfill({ json: { conversations: [active, other] } });
    } else {
      await route.fulfill({ json: { conversations: [renamed] } });
    }
  });
  await page.getByRole('button', { name: 'Chat options: Active chat' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill(renamed.preview);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const first = await pending;
  await deleteChat(page, other.preview);
  await expect(page.getByText(renamed.preview)).toBeVisible();
  release();
  await (await first.response())?.finished();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(page.getByText(other.preview)).toHaveCount(0);
  await expect(page.getByText(renamed.preview)).toBeVisible();
  await expect(page.getByText('Original transcript')).toBeVisible();
});

test('delete stays pending until the server responds', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(endpoint + '/b', async (route) => {
    await gate;
    await route.fulfill({ json: {} });
  });
  await page.route(endpoint, (route) =>
    route.fulfill({ json: { conversations: [active] } }),
  );
  await deleteChat(page, other.preview);
  const dialog = page.getByRole('alertdialog');
  try {
    await expect(dialog.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  } finally {
    release();
  }
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(other.preview)).toHaveCount(0);
});

test('a blank title cannot be saved and Escape cancels rename', async ({ page }) => {
  await page.getByRole('button', { name: 'Chat options: Active chat' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const title = page.getByRole('textbox', { name: 'Chat title' });
  await title.fill('   ');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await title.press('Escape');
  await expect(title).toHaveCount(0);
  await expect(page.getByText(active.preview)).toBeVisible();
});
