import { defineConfig, devices } from '@playwright/test';

// E2E runs against the production preview build on the mission's fixed port 5318.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5318',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 5318 --strictPort',
    port: 5318,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
