/**
 * Backend address baked into the build, used by vite.config.ts for both the
 * API client and the CSP.
 *
 * Cloudflare's build sets WORKERS_CI=1. There the API is on the site's own
 * address (worker/index.ts relays it), so the base is empty. Everywhere else
 * the browser calls App Engine directly.
 */
export const resolveApiBase = (env: Record<string, string | undefined>): string =>
  env.VITE_API_BASE_URL || (env.WORKERS_CI ? '' : 'https://househill.de.r.appspot.com');
