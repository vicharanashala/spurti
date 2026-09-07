import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // The vitest API specs live alongside the Playwright specs. Exclude them so
  // `npx playwright test` / `npm run test:e2e` doesn't try to load vitest imports.
  testIgnore: ['**/exitTicket.spec.js', '**/faq.spec.js'],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
});
