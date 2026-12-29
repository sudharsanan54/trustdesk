import { createRequestHandler } from 'react-router';
import { forward } from './api.ts';

const renderPage = createRequestHandler(
  () => import('virtual:react-router/server-build'),
  import.meta.env.MODE,
);

export default {
  async fetch(request: Request, env: { API_ORIGIN: string }): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/'))
      return forward(request, env.API_ORIGIN);

    const page = await renderPage(request);
    // Files get these from public/_headers. Keep the two in step.
    const response = new Response(page.body, page);
    response.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=()',
    );
    return response;
  },
};
