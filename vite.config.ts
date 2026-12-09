import { defineConfig, type Plugin } from 'vite';

const ANALYTICS_SNIPPET =
  '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token":"8a39a4fd4f5f496ea1e2666385ea9b00"}\'></script>';

function cloudflareAnalyticsPlugin(): Plugin {
  return {
    name: 'cloudflare-analytics',
    transformIndexHtml(html) {
      if (process.env.ENABLE_ANALYTICS !== 'true') {
        return html;
      }
      return html.replace('</body>', `    ${ANALYTICS_SNIPPET}\n  </body>`);
    },
  };
}

// D-14/QLT-008: the application builds to plain static assets with no server
// runtime. `base: './'` keeps the build servable from any directory or host.
export default defineConfig({
  root: 'ts/app',
  base: './',
  plugins: [cloudflareAnalyticsPlugin()],
  build: {
    outDir: '../../build',
    emptyOutDir: true,
    target: 'es2022',
  },
});
