# Foundation (slice 1) implementation plan

**Goal:** a small TrustDesk site live on Cloudflare that reaches its own Go API on Render through one address, with the restricted database user proven by tests and checks on every push.

**Architecture:** React Router pages are built ahead of time and served as files. A thin Worker forwards `/api/*` to the API and renders anything not pre-built. The API migrates as the database owner, then restarts itself as the restricted user without the owner's address.

**Stack:** Go 1.27, pgx 5, Postgres 17, React Router 8, Vite 8, `cf` 1.4, Playwright, GitHub Actions.

**Spec:** [`docs/design.md`](../../design.md), sections 7, 9, 10 and 11.

## Global constraints

- API addresses start with `/api/v1`; errors are Problem Details with a `reference`, and never show internals
- The running API cannot own tables, create tables, or bypass row rules
- Business tables live in the `app` schema, never `public`; Supabase's public roles get no access
- Public pages never call the API, so visitors don't wake the server or use the shared 750 hours
- The forwarding address is set only after the real Render address is checked
- No secrets in the repository. Free plans only

## Review focus

1. The API is asleep: the page says it is waking, keeps trying for about two minutes, then stops
2. The forwarding address is not set, or something other than our API answers: a clear 503, never a stranger's page
3. The database is unreachable: `/healthz` still answers, and `/api/v1/status` gives 503 without the address
4. Two copies start together: migrations run once
5. An unknown `/api` address returns JSON, and an unknown page returns a 404 page

## Tasks

### 1. API
- Files: `api/main.go`, `api/server.go`, `api/server_test.go`
- `newServer(ping func(context.Context) error) http.Handler`
- [x] Tests: health works without a database; status 200 and 503; unknown address is Problem Details 404; wrong method 405; security headers; panic gives a 500 without details

### 2. Database and restricted user
- Files: `api/database.go`, `api/database_test.go`, `api/migrations/001_foundation.sql`
- `migrate(ctx, ownerURL, appPassword string) (appURL string, err error)`, `checkRole(ctx, pool) error`
- [x] Tests on real Postgres, with an owner that is not a superuser, as on Supabase: app user cannot create tables, change migrations or bypass row rules; two migrators at once; new password applied; startup refuses a privileged user; pooler user names keep their ending; unverified remote connections are refused

### 3. Worker
- Files: `web/workers/app.ts`, `web/workers/api.ts`, `web/workers/api.test.ts`
- `forward(request: Request, origin: string | undefined, fetcher = fetch): Promise<Response>`
- [x] Tests: path and query kept; cookies and caller-set forwarding headers dropped; missing address, network failure and non-API answers give 503

### 4. Site
- Files: `web/app/`
- [x] Home, server status and "page not found", in the approved look
- [x] Strict content policy with no unsafe inline scripts

### 5. Browser journey
- Files: `web/e2e/foundation.spec.ts`
- [x] Desktop and phone: home makes no API call; status becomes ready through the Worker; unknown page is 404; no accessibility violations; no sideways scroll

### 6. Checks and hosting
- Files: `.github/`, `api/Dockerfile`, `api/compose.yaml`, `render.yaml`, project documents
- [x] All checks pass on GitHub
- [x] Supabase project created, after asking the owner again
- [ ] API live on Render, real address checked and set
- [ ] Site live on Cloudflare and passing the same browser journey

## Not in this slice

Accounts, company data, the sealed log, email, Sentry and the daily run.
