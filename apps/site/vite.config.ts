import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';

/** The extension's Chrome Web Store page. Empty until it's published; the page changes its install steps to match. */
const STORE_URL = '';

// Link previews need full addresses. Vercel says what the production one is.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
process.env.VITE_SITE_URL = domain ? `https://${domain}` : 'http://localhost:4320';

/** Keeps `<!--if store-->` or `<!--if no-store-->` blocks, depending on whether there is a store page. */
function installSteps(): Plugin {
  return {
    name: 'install-steps',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace(/<!--if (store|no-store)-->(.*?)<!--endif-->/gs, (_, when, block) => ((when === 'store') === (STORE_URL !== '') ? block : ''))
          .replaceAll('STORE_URL', STORE_URL),
    },
  };
}

export default defineConfig({
  plugins: [svelte(), installSteps()],
  // The app's stylesheet uses light-dark(); older targets would have it rewritten.
  build: {
    target: ['chrome123', 'safari17.5', 'firefox120'],
    rollupOptions: { input: { index: 'index.html', demo: 'demo/index.html' } },
  },
  server: { port: 4320 },
  preview: { port: 4320 },
});
