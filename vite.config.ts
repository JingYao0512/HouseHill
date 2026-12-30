import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveApiBase } from './apiBase';

// Replaces %API_BASE% in index.html with the resolved backend URL so the
// CSP `connect-src` directive matches whatever Vite is actually pointing at.
// Resolution order: process env → .env.local → .env → fallback.
const cspInjector = (apiBase: string): Plugin => ({
  name: 'csp-api-base-injector',
  transformIndexHtml(html) {
    return html.replaceAll('%API_BASE%', apiBase);
  },
});

// Relative asset URLs, so one build works both under /HouseHill/ (GitHub Pages)
// and at the domain root (Cloudflare). Safe because routing is hash-based:
// the page itself is always served from the same path.
export default defineConfig(({ mode }) => {
  const apiBase = resolveApiBase(loadEnv(mode, process.cwd(), ''));

  return {
    plugins: [react(), cspInjector(apiBase)],
    // api.ts and the CSP must always agree on the address
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBase) },
    base: './',
    server: {
      port: 5173,
      host: true,
    },
  };
});
