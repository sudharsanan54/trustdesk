import { waitForServer } from './wait-for-server.ts';

/** An error the API or Worker explained. "fields" says which part of a form to fix. */
export class Problem extends Error {
  constructor(
    readonly status: number,
    detail: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(detail);
  }
}

async function once<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Problem(0, 'You seem to be offline. Check your connection, then try again.');
  }
  const body = (await response.json().catch(() => ({}))) as {
    detail?: string;
    fields?: Record<string, string>;
  };
  if (response.ok) return body as T;
  throw new Problem(
    response.status,
    body.detail ?? 'Something went wrong. Try again.',
    body.fields,
  );
}

export const askWorker = <T>(path: string, body?: object) =>
  once<T>(path, body ? { method: 'POST', body: JSON.stringify(body) } : {});

/**
 * Asks the API, and waits once if the server is asleep. Asking again is safe:
 * reading changes nothing, and every change carries a key that is only used once.
 */
export async function askApi<T>(
  path: string,
  signal: AbortSignal,
  onWaking: (waking: boolean) => void,
  change?: { body: object; key: string },
): Promise<T> {
  const init: RequestInit = { signal };
  if (change) {
    init.method = 'POST';
    init.body = JSON.stringify(change.body);
    init.headers = { 'content-type': 'application/json', 'idempotency-key': change.key };
  }
  const slow = setTimeout(() => onWaking(true), 3_000);
  try {
    return await once<T>(path, init);
  } catch (error) {
    if (!(error instanceof Problem) || error.status !== 503) throw error;
    onWaking(true);
    let ready = false;
    await waitForServer((state) => (ready = state === 'ready'), signal);
    if (!ready) throw error;
    return await once<T>(path, init);
  } finally {
    clearTimeout(slow);
    onWaking(false);
  }
}
