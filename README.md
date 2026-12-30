# TrustDesk

TrustDesk keeps a company's consent records, supplier security checks, data breaches and AI tool register in one place.

**Live:** https://trustdesk.sudharsanan.workers.dev

**Status:** being built. The foundation is in place: the site, the API and its restricted database user. There are no accounts or records. See the [design](docs/design.md) and its [clickable preview](preview/trustdesk-preview.html) (download it and open it in a browser). Companies and people in it are invented.

TrustDesk is a record-keeping tool. It is not a registered Consent Manager and does not give legal advice. Its legal facts have not yet been checked against the official Gazette.

## Run it on your computer

You need [Docker](https://www.docker.com) and [Node.js](https://nodejs.org) 22.22 or later.

Start the database and API:

```sh
docker compose -f api/compose.yaml up --build
```

In a second terminal, start the site:

```sh
cd web
npm ci
API_ORIGIN=http://localhost:8080 npm run dev
```

Open the address it prints. No keys or accounts are needed.

## How it fits together

```text
Browser -> Cloudflare: ready-made pages, and a Worker that forwards /api -> Go API on Render -> Supabase Postgres
```

| Folder | What it holds |
| --- | --- |
| `api/` | Go API, database migrations and tests |
| `web/` | React Router site, Cloudflare Worker, unit and browser tests |
| `docs/` | Design, decisions, runbook and plans |
| `preview/` | The approved design preview |
| `render.yaml` | API hosting on Render |

## Checks

GitHub runs these on every pull request: code style, tests against a real Postgres, browser and accessibility tests on desktop and phone sizes, and scans for secrets, unsafe code and vulnerable packages. The commands are in [CLAUDE.md](CLAUDE.md).

## Known limits

- The free server sleeps after 15 quiet minutes and takes about a minute to wake. Public pages are not affected
- The hosted version is for invented data only
