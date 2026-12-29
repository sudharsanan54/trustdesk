import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type ServerState, waitForServer } from './wait-for-server.ts';

beforeEach(() => {
  vi.useFakeTimers();
  // The built-in timeout signal ignores fake timers.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), ms);
    return controller.signal;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function start(ask: typeof fetch) {
  const states: ServerState[] = [];
  const controller = new AbortController();
  const done = waitForServer((state) => states.push(state), controller.signal, ask);
  return { states, controller, done };
}

test('a server that is awake goes straight to ready', async () => {
  const { states, done } = start(async () => new Response());
  await done;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(states).toEqual(['checking', 'ready']);
});

test('says it is waking while the first answer is slow', async () => {
  const { states, done } = start(
    () => new Promise((resolve) => setTimeout(() => resolve(new Response()), 50_000)),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  expect(states).toEqual(['checking', 'waking']);
  await vi.advanceTimersByTimeAsync(47_000);
  await done;
  expect(states.at(-1)).toBe('ready');
});

test('tries again after a failure', async () => {
  const ask = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(new Response());
  const { states, done } = start(ask);
  await vi.advanceTimersByTimeAsync(8_000);
  await done;
  expect(ask).toHaveBeenCalledTimes(3);
  expect(states.at(-1)).toBe('ready');
});

test('stops asking after two minutes', async () => {
  const ask = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
  const { states, done } = start(ask);
  await vi.advanceTimersByTimeAsync(130_000);
  await done;
  expect(states.at(-1)).toBe('unavailable');
  const calls = ask.mock.calls.length;
  await vi.advanceTimersByTimeAsync(600_000);
  expect(ask).toHaveBeenCalledTimes(calls);
});

test('stops quietly when the visitor leaves', async () => {
  const ask = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
  const { states, controller, done } = start(ask);
  await vi.advanceTimersByTimeAsync(1_000);
  controller.abort();
  await vi.advanceTimersByTimeAsync(200_000);
  await done;
  expect(ask).toHaveBeenCalledTimes(1);
  expect(states).not.toContain('unavailable');
});
