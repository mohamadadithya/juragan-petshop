import { defineConfig, devices } from '@playwright/test';

// Long-running performance checks against the dev server (dev overlay enabled). `pnpm test:perf`.
const baseURL = 'http://localhost:5174/juragan-petshop/';

export default defineConfig({
  testDir: 'tests/perf',
  timeout: 10 * 60_000,
  use: { baseURL },
  // Full Chromium (new headless mode), not the headless shell: the shell renders WebGL on the
  // CPU (SwiftShader), which shows up as 50-400 ms "Commit" long tasks that real browsers do
  // not have. CHANNEL=chrome measures with an installed Google Chrome instead.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: process.env.CHANNEL ?? 'chromium' },
    },
  ],
  webServer: {
    command: 'pnpm dev --port 5174 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
