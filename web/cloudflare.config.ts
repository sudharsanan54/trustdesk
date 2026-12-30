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
      // Render added the ending. The plain name may be a stranger's, so never use it.
      API_ORIGIN: bindings.text(
        process.env.API_ORIGIN ?? 'https://trustdesk-api-uq2f.onrender.com',
      ),
    },
    workersDev: true,
    previewUrls: false,
    observability: { enabled: true },
  },
});
