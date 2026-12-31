import { afterEach, expect, test, vi } from 'vitest';
import { safePath } from '../app/paths.ts';
import { api } from './api.ts';
import { auth } from './auth.ts';
import type { Env } from './env.ts';
import { refuse } from './guard.ts';
import { cookie, openSession, saveSession } from './session.ts';

const env = { AUTH_URL: 'https://auth.example/auth/v1', AUTH_KEY: 'public' };
const site = 'https://site.example';

afterEach(() => vi.restoreAllMocks());

function token(claims: object) {
  const encode = (value: object) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))));
  const seconds = Math.floor(Date.now() / 1000);
  return `${encode({})}.${encode({ email: 'a@example.com', exp: seconds + 3600, aal: 'aal1', ...claims })}.x`;
}

const asCookie = (value: string) => value.split(';')[0];
const sessionCookie = (claims = {}) =>
  asCookie(saveSession({ access: token(claims), refresh: 'refresh-1' }));

/** Answers in order, and records what was asked. */
function supabase(...answers: (Response | Error)[]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const next = answers.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  });
}

const get = (path: string, cookies = '') =>
  new Request(site + path, { headers: { cookie: cookies } });
const post = (path: string, cookies: string, body: object = {}) =>
  new Request(site + path, {
    method: 'POST',
    headers: { cookie: cookies, origin: site },
    body: JSON.stringify(body),
  });

test.each([
  ['/companies/1?a=2', '/companies/1?a=2'],
  [null, '/companies'],
  ['https://evil.example', '/companies'],
  ['//evil.example', '/companies'],
  ['/\\evil.example', '/companies'],
  ['/\t/evil.example', '/companies'],
  ['/.//evil.example', '/companies'],
  ['/x/..//evil.example', '/companies'],
  ['/auth/google', '/companies'],
  ['/x/../auth/google', '/companies'],
])('after sign-in, %s leads to %s', (asked, expected) => {
  expect(safePath(asked)).toBe(expected);
});

test('Google sign-in can only be finished in the browser that started it', async () => {
  const started = await auth(get('/auth/google?next=/companies/7'), env);
  const target = new URL(started.headers.get('location')!);
  expect(target.origin + target.pathname).toBe('https://auth.example/auth/v1/authorize');
  expect(target.searchParams.get('redirect_to')).toBe(`${site}/auth/callback`);
  expect(target.searchParams.get('code_challenge_method')).toBe('s256');
  const saved = started.headers.get('set-cookie')!;
  expect(saved).toMatch(
    /^__Host-sign-in=.*; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/,
  );
  const secret = asCookie(saved).split('=')[1].split('~')[0];
  expect(target.href).not.toContain(secret);

  const elsewhere = await auth(get('/auth/callback?code=abc'), env);
  expect(elsewhere.headers.get('location')).toBe('/sign-in?problem=expired');

  const asked = supabase(Response.json({ access_token: token({}), refresh_token: 'r' }));
  const finished = await auth(get('/auth/callback?code=abc', asCookie(saved)), env);
  expect(JSON.parse(asked.mock.calls[0][1]!.body as string)).toEqual({
    auth_code: 'abc',
    code_verifier: secret,
  });
  expect(finished.headers.get('location')).toBe('/two-step?next=%2Fcompanies%2F7');
  const cookies = finished.headers.getSetCookie();
  expect(cookies[0]).toContain('__Host-sign-in=; Path=/; Max-Age=0');
  expect(cookies[1]).toMatch(/^__Host-session=r~.*HttpOnly; Secure; SameSite=Lax$/);
});

test.each([
  ['/auth/callback?error=access_denied', [], 'cancelled'],
  ['/auth/callback?code=used', [Response.json({}, { status: 404 })], 'expired'],
  ['/auth/callback?code=a', [new Response('', { status: 502 })], 'unavailable'],
  ['/auth/callback?code=a', [new Error('offline')], 'unavailable'],
])('a sign-in that fails at %s says why', async (path, answers, reason) => {
  supabase(...answers);
  const response = await auth(get(path, '__Host-sign-in=secret~%2Fcompanies'), env);
  expect(response.headers.get('location')).toBe(`/sign-in?problem=${reason}`);
  expect(response.headers.get('set-cookie')).not.toContain('__Host-session');
});

test('says which step comes next', async () => {
  const factor = (status: string) =>
    Response.json({ factors: [{ id: 'f', factor_type: 'totp', status }] });
  const step = async (cookies: string, ...answers: Response[]) => {
    supabase(...answers);
    return ((await (await auth(get('/auth/session', cookies), env)).json()) as { step: string })
      .step;
  };
  expect(await step('')).toBe('sign-in');
  expect(await step('__Host-session=broken')).toBe('sign-in');
  expect(await step(sessionCookie(), Response.json({}))).toBe('set-up');
  expect(await step(sessionCookie(), factor('unverified'))).toBe('set-up');
  expect(await step(sessionCookie(), factor('verified'))).toBe('code');
  const twoSteps = (hoursAgo: number) =>
    sessionCookie({
      aal: 'aal2',
      amr: [{ method: 'totp', timestamp: Date.now() / 1000 - hoursAgo * 3600 }],
    });
  expect(await step(twoSteps(1))).toBe('done');
  // The API refuses it by now, so the person needs a new code, not an endless loop.
  expect(await step(twoSteps(12), factor('verified'))).toBe('code');
});

test('an ending session is renewed once and saved', async () => {
  const old = sessionCookie({ exp: Date.now() / 1000 + 5 });
  const asked = supabase(
    Response.json({ access_token: token({ aal: 'aal2' }), refresh_token: 'refresh-2' }),
  );
  const session = await openSession(get('/', old), env);
  expect(asked).toHaveBeenCalledTimes(1);
  expect(session).toMatchObject({ state: 'open', claims: { aal: 'aal2' } });
  expect('setCookie' in session && session.setCookie).toContain('__Host-session=refresh-2~');
});

test('a session renewed during an API request is used and saved', async () => {
  const renewed = token({ aal: 'aal2' });
  const asked = supabase(
    Response.json({ access_token: renewed, refresh_token: 'refresh-2' }),
    Response.json({ companies: [] }, { headers: { 'x-trustdesk-api': '1' } }),
  );
  const request = get('/api/v1/me', sessionCookie({ exp: 1 }));
  const response = await api(request, { ...env, API_ORIGIN: 'https://api.example' }, '/api/v1/me');
  expect(new Headers(asked.mock.calls[1][1]!.headers).get('authorization')).toBe(
    `Bearer ${renewed}`,
  );
  expect(response.headers.get('set-cookie')).toContain(`__Host-session=refresh-2~${renewed}`);
  expect(await response.json()).toEqual({ companies: [] });
});

test.each([401, 403])(
  'a session Supabase ended (%s) leads to sign-in, not an outage',
  async (status) => {
    supabase(Response.json({}, { status }), Response.json({}, { status }));
    const page = await auth(get('/auth/session', sessionCookie()), env);
    expect(await page.json()).toEqual({ step: 'sign-in' });
    expect(page.headers.get('set-cookie')).toBe(cookie('__Host-session', '', 0));
    const change = await auth(
      post('/auth/two-step/check', sessionCookie(), { code: '123456' }),
      env,
    );
    expect(change.status).toBe(401);
    expect(change.headers.get('set-cookie')).toBe(cookie('__Host-session', '', 0));
  },
);

test.each([
  ['refused', Response.json({}, { status: 400 }), 'none'],
  ['busy', new Response('', { status: 429 }), 'unknown'],
  ['broken', new Response('', { status: 500 }), 'unknown'],
  ['offline', new Error('offline'), 'unknown'],
])('when renewing is %s, the session is %s', async (_, answer, state) => {
  supabase(answer as Response);
  const session = await openSession(get('/', sessionCookie({ exp: 1 })), env);
  expect(session.state).toBe(state);
  // A short outage must not sign people out.
  expect('setCookie' in session).toBe(state === 'none');
});

test('a wrong code keeps the first step only', async () => {
  const factors = Response.json({
    factors: [{ id: 'f', factor_type: 'totp', status: 'verified' }],
  });
  supabase(factors, Response.json({ id: 'c' }), Response.json({}, { status: 422 }));
  const response = await auth(
    post('/auth/two-step/check', sessionCookie(), { code: '123 456' }),
    env,
  );
  expect(response.status).toBe(422);
  expect(response.headers.get('set-cookie')).toBeNull();
});

test.each(['12345', 'abcdef', '1234567', 123456])('the code %s is not sent on', async (code) => {
  const asked = supabase();
  const response = await auth(post('/auth/two-step/check', sessionCookie(), { code }), env);
  expect(response.status).toBe(422);
  expect(asked).not.toHaveBeenCalled();
});

test('two-step can’t be set up again over a finished one', async () => {
  const asked = supabase(
    Response.json({ factors: [{ id: 'f', factor_type: 'totp', status: 'verified' }] }),
  );
  const response = await auth(post('/auth/two-step/set-up', sessionCookie()), env);
  expect(response.status).toBe(422);
  expect(asked).toHaveBeenCalledTimes(1);
});

test('signing out clears this browser even when Supabase is away', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  supabase(new Error('offline'));
  const response = await auth(post('/auth/sign-out', sessionCookie()), env);
  expect(response.headers.get('set-cookie')).toBe(cookie('__Host-session', '', 0));
});

test('refuses changes from other sites, and too many requests', async () => {
  const limit = (success: boolean) => ({ limit: vi.fn(async () => ({ success })) });
  const open = { ...env, API_LIMIT: limit(true), AUTH_LIMIT: limit(true) } as unknown as Env;
  const from = (origin?: string) =>
    new Request(`${site}/api/v1/companies`, { method: 'POST', headers: origin ? { origin } : {} });
  expect(await refuse(from(site), open)).toBeUndefined();
  expect((await refuse(from('https://evil.example'), open))?.status).toBe(403);
  expect((await refuse(from('null'), open))?.status).toBe(403);
  expect((await refuse(from(), open))?.status).toBe(403);
  expect(await refuse(get('/api/v1/me'), open)).toBeUndefined();
  const busy = { ...open, AUTH_LIMIT: limit(false) } as unknown as Env;
  expect((await refuse(get('/auth/session'), busy))?.status).toBe(429);
  const page = await refuse(get('/auth/google'), busy);
  expect(page?.headers.get('location')).toBe('/sign-in?problem=busy');
  expect(await refuse(get('/api/v1/me'), busy)).toBeUndefined();
});
