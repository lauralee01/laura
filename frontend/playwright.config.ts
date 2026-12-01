import { defineConfig, devices } from '@playwright/test';

/**
 * Browser end-to-end tests. They start their own copy of the backend and the frontend on
 * ports of their own (4100 and 3100), so they never touch a dev server you have running.
 *
 * The backend runs against a TEST database, which must already be migrated:
 *   E2E_DATABASE_URL=postgres://laura:<password>@localhost:5432/laura_test npm run test:e2e
 * (see the README, "Tests"). The database name must contain "test"; this file refuses anything else,
 * so the tests can never create accounts in a real database.
 */

const FRONTEND_PORT = 3100;
const BACKEND_PORT = 4100;
const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;
const BACKEND_URL = `http://localhost:${BACKEND_PORT}`;
const isCI = Boolean(process.env.CI);

// Same default as the CI database service in .github/workflows/ci.yml.
const databaseUrl =
  process.env.E2E_DATABASE_URL ??
  'postgres://laura:laura@localhost:5432/laura_test';

const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');
if (!databaseName.toLowerCase().includes('test')) {
  throw new Error(
    `E2E_DATABASE_URL must point at a database whose name contains "test" (got "${databaseName}").`,
  );
}

export default defineConfig({
  testDir: './e2e',
  // One worker: the sign-up and sign-in rate limits are per IP, and the tests share one server.
  workers: 1,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 10_000 },

  use: {
    baseURL: FRONTEND_URL,
    // The sign-in page types its greeting out letter by letter. Skip that in tests.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    // On a Mac, use the installed Chrome (Playwright's own download needs a newer macOS).
    // CI uses Playwright's Chromium.
    ...(isCI ? {} : { channel: 'chrome' }),
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  webServer: [
    {
      command: 'npm run build && npm run start:prod',
      cwd: '../backend',
      url: `${BACKEND_URL}/`,
      reuseExistingServer: !isCI,
      timeout: 180_000,
      env: {
        PORT: String(BACKEND_PORT),
        DATABASE_URL: databaseUrl,
        CORS_ORIGIN: FRONTEND_URL,
        FRONTEND_URL,
        // Chat replies are faked in the tests, so no real model key is used.
        GEMINI_API_KEY: 'e2e-placeholder',
        NODE_ENV: 'test',
        SESSION_COOKIE_SAME_SITE: 'lax',
        TRUST_PROXY_HOPS: '1',
      },
    },
    {
      command: `npm run build && npm run start -- --port ${FRONTEND_PORT}`,
      url: `${FRONTEND_URL}/login`,
      reuseExistingServer: !isCI,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_API_BASE_URL: '/api',
        BACKEND_URL,
      },
    },
  ],
});
