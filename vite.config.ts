import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves the site from /<repo-name>/
  base: '/juragan-petshop/',
  plugins: [svelte()],
  worker: { format: 'es' },
});
