import type { Env } from './env.ts';
import { problem } from './problem.ts';

/** Refuses changes sent from other sites, and too many requests from one address. */
export async function refuse(request: Request, env: Env): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== url.origin) {
    return problem(403, 'This request did not come from TrustDesk. Reload the page and try again.');
  }
  const limiter = url.pathname.startsWith('/auth/') ? env.AUTH_LIMIT : env.API_LIMIT;
  const { success } = await limiter.limit({
    key: request.headers.get('cf-connecting-ip') ?? 'local',
  });
  if (success) return;
  // These two are opened as pages, so the person must see a page.
  if (url.pathname === '/auth/google' || url.pathname === '/auth/callback') {
    return new Response(null, { status: 303, headers: { location: '/sign-in?problem=busy' } });
  }
  return problem(429, 'Too many requests. Wait a minute, then try again.');
}
