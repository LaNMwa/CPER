import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 150_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: 'tests/e2e-results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:3101',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } },
    },
  ],
  webServer: {
    command: 'npx next start -p 3101 -H 127.0.0.1',
    url: 'http://127.0.0.1:3101',
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      CPER_DISABLE_DISK_STORE: '1',
    },
  },
});
