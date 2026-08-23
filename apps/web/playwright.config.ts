import { defineConfig, devices } from '@playwright/test'

const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:3000'
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000'

/**
 * End-to-end suite.
 *
 * The tests drive the real stack (Nuxt + Fastify + Postgres + Redis), so they
 * need a seeded database — run `pnpm db:migrate && pnpm db:seed` first. Set
 * `PLAYWRIGHT_CHROMIUM_PATH` when using a Chromium that Playwright did not
 * download itself.
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],

  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } }
      : {}),
  },

  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // iPhone-class viewport with touch, to cover the mobile-first layout.
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],

  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : [
        {
          command: 'pnpm --filter @streambox/api dev',
          url: `${API_URL}/health`,
          reuseExistingServer: true,
          timeout: 120_000,
          cwd: '../..',
          /*
           * One browser driving the whole suite from a single IP legitimately
           * exceeds the production rate limits, and throttled requests would
           * look like application failures. Rate limiting itself is covered by
           * the API integration suite.
           */
          env: { RATE_LIMIT_MAX: '100000', AUTH_RATE_LIMIT_MAX: '100000' },
        },
        {
          command: 'pnpm --filter @streambox/web dev',
          url: WEB_URL,
          reuseExistingServer: true,
          timeout: 180_000,
          cwd: '../..',
        },
      ],
})
