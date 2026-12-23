import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: { id: 'test', email: 'test@example.com' } } }),
  );
  await page.route('**/api/chat/history', (route) =>
    route.fulfill({ json: { messages: [] } }),
  );
  await page.route('**/api/chat/conversations', (route) =>
    route.fulfill({ json: { conversations: [] } }),
  );
});

test('edited memory is displayed after saving', async ({ page }) => {
  const memory = { id: 1, content: 'Tea', createdAt: '2026-01-01T00:00:00Z' };
  await page.route('**/api/memory', (route) =>
    route.fulfill({ json: { memories: [memory] } }),
  );
  await page.route('**/api/memory/1', (route) =>
    route.fulfill({ json: { memory: { ...memory, ...route.request().postDataJSON() } } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Memories' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('button', { name: 'Edit' }).click();
  await panel.getByRole('textbox').fill('Green tea');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByText('Green tea')).toBeVisible();
  await expect(panel.getByText('Memory updated.')).toBeVisible();
});

test('settings validate meeting length and save the corrected value', async ({ page }) => {
  const prefs = { timeZone: 'America/New_York', defaultMeetingMinutes: 30 };
  await page.route('**/api/me/preferences', (route) =>
    route.fulfill({ json: { ...prefs, ...route.request().postDataJSON() } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const minutes = page.getByRole('spinbutton');
  await expect(minutes).toHaveValue('30');
  await minutes.fill('5');
  const save = page.getByRole('button', { name: 'Save settings' });
  await save.click();
  await expect(page.getByText(/Meeting length must be/)).toBeVisible();
  await minutes.fill('45');
  await save.click();
  await expect(page.getByText('Settings saved.')).toBeVisible();
  await expect(minutes).toHaveValue('45');
});

test('Google controls share a single status refresh', async ({ page }) => {
  let connected = false;
  let requests = 0;
  await page.route('**/api/integrations/google/status', (route) => {
    requests++;
    return route.fulfill({ json: { connected } });
  });
  await page.goto('/');
  const tip = page.getByRole('button', { name: 'Dismiss Google tip' });
  await expect(tip).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect Google' })).toBeVisible();
  expect(requests).toBe(1);
  connected = true;
  await page.evaluate(() => window.dispatchEvent(new Event('google-connection-changed')));
  await expect(page.locator('aside').getByText('Google connected')).toBeVisible();
  await expect(tip).toHaveCount(0);
  expect(requests).toBe(2);
});
