import { defineConfig } from '@playwright/test'

/**
 * End-to-end tests against the real running stack (frontend :5173, backend :8000, PostgreSQL).
 * Start both servers first (see README). Uses the locally installed Microsoft Edge, so no browser download.
 * Staff credentials come from env vars (E2E_HR_EMAIL, E2E_HR_PASSWORD, E2E_RECRUITER_EMAIL, E2E_RECRUITER_PASSWORD).
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  expect: { timeout: 90_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.E2E_BROWSER_CHANNEL ?? 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
