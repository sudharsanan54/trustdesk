export type ServerState = 'checking' | 'waking' | 'ready' | 'unavailable';

const GIVE_UP_AFTER = 120_000;
const PAUSE = 4_000;

/** Asks until the server is ready, for about two minutes. It never keeps a server awake after that. */
export async function waitForServer(
  onChange: (state: ServerState) => void,
  signal: AbortSignal,
  ask: typeof fetch = fetch,
): Promise<void> {
  onChange('checking');
  const slow = setTimeout(() => onChange('waking'), 3_000);
  const stop = AbortSignal.any([signal, AbortSignal.timeout(GIVE_UP_AFTER)]);
  try {
    while (!stop.aborted) {
      const ready = await ask('/api/v1/status', { signal: stop }).then(
        (response) => response.ok,
        () => false,
      );
      if (signal.aborted) return;
      if (ready) return onChange('ready');
      if (stop.aborted) break;
      onChange('waking');
      await new Promise((resolve) => setTimeout(resolve, PAUSE));
    }
    if (!signal.aborted) onChange('unavailable');
  } finally {
    clearTimeout(slow);
  }
}
