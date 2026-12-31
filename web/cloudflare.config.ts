import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './workers/app.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'trustdesk',
    entrypoint,
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    // Only addresses that match no file reach the Worker, and /api and /auth always do.
    assets: { runWorkerFirst: ['/api', '/api/*', '/auth/*'] },
    env: {
      // Render added the ending. The plain name may be a stranger's, so never use it.
      API_ORIGIN: bindings.text(
        process.env.API_ORIGIN ?? 'https://trustdesk-api-uq2f.onrender.com',
      ),
      // Public by design: this key only opens the sign-in service, and no tables.
      AUTH_URL: bindings.text(
        process.env.AUTH_URL ?? 'https://ksrklmsrkbuitvharsfz.supabase.co/auth/v1',
      ),
      AUTH_KEY: bindings.text('sb_publishable_NnxGPN4ThATp9HmbMBZ9zw_R1inNy5F'),
      // Per visitor address, per minute. An office can share one address, and a sign-in takes about 5. Each namespace must be unique in the Cloudflare account.
      AUTH_LIMIT: bindings.rateLimit({ namespace: '4101', simple: { limit: 60, period: 60 } }),
      API_LIMIT: bindings.rateLimit({ namespace: '4102', simple: { limit: 120, period: 60 } }),
    },
    workersDev: true,
    previewUrls: false,
    observability: { enabled: true },
  },
});
