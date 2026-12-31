# Runbook

| What | Address |
| --- | --- |
| Site | https://trustdesk.sudharsanan.workers.dev |
| API | https://trustdesk-api-uq2f.onrender.com |
| Database | Supabase project `trustdesk`, Singapore, Postgres 17 |

## First deployment

1. **Database.** The Supabase project was created on 29 December 2026. In its settings, switch the automatic data API off: TrustDesk doesn't use it.
2. In the database settings, reset the database password to a long one with only letters and numbers, and download the SSL certificate. Then open **Connect** and copy the **session pooler** address (port 5432). Put the password in it and add `?sslmode=require` to the end.
3. **API.** In Render, give access to this repository only. Choose **New**, then **Blueprint**, and pick it. Paste the address as `DATABASE_OWNER_URL` and the certificate's text as `DATABASE_CA_CERT`.
4. Copy the API's real address from its Render page and open `/api/v1/status` there. It must say `ready`. Then put the address in `web/cloudflare.config.ts`.
5. **Site.** In Cloudflare, create an empty Worker named `trustdesk`, because only an account-wide admin token can create one. Then create an account API token with the Workers **Editor** role for that Worker only, so it can't change other projects. The account's `workers.dev` name is shared with other projects, so never change it.
6. In GitHub, open **Settings**, **Secrets and variables**, **Actions**. Add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
7. Merge to `main`, or re-run the failed `deploy-site` job. It deploys the site.
8. Run the browser journey: in `web/`, `SITE_URL=https://the-address npm run e2e`. Then fill in the table above.

## Deploy

Merge to `main`. Once the checks pass, Render updates the API and GitHub updates the site. Migrations run before the API starts; if one fails, the old version keeps running.

## Roll back

- **API:** in Render, open the service, choose an earlier deploy and select **Rollback**. This does not undo migrations.
- **Site:** in Cloudflare, open the Worker, then **Deployments**, and roll back to an earlier version.

## Google sign-in

- **Google Cloud:** an OAuth client of type Web application. Its redirect address is `https://ksrklmsrkbuitvharsfz.supabase.co/auth/v1/callback`
- **Supabase, Authentication:** Google on, with the client's ID and secret. Email off. Authenticator apps on. Site address `https://trustdesk.sudharsanan.workers.dev`, redirect address the same plus `/auth/callback`
- **Someone lost their phone:** check who they are first, in person or by a call. Then open them under Authentication, Users, and remove the factor. They set it up again at the next sign-in

## Change a password

- **Database owner:** reset it in Supabase, then update `DATABASE_OWNER_URL` in Render.
- **API's user:** change `DATABASE_APP_PASSWORD` in Render. The next start applies it.
- **Cloudflare token:** make a new one, update the GitHub secret, then delete the old one.

## Something is wrong

| Sign | Look at |
| --- | --- |
| Status stays on "waking up" | Render logs, and whether `API_ORIGIN` in `web/cloudflare.config.ts` is still the right address |
| Status is 503 with "database" in the text | Whether Supabase has paused the project. Restore it there |
| Deploy says "No access to the specified resource" | The Cloudflare token's role and Worker, and the account ID |
| API stops at start | The `reason` in Render's log |
