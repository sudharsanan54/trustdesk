import type { Env } from './env.ts';
import { problem } from './problem.ts';
import { openSession } from './session.ts';

const TIMEOUT_MS = 60_000; // A sleeping server takes about a minute to wake.

/** Sends an /api request to the Go API, so the browser only ever sees one address. */
export async function forward(
  request: Request,
  origin: string,
  access?: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const target = new URL(origin);
  target.pathname = pathname;
  target.search = search;

  // Only these are passed on. Cookies stay here, and callers can't fake their address.
  const headers = new Headers();
  for (const name of ['accept', 'content-type', 'idempotency-key']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (access) headers.set('authorization', `Bearer ${access}`);

  try {
    const response = await fetcher(target, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The host answers in the API's place while it wakes, and an unused name may be a stranger's.
    if (response.headers.get('x-trustdesk-api') !== '1') {
      await response.body?.cancel();
      return problem(503, 'The server is waking up. Try again in a minute.');
    }
    return response;
  } catch {
    return problem(503, 'The server is not answering. Try again in a minute.');
  }
}

/** Adds the person's session to an /api request, and saves the session if it had to be renewed. */
export async function api(
  request: Request,
  env: Omit<Env, 'API_LIMIT' | 'AUTH_LIMIT'>,
  pathname: string,
): Promise<Response> {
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
