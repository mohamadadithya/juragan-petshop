import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: { '@sim': fileURLToPath(new URL('./src/sim', import.meta.url)) },
  },
  test: {
    include: ['tests/sim/**/*.test.ts', 'tests/worker/**/*.test.ts'],
    setupFiles: ['@vitest/web-worker'],
    coverage: {
      provider: 'v8',
      include: ['src/sim/**/*.ts'],
      thresholds: { lines: 80 },
    },
  },
});
