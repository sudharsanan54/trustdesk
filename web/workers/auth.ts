import { safePath } from '../app/paths.ts';
import type { AuthEnv } from './env.ts';
import { problem } from './problem.ts';
import {
  askAuth,
  cookie,
  endSession,
  openSession,
  readCookie,
  readNewTokens,
  saveSession,
  type Session,
  SessionEnded,
} from './session.ts';

const SIGN_IN = '__Host-sign-in';
const TWO_STEP_SECONDS = 12 * 60 * 60 - 60;
const NO_ANSWER = 'The sign-in service is not answering. Try again in a minute.';

/** Everything under /auth. It talks to Supabase directly, so it works while the API sleeps. */
export async function auth(request: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(request.url);
  switch (`${request.method} ${url.pathname}`) {
    case 'GET /auth/google':
      return startGoogle(url, env);
    case 'GET /auth/callback':
      return finishGoogle(request, url, env);
    case 'GET /auth/session':
      return describe(request, env);
    case 'POST /auth/two-step/set-up':
      return withSession(request, env, setUpTwoStep);
    case 'POST /auth/two-step/check':
      return withSession(request, env, checkCode);
    case 'POST /auth/sign-out':
      return signOut(request, env);
  }
  return problem(404, 'There is nothing at this address.');
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

async function startGoogle(url: URL, env: AuthEnv): Promise<Response> {
  // Only the browser that keeps this secret can finish the sign-in.
  const secret = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  const next = safePath(url.searchParams.get('next'));
  const target = new URL(`${env.AUTH_URL}/authorize`);
  target.search = new URLSearchParams({
    provider: 'google',
    redirect_to: `${url.origin}/auth/callback`,
    code_challenge: base64url(new Uint8Array(hash)),
    code_challenge_method: 's256',
    prompt: 'select_account',
  }).toString();
  return redirect(target.href, [cookie(SIGN_IN, `${secret}~${encodeURIComponent(next)}`, 600)]);
}

async function finishGoogle(request: Request, url: URL, env: AuthEnv): Promise<Response> {
  const clear = cookie(SIGN_IN, '', 0);
  const failed = (reason: string) => redirect(`/sign-in?problem=${reason}`, [clear]);
  const [secret, next] = readCookie(request, SIGN_IN)?.split('~') ?? [];
  const code = url.searchParams.get('code');
  if (url.searchParams.has('error')) return failed('cancelled');
  if (!code || !secret) return failed('expired');
  try {
    const response = await askAuth(env, '/token?grant_type=pkce', {
      body: { auth_code: code, code_verifier: secret },
    });
    if (response.status === 429 || response.status >= 500) return failed('unavailable');
    if (!response.ok) return failed('expired');
    const tokens = await readNewTokens(response);
    const path = safePath(decodeURIComponent(next ?? ''));
    return redirect(`/two-step?next=${encodeURIComponent(path)}`, [clear, saveSession(tokens)]);
  } catch {
    return failed('unavailable');
  }
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({
    location,
    'cache-control': 'no-store',
    // The address can hold a one-time code, so it must not be passed on.
    'referrer-policy': 'no-referrer',
  });
  for (const value of cookies) headers.append('set-cookie', value);
  return new Response(null, { status: 303, headers });
}

function answer(body: unknown, setCookie?: string): Response {
  const headers: Record<string, string> = {
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  if (setCookie) headers['set-cookie'] = setCookie;
  return Response.json(body, { headers });
}

function withCookie(response: Response, setCookie?: string): Response {
  if (setCookie && !response.headers.has('set-cookie'))
    response.headers.set('set-cookie', setCookie);
  return response;
}

type Open = Extract<Session, { state: 'open' }>;

interface Factor {
  id: string;
  factor_type: string;
  status: 'verified' | 'unverified';
}

async function listFactors(env: AuthEnv, access: string): Promise<Factor[]> {
  const response = await askAuth(env, '/user', { access });
  if (!response.ok) throw new Error('no answer');
  const person = (await response.json()) as { factors?: Factor[] };
  return (person.factors ?? []).filter((factor) => factor.factor_type === 'totp');
}

/** Tells the page which step comes next. */
async function describe(request: Request, env: AuthEnv): Promise<Response> {
  const session = await openSession(request, env);
  if (session.state === 'unknown') return problem(503, NO_ANSWER);
  if (session.state === 'none') return answer({ step: 'sign-in' }, session.setCookie);
  const { name, email, aal, twoStepAt } = session.claims;
  // The API stops accepting a code after 12 hours, so ask for the next one a little sooner.
  const recent = Date.now() / 1000 - twoStepAt < TWO_STEP_SECONDS;
  if (aal === 'aal2' && recent) return answer({ step: 'done', name, email }, session.setCookie);
  try {
    const factors = await listFactors(env, session.tokens.access);
    const step = factors.some((factor) => factor.status === 'verified') ? 'code' : 'set-up';
    return answer({ step, name, email }, session.setCookie);
  } catch (error) {
    if (error instanceof SessionEnded) return answer({ step: 'sign-in' }, endSession());
    return withCookie(problem(503, NO_ANSWER), session.setCookie);
  }
}

async function withSession(
  request: Request,
  env: AuthEnv,
  work: (request: Request, env: AuthEnv, session: Open) => Promise<Response>,
): Promise<Response> {
  const session = await openSession(request, env);
  if (session.state === 'unknown') return problem(503, NO_ANSWER);
  if (session.state === 'none')
    return withCookie(problem(401, 'Sign in to continue.'), session.setCookie);
  try {
    return withCookie(await work(request, env, session), session.setCookie);
  } catch (error) {
    if (error instanceof SessionEnded) {
      return withCookie(problem(401, 'Your sign-in has ended. Sign in again.'), endSession());
    }
    return withCookie(problem(503, NO_ANSWER), session.setCookie);
  }
}

async function setUpTwoStep(
  _: Request,
  env: AuthEnv,
  { tokens: { access } }: Open,
): Promise<Response> {
  const factors = await listFactors(env, access);
  if (factors.some((factor) => factor.status === 'verified')) {
    return problem(422, 'Two-step verification is already set up.');
  }
  // Left over from a set-up that was not finished.
  for (const { id } of factors) await askAuth(env, `/factors/${id}`, { method: 'DELETE', access });
  const response = await askAuth(env, '/factors', {
    access,
    body: { factor_type: 'totp', friendly_name: 'Authenticator app', issuer: 'TrustDesk' },
  });
  if (!response.ok) throw new Error('no answer');
  const { totp } = (await response.json()) as { totp: { qr_code: string; secret: string } };
  return answer({ picture: totp.qr_code, key: totp.secret });
}

async function checkCode(
  request: Request,
  env: AuthEnv,
  { tokens: { access } }: Open,
): Promise<Response> {
  const input = (await request.json().catch(() => ({}))) as { code?: unknown };
  const code = typeof input?.code === 'string' ? input.code.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(code))
    return problem(422, 'Enter the 6 numbers from your authenticator app.');

  const factors = await listFactors(env, access);
  const factor = factors.find(({ status }) => status === 'verified') ?? factors[0];
  if (!factor) return problem(422, 'Set up your authenticator app first.');
  const challenge = await askAuth(env, `/factors/${factor.id}/challenge`, {
    method: 'POST',
    access,
  });
  if (challenge.status === 429)
    return problem(429, 'Too many tries. Wait a minute, then try again.');
  if (!challenge.ok) throw new Error('no answer');
  const { id } = (await challenge.json()) as { id: string };
  const response = await askAuth(env, `/factors/${factor.id}/verify`, {
    access,
    body: { challenge_id: id, code },
  });
  if (response.status === 429)
    return problem(429, 'Too many tries. Wait a minute, then try again.');
  if (response.status >= 500) throw new Error('no answer');
  if (!response.ok)
    return problem(422, 'That code didn’t work. Wait for the next one and try again.');
  return answer({ step: 'done' }, saveSession(await readNewTokens(response)));
}

async function signOut(request: Request, env: AuthEnv): Promise<Response> {
  const session = await openSession(request, env);
  if (session.state === 'open') {
    // This device is signed out even if Supabase can't be told.
    await askAuth(env, '/logout?scope=local', {
      method: 'POST',
      access: session.tokens.access,
    }).catch(() => console.error(JSON.stringify({ message: 'sign-out not passed on' })));
  }
  return answer({ step: 'sign-in' }, endSession());
}
