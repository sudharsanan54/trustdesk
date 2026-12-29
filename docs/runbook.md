# Runbook

| What | Address |
| --- | --- |
| Site | Not live yet |
| API | Not live yet |
| Database | Not created yet |

## First deployment

1. **Database.** Create the Supabase project `trustdesk` in Singapore with the automatic data API off. It takes the last free place, so ask the owner first.
2. In Supabase, open **Connect** and copy the **session pooler** address (port 5432). Add `?sslmode=require` to the end. In the database settings, download the SSL certificate.
3. **API.** In Render, give access to this repository only. Choose **New**, then **Blueprint**, and pick it. Paste the address as `DATABASE_OWNER_URL` and the certificate's text as `DATABASE_CA_CERT`.
4. Copy the API's real address from its Render page and open `/api/v1/status` there. It must say `ready`.
5. **Site.** In Cloudflare, choose the account's `workers.dev` name and create an API token that can only edit Workers.
6. In GitHub, open **Settings**, **Secrets and variables**, **Actions**. Add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and the variable `API_ORIGIN` with the address from step 4.
7. Run the **Checks** workflow on `main` again. It deploys the site.
8. Run the browser journey: in `web/`, `SITE_URL=https://the-address npm run e2e`. Then fill in the table above.

## Deploy

Merge to `main`. Once the checks pass, Render updates the API and GitHub updates the site. Migrations run before the API starts; if one fails, the old version keeps running.

## Roll back

- **API:** in Render, open the service, choose an earlier deploy and select **Rollback**. This does not undo migrations.
- **Site:** in Cloudflare, open the Worker, then **Deployments**, and roll back to an earlier version.

## Change a password

- **Database owner:** reset it in Supabase, then update `DATABASE_OWNER_URL` in Render.
- **API's user:** change `DATABASE_APP_PASSWORD` in Render. The next start applies it.
- **Cloudflare token:** make a new one, update the GitHub secret, then delete the old one.

## Something is wrong

| Sign | Look at |
| --- | --- |
| "The server is not connected yet" | The GitHub variable `API_ORIGIN`, then deploy the site again |
| Status stays on "waking up" | Render logs, and whether `API_ORIGIN` is still the right address |
| Status is 503 with "database" in the text | Whether Supabase has paused the project. Restore it there |
| API stops at start | The `reason` in Render's log |
