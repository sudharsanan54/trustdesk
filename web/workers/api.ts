import { problem } from './problem.ts';

const TIMEOUT_MS = 60_000; // A sleeping server takes about a minute to wake.

/** Sends an /api request to the Go API, so the browser only ever sees one address. */
export async function forward(
  request: Request,
  origin: string | undefined,
  access?: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!origin) return problem(503, 'The server is not connected yet.');

  const { pathname, search } = new URL(request.url);
  const target = new URL(origin);
  target.pathname = pathname;
  target.search = search;

  // Only these are passed on. Cookies stay here, and callers can't fake their address.
  const headers = new Headers();
  for (const name of ['accept', 'content-type', 'idempotency-key', 'if-match']) {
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
