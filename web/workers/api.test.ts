import { expect, test, vi } from 'vitest';
import { forward } from './api.ts';

const origin = 'https://api.example.com';
const answer = (init?: ResponseInit) =>
  new Response('{"ok":true}', { headers: { 'x-trustdesk-api': '1' }, ...init });

test('keeps the path, query, method and body', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    answer({ status: 201, headers: { 'x-trustdesk-api': '1' } }),
  );
  const request = new Request('https://site.example/api/v1/things?page=2', {
    method: 'POST',
    body: '{"a":1}',
  });
  const response = await forward(request, origin, undefined, fetcher);

  const [url, init] = fetcher.mock.calls[0];
  expect(String(url)).toBe('https://api.example.com/api/v1/things?page=2');
  expect(init?.method).toBe('POST');
  expect(await new Response(init?.body).text()).toBe('{"a":1}');
  expect(response.status).toBe(201);
});

test('a path can never change the server', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => answer());
  await forward(
    new Request('https://site.example//evil.example/api/v1'),
    origin,
    undefined,
    fetcher,
  );
  expect(new URL(String(fetcher.mock.calls[0][0])).host).toBe('api.example.com');
});

test('sends the session as a token, never one the caller chose', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => answer());
  const headers = { authorization: 'Bearer chosen' };
  await forward(
    new Request('https://site.example/api/v1/me', { headers }),
    origin,
    'real',
    fetcher,
  );
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer real');
  await forward(
    new Request('https://site.example/api/v1/me', { headers }),
    origin,
    undefined,
    fetcher,
  );
  expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('authorization')).toBeNull();
});

test('drops cookies and faked addresses', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => answer());
  const headers = { cookie: 'session=1', 'x-forwarded-for': '1.2.3.4', accept: 'application/json' };
  await forward(
    new Request('https://site.example/api/v1/status', { headers }),
    origin,
    undefined,
    fetcher,
  );
  const sent = new Headers(fetcher.mock.calls[0][1]?.headers);
  expect([...sent.keys()]).toEqual(['accept']);
});

test.each([
  ['no address is set', '', async () => answer()],
  ['the network fails', origin, async () => Promise.reject(new Error('api.example.com refused'))],
  ['a stranger answers', origin, async () => new Response('<h1>Another site</h1>')],
  ['a redirect comes back', origin, async () => Response.redirect('https://evil.example')],
])('gives a clear 503 when %s', async (_, address, fetcher) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await forward(
    new Request('https://site.example/api/v1/status'),
    address,
    undefined,
    fetcher,
  );
  expect(response.status).toBe(503);
  expect(response.headers.get('content-type')).toBe('application/problem+json');
  const text = await response.text();
  expect(JSON.parse(text)).toMatchObject({ status: 503, reference: expect.any(String) });
  expect(text).not.toMatch(/example\.com|Another site/);
});
