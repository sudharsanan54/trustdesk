import type { AuthEnv } from './env.ts';

const NAME = '__Host-session';
const LASTS_SECONDS = 12 * 60 * 60; // The API refuses an older two-step check anyway.
const REFRESH_BEFORE_SECONDS = 60;

export interface Tokens {
  access: string;
  refresh: string;
}

export interface Claims {
  sub: string;
  email: string;
  exp: number;
  aal: string;
  name: string;
  /** When the authenticator code was entered, in seconds. 0 if it wasn't. */
  twoStepAt: number;
}

/** Scripts can't read this cookie. Lax, because Google sends the person back from another site. */
export function cookie(name: string, value: string, seconds: number): string {
  return `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
}

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=') || undefined;
  }
}

export const saveSession = ({ access, refresh }: Tokens) =>
  cookie(NAME, `${refresh}~${access}`, LASTS_SECONDS);

export const endSession = () => cookie(NAME, '', 0);

function readTokens(request: Request): Tokens | undefined {
  const [refresh, access] = readCookie(request, NAME)?.split('~') ?? [];
  return refresh && access ? { refresh, access } : undefined;
}

/** Reads a token without checking its signature. Only for showing pages: the API does the real check. */
export function readClaims(access: string): Claims | undefined {
  try {
    const part = access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part), (letter) => letter.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    const methods: { method: string; timestamp: number }[] = claims.amr ?? [];
    return {
      ...claims,
      name: claims.user_metadata?.full_name || claims.email,
      twoStepAt: methods.find(({ method }) => method === 'totp')?.timestamp ?? 0,
    };
  } catch {
    return undefined;
  }
}

/** Supabase no longer accepts this session: it was ended elsewhere, or the person was removed. */
export class SessionEnded extends Error {}

export async function askAuth(
  env: AuthEnv,
  path: string,
  init: { method?: string; body?: unknown; access?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    apikey: env.AUTH_KEY,
    'content-type': 'application/json',
  };
  if (init.access) headers.authorization = `Bearer ${init.access}`;
  const response = await fetch(env.AUTH_URL + path, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  if (init.access && [401, 403].includes(response.status)) throw new SessionEnded();
  return response;
}

export async function readNewTokens(response: Response): Promise<Tokens> {
  const body = (await response.json()) as { access_token: string; refresh_token: string };
  return { access: body.access_token, refresh: body.refresh_token };
}

export type Session =
  | { state: 'none'; setCookie?: string }
  | { state: 'open'; tokens: Tokens; claims: Claims; setCookie?: string }
  | { state: 'unknown' };

/** Finds the session, renewing it when it is about to end. "unknown" means Supabase could not be asked. */
export async function openSession(request: Request, env: AuthEnv): Promise<Session> {
  const tokens = readTokens(request);
  if (!tokens) return { state: 'none' };
  const claims = readClaims(tokens.access);
  if (!claims) return { state: 'none', setCookie: endSession() };
  if (claims.exp - Date.now() / 1000 > REFRESH_BEFORE_SECONDS) {
    return { state: 'open', tokens, claims };
  }

  try {
    // Two tabs may do this at once. Supabase gives both the same new session.
    const response = await askAuth(env, '/token?grant_type=refresh_token', {
      body: { refresh_token: tokens.refresh },
    });
    if (response.status === 429 || response.status >= 500) return { state: 'unknown' };
    if (!response.ok) return { state: 'none', setCookie: endSession() };
    const renewed = await readNewTokens(response);
    const next = readClaims(renewed.access);
    if (!next) return { state: 'unknown' };
    return { state: 'open', tokens: renewed, claims: next, setCookie: saveSession(renewed) };
  } catch {
    return { state: 'unknown' };
  }
}
