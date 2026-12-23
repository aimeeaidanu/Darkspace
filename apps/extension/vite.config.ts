import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [svelte()],
  build: {
    assetsInlineLimit: 0,
    target: 'chrome123',
    modulePreload: false,
    rollupOptions: {
      input: { dashboard: 'dashboard.html', background: 'src/background.ts' },
      output: { entryFileNames: '[name].js' },
    },
  },
  test: { include: ['test/**/*.test.ts'] },
} as import('vitest/config').ViteUserConfig);
