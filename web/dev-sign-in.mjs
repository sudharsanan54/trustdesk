// A stand-in for Google and Supabase sign-in, for local use and browser tests only.
// Anyone who can reach it can sign in as anyone. The code is always 123456.
import { createHash, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 9998);
const issuer = process.env.ISSUER ?? `http://localhost:${port}`;
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const publicKey = {
  ...createPublicKey(privateKey).export({ format: 'jwk' }),
  kid: 'dev',
  alg: 'ES256',
};

const people = new Map(); // email -> { id, factors }
const codes = new Map(); // one-time code -> { email, challenge }
const sessions = new Map(); // refresh token -> { email, twoStepAt }

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function open(email, twoStepAt) {
  const now = Math.floor(Date.now() / 1000);
  const refresh = randomUUID();
  sessions.set(refresh, { email, twoStepAt });
  const amr = [{ method: 'oauth', timestamp: now }];
  if (twoStepAt) amr.push({ method: 'totp', timestamp: twoStepAt });
  const body = `${encode({ alg: 'ES256', kid: 'dev', typ: 'JWT' })}.${encode({
    iss: issuer,
    aud: 'authenticated',
    sub: people.get(email).id,
    iat: now,
    exp: now + 3600,
    email,
    aal: twoStepAt ? 'aal2' : 'aal1',
    amr,
    user_metadata: {
      full_name: email.split('@')[0].replace(/^./, (letter) => letter.toUpperCase()),
    },
  })}`;
  const signature = sign('sha256', Buffer.from(body), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return { access_token: `${body}.${signature.toString('base64url')}`, refresh_token: refresh };
}

createServer(async (request, response) => {
  const url = new URL(request.url, issuer);
  const send = (status, body, headers = {}) => {
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
  };
  let text = '';
  for await (const part of request) text += part;
  const input = text ? JSON.parse(text) : {};
  const route = `${request.method} ${url.pathname}`;

  if (route === 'GET /.well-known/jwks.json') return send(200, { keys: [publicKey] });
  if (route === 'GET /authorize') {
    // Tests choose who signs in with this cookie. By default it is Meher.
    const email =
      /dev-person=([^;]+)/.exec(request.headers.cookie ?? '')?.[1] ?? 'meher@example.com';
    if (!people.has(email)) people.set(email, { id: randomUUID(), factors: [] });
    const code = randomUUID();
    codes.set(code, { email, challenge: url.searchParams.get('code_challenge') });
    return send(302, {}, { location: `${url.searchParams.get('redirect_to')}?code=${code}` });
  }
  if (route === 'POST /token' && url.searchParams.get('grant_type') === 'pkce') {
    const found = codes.get(input.auth_code);
    codes.delete(input.auth_code);
    const hash = createHash('sha256').update(input.code_verifier).digest('base64url');
    return found?.challenge === hash ? send(200, open(found.email)) : send(404, {});
  }
  if (route === 'POST /token') {
    const found = sessions.get(input.refresh_token);
    return found ? send(200, open(found.email, found.twoStepAt)) : send(400, {});
  }

  const part = request.headers.authorization?.split('.')[1];
  const claims = part ? JSON.parse(Buffer.from(part, 'base64url')) : undefined;
  const person = claims && people.get(claims.email);
  if (!person) return send(403, {});
  if (route === 'GET /user') return send(200, { factors: person.factors });
  if (route === 'POST /factors') {
    const factor = { id: randomUUID(), factor_type: 'totp', status: 'unverified' };
    person.factors.push(factor);
    const picture =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h3v3H1zM5 1h3v3H5zM1 5h3v3H1z"/></svg>';
    return send(200, {
      id: factor.id,
      totp: { qr_code: picture, secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' },
    });
  }
  const [, id, action] = /^\/factors\/([^/]+)(?:\/(\w+))?$/.exec(url.pathname) ?? [];
  const factor = person.factors.find((item) => item.id === id);
  if (factor && request.method === 'DELETE') {
    person.factors = person.factors.filter((item) => item !== factor);
    return send(200, {});
  }
  if (factor && action === 'challenge') return send(200, { id: randomUUID() });
  if (factor && action === 'verify') {
    if (input.code !== '123456') return send(422, {});
    factor.status = 'verified';
    return send(200, open(claims.email, Math.floor(Date.now() / 1000)));
  }
  if (route === 'POST /logout') return send(204, {});
  send(404, {});
}).listen(port, () => console.log(`Stand-in sign-in on ${issuer}`));
