# TrustDesk

Consent records, supplier security checks, data breaches and an AI tool register for small Indian companies. Read `docs/design.md` before changing behaviour: its rules, roles and security table are the source of truth.

## Commands

- API and database: `docker compose -f api/compose.yaml up --build`
- API tests, in `api/`: `TEST_DATABASE_URL=postgres://postgres:local-only-owner@localhost:54329/postgres go test -race ./...`. Without that setting the database tests are skipped, except on GitHub, where they fail
- One test: add `-run TestRestrictedUser`
- Site, in `web/`: `npm run dev`, `npm test`, `npm run format:fix`
- Browser tests, in `web/`: `API_ORIGIN=http://localhost:8080 AUTH_URL=http://localhost:9998 npm run build`, then `npm run e2e -- --trace off` with the compose services running
- Against a live site: `SITE_URL=https://... npm run e2e`

## Rules

- The API runs as `trustdesk_app`, which owns nothing and cannot bypass row rules. Never give it more rights to get past an error
- Tables go in the `app` schema, never `public`. Every business table needs `company_id`, row level security and an explicit grant for `trustdesk_app`. Add-only tables get no update or delete grant
- Migrations are numbered SQL files in `api/migrations`. Never edit one that has been released, and keep each working with the previous version of the code
- Every `/api` address except status goes through `requireUser`, and every query through `asUser`, which tells Postgres who is asking for that transaction only. Another company's record answers 404
- Tests in `companies_test.go` prove companies stay apart. Add every new address and table to them
- `web/workers/auth.ts` runs the sign-in. Page scripts never see a token. `readClaims` does not check signatures, so use it only to choose what to show
- A person's name comes from Google and can be changed there. Never decide access by it
- Every change sent to the API carries an `Idempotency-Key`
- `web/dev-sign-in.mjs` lets anyone in as anyone. It is only for local use and tests
- Errors are Problem Details with a `reference`. Never return or log an error's own text if it could hold personal data or an address
- `/healthz` must not touch the database
- Public pages must not call the API: visitors would wake the server and use up hours shared with other projects. Never ping a service to keep it awake
- The Worker passes on only the headers listed in `web/workers/api.ts`, and only answers marked `X-TrustDesk-API`
- Response headers are in both `web/public/_headers` and `web/workers/app.ts`. The script policy is added inside each page by `web/app/policy.ts`. Don't add `unsafe-inline`
- Deadlines: unsent "Now" and overdue notices always come before a longer clock
- Colours name the kind of job. Always add words
- Interface text: plain English, sentence case, says what to do next. Invented data only
- Never call TrustDesk a Consent Manager or say a company is certified. A legal fact needs a source and a "checked on" date
- Free plans only. Ask the owner before creating a hosted service or anything that costs money

## Traps

- `cf` has replaced Wrangler. Settings are in `web/cloudflare.config.ts`; don't add a `wrangler.jsonc`
- React Router's `ssr` must stay `true` for the Cloudflare plugin. New public pages go in `prerender` in `web/react-router.config.ts`
- `npm run typecheck` needs a build first, which writes the Worker's types
- Supabase's pooler remembers sign-in details for a moment. Reset the API user's password only when it has changed, or the next sign-in fails
- Supabase's pooler needs user names like `trustdesk_app.project`. `appURL` keeps the ending
- `overrides` in `web/package.json` forces a fixed `ws`, because Cloudflare's tools pin a vulnerable one. Remove it once `npm audit` passes without it
