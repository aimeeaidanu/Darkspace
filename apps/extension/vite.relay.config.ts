import { defineConfig } from 'vite';

// Content scripts can't be ES modules, so this one is bundled on its own.
export default defineConfig({
  publicDir: false,
  build: {
    target: 'chrome123',
    emptyOutDir: false,
    lib: { entry: 'src/relay.ts', formats: ['iife'], name: 'relay', fileName: () => 'relay.js' },
  },
});
