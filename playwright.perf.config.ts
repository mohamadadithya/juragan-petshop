import { defineConfig, devices } from '@playwright/test';

// Long-running performance checks against the dev server (dev overlay enabled). `pnpm test:perf`.
const baseURL = 'http://localhost:5174/juragan-petshop/';

export default defineConfig({
  testDir: 'tests/perf',
  timeout: 10 * 60_000,
  use: { baseURL },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm dev --port 5174 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
