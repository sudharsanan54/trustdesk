import { createRequestHandler } from 'react-router';
import { forward } from './api.ts';
import { auth } from './auth.ts';
import type { Env } from './env.ts';
import { refuse } from './guard.ts';
import { problem } from './problem.ts';
import { openSession } from './session.ts';

const renderPage = createRequestHandler(
  () => import('virtual:react-router/server-build'),
  import.meta.env.MODE,
);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/auth/')) return (await refuse(request, env)) ?? auth(request, env);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return (await refuse(request, env)) ?? api(request, env, pathname);
    }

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

async function api(request: Request, env: Env, pathname: string): Promise<Response> {
  if (pathname === '/api/v1/status') return forward(request, env.API_ORIGIN);
  const session = await openSession(request, env);
  if (session.state === 'unknown') {
    return problem(503, 'The sign-in service is not answering. Try again in a minute.');
  }
  const access = session.state === 'open' ? session.tokens.access : undefined;
  const response = await forward(request, env.API_ORIGIN, access);
  if (!session.setCookie) return response;
  const renewed = new Response(response.body, response);
  renewed.headers.set('set-cookie', session.setCookie);
  return renewed;
}
