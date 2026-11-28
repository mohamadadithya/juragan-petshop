import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

const WORKER_INTEGRATION = 'tests/worker/worker.test.ts';

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/sim/**/*.ts'],
      thresholds: { lines: 80 },
    },
    // The emulated worker reloads sim modules and overwrites their v8 coverage,
    // so the real-worker test runs as its own project without coverage (see `pnpm test`).
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [
            'tests/sim/**/*.test.ts',
            'tests/worker/**/*.test.ts',
            'tests/persistence/**/*.test.ts',
            'tests/render/**/*.test.ts',
            'tests/dev/**/*.test.ts',
          ],
          exclude: [WORKER_INTEGRATION],
        },
      },
      {
        extends: true,
        test: { name: 'worker', include: [WORKER_INTEGRATION], setupFiles: ['@vitest/web-worker'] },
      },
    ],
  },
});
