import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: { port: 4310, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { assetsInlineLimit: 0, target: ['es2022', 'chrome123', 'safari17.5'], modulePreload: false },
});
