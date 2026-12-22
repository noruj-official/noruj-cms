# Deploying Flow to flow.noruj.com

Nothing in this repo has been deployed. Every step below is run by you, in this order. Commands are PowerShell, run
from the `flow/` folder.

**What I verified here and what I could not** is listed at the end — read it before relying on this.

## 0. Before you start

- A Cloudflare account that has the `noruj.com` zone active (Workers custom domains only work for zones in your own
  account, and they refuse a hostname that already has a CNAME record — delete any existing `flow` record first).
- R2 enabled on the account (the dashboard may ask you to enable it, possibly with a payment method).
- Node 24 and `npm ci` already run in this folder. Run the checks once more on your machine:

```powershell
npm run check
npm run test:unit -- --run
npm run test:e2e:build
```

## 1. Sign in to Cloudflare

```powershell
npx cf auth login
npx cf auth whoami
```

## 2. Create the Google OAuth client

In the Google Cloud Console (a project of your own):

1. **APIs & Services → OAuth consent screen**: user type *External*, app name of your choice, your email as support
   contact. Scopes needed: `openid`, `email`, `profile` (all non-sensitive). Leaving the app in *Testing* is fine for
   one user — add your own Google address under *Test users*.
2. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origin: `https://flow.noruj.com`
   - Authorized redirect URI: `https://flow.noruj.com/api/auth/callback/google`
3. Copy the client ID and client secret. They go into the secrets file in step 5, never into git.

(Menu names are from memory of the console and may differ slightly.)

## 3. Create the database and bucket

```powershell
npx cf d1 create --name flow
npx cf r2 buckets create --name flow-files
```

The first command prints the database **ID**. Put it in `cloudflare.config.ts`, in the `production` block, replacing
`REPLACE_WITH_D1_DATABASE_ID`.

## 4. Apply the schema to the remote database

```powershell
npx cf d1 migrations apply <the D1 database ID>
```

> **Important:** Apply **all** migrations (`0001`–`0010`, including `0004_page_extras.sql`, `0005_navigation.sql`,
> `0006_templates.sql`, `0007_database_v2.sql`, `0008_ai_settings.sql`, `0009_ai_rate_limit.sql`, and
> `0010_reminders_and_shares.sql`) before deploying code that reads or writes them.

## 5. Secrets

Create a file named `.env.deploy` in this folder (`.gitignore` already ignores `.env.*`):

```
BETTER_AUTH_SECRET=<32+ random characters>
GOOGLE_CLIENT_ID=<from step 2>
GOOGLE_CLIENT_SECRET=<from step 2>
ALLOWED_EMAILS=<your Google email; comma-separate more than one>
```

Generate the first value with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
`ALLOWED_EMAILS` is an exact, case-insensitive match; there are no wildcards, and an empty value locks everyone out.
Also add `OPENROUTER_API_KEY=<your key>` to `.env.deploy` (never in the repo). `cloudflare.config.ts` declares it as a
required secret, so the deploy needs a value; if you will not use OpenRouter, put any placeholder such as `unused`. AI stays
**off** until you choose a provider in Settings → AI, and the AI Settings page shows OpenRouter as "configured" whenever a
value is present, so use a placeholder only if you will not select OpenRouter. Cloudflare Workers AI needs no secret: the
production config already attaches the `AI` binding (it is not attached in local development).

## 6. Dry run (builds, uploads nothing)

```powershell
npx cf deploy --dry-run --secrets-file .env.deploy
```

The binding list must show `DB (flow)`, `FILES (flow-files)`, `AI`, `BETTER_AUTH_URL ("https://flow.noruj.com")`, the five
secrets (the four above plus `OPENROUTER_API_KEY`) as `(hidden)` and **no** `DEV_AUTH`. If `DEV_AUTH` appears, stop.

## 7. Deploy

```powershell
npx cf deploy --secrets-file .env.deploy --message "first deploy"
Remove-Item .env.deploy
```

`cf deploy` builds in production mode (it picks the `production` block of `cloudflare.config.ts`, which also
attaches the `flow.noruj.com` custom domain). For later deploys try it without `--secrets-file`; if the CLI asks for
the secrets again, supply the file again.

Afterwards open the Cloudflare dashboard → Workers & Pages → `flow` → Settings → Domains & Routes and confirm
`flow.noruj.com` is attached. If it is not, add it there as a *Custom Domain*.

## 8. Smoke test on the live site

```powershell
curl.exe -sI https://flow.noruj.com/login          # 200, with content-security-policy and strict-transport-security
curl.exe -s -o NUL -w "%{http_code}`n" https://flow.noruj.com/api/pages    # 401 when signed out
curl.exe -s -X POST https://flow.noruj.com/api/auth/sign-up/email -H "content-type: application/json" -d "{}" -o NUL -w "%{http_code}`n"   # must NOT be 200
```

Then in a browser: sign in with the allow-listed Google account → create a page, type, reload (text persists) →
paste an image, reload (image persists) → create a database, add a row, switch to Board → sign out. Finally try a
*different* Google account: it must be refused and see no data.

## 9. Operating it

- **Backups.** D1: `npx wrangler d1 export flow --remote --output backup.sql` (needs `npx wrangler login`). D1 Time
  Travel can also restore to a point within the last 30 days: `npx wrangler d1 time-travel restore flow --timestamp <RFC3339>`.
  R2 images are *not* covered by either; copy the bucket out with a tool of your choice if you care about them.
- **Revoke access.** Change `ALLOWED_EMAILS` (a secret) and redeploy. The list is re-checked on every request, so existing
  sessions of a removed address stop working at once.
- **Rotate secrets.** New `BETTER_AUTH_SECRET` signs everyone out; new Google secret needs the new value in the file.
- **Roll back.** Workers keeps previous versions: dashboard → `flow` → Deployments → roll back.
- **Search needs no extra service.** Migration `0003` adds plain columns, so `d1 export` keeps working (an FTS5 table
  would have broken it). Step 4 applies all three migrations in order.
- **Migrations.** Add `migrations/000N_name.sql`, run `npx cf d1 migrations apply <ID>` *before* deploying code that needs it.
- **Logs.** Observability is not enabled, so no request URLs are stored. Turn it on only if you accept that.

## What was verified, and what was not

Verified on this machine (local simulated D1/R2 in workerd, the same runtime as production): type check, unit tests,
and the full Playwright suite against both the dev server and the **compiled production bundle** including its
Content-Security-Policy; `cf deploy --dry-run` builds the production bundle and lists the expected bindings
(`DEV_AUTH` absent) without uploading.

**Not verified** — these can only be checked on your account:

1. The real Google round trip (consent screen, callback, session). Locally only the redirect to Google is tested.
2. Real D1 and R2 behaviour, limits and latency; the custom-domain attachment and certificate; the upload itself.
3. `--secrets-file` behaviour on repeat deploys, and the exact wording of the Google console menus.
4. Pricing and free-tier limits — check Cloudflare's current pages; personal use is expected to be small.
