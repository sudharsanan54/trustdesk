import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './workers/app.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'trustdesk',
    entrypoint,
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    // Only addresses that match no file reach the Worker, and /api always does.
    assets: { runWorkerFirst: ['/api', '/api/*'] },
    env: {
      // The API's real address on Render. Check it in Render first: a plain name may be a stranger's.
      API_ORIGIN: bindings.text(process.env.API_ORIGIN ?? ''),
    },
    workersDev: true,
    previewUrls: false,
    observability: { enabled: true },
  },
});
