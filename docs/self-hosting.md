# Self-Hosting & Deployment Guide

For the standalone, domain-free CMS (without a separate public-site Worker), use the [Deploy to Cloudflare button in the root README](../README.md#deploy-noruj-cms-to-cloudflare). The traditional commands below deploy the optional CMS and generic public website together.

Noruj CMS pairs two Cloudflare-native SvelteKit apps under `apps/` backed by shared packages (`packages/ui/`, `packages/mcp/`) and a single root `.env`:

- **CMS & Workspace (`apps/cms/`)** - Owner-only Notion-style docs, Jira-lite boards/tables/calendar/sprints, media storage (R2), AI/RAG, and headless publishing backed by Cloudflare D1 + Better Auth.
- **Public Website (`apps/website/`)** - Zero-database public site reading published content from the CMS via HTTP (`CMS_API_URL`).
- **Shared Design System (`packages/ui/`)** - Canonical Tailwind v4 tokens, 6 visual templates, 6 accent themes, motion helpers, and Bits UI v2 primitives.
- **MCP Server (`packages/mcp/`)** - Unified OAuth 2.1 + JSON-RPC 2.0 MCP server (`#mcp`).

## Option A - Domain-Free (`*.workers.dev`) Setup

No custom domain required! Run:

```bash
npm run setup -- \
  --site-name "My Lab" \
  --app-name "My CMS" \
  --workers-dev \
  --cms-worker my-cms \
  --site-worker my-site \
  --subdomain your-cf-subdomain \
  --owner-email you@example.com
```

## Option B - Separate Custom Domains

```bash
npm run setup -- \
  --site-name "Acme Lab" \
  --app-name "Acme Studio" \
  --site-domain www.example.com \
  --cms-domain cms.example.com \
  --owner-email you@example.com
```

Or simply run `npm run setup` for the interactive wizard. This generates `site.config.json` and scaffolds missing keys in the unified root `.env` without overwriting existing secrets.

## Google OAuth & Deployment

1. In Google Cloud Console, add the authorized redirect URI for your CMS URL:
   ```text
   <CMS_URL>/api/auth/callback/google
   ```
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in root `.env` (copied from `.env.example`).
3. Log in to Cloudflare:
   ```bash
   npx cf auth login
   ```
4. Preview the deployment plan (no remote changes):
   ```bash
   npm run deploy:dry-run
   ```
5. Apply D1 migrations and deploy both Workers:
   ```bash
   npm run deploy
   ```

## Deployment configuration

Each `npm run deploy` reads the repository root `.env` once. The script validates required CMS keys before migrations, builds each app and sends a separate private JSON file to Cloudflare for each Worker. It removes each file after deployment, including failed uploads. The dry run lists key names and target URLs without creating secret files or contacting Cloudflare.

- The CMS requires `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ALLOWED_EMAILS`. If set, `ADMIN_EMAIL` must match an entry in `ALLOWED_EMAILS`. Optional CMS keys include `OPENROUTER_API_KEY` and `YOUTUBE_API_KEY`.
- The public Worker receives `PUBLIC_BASE_URL` and configured Turnstile keys. The CMS serves the YouTube catalog, so the public Worker does not need the API key.
- `CMS_URL` controls the CMS login and OAuth origin. `CMS_API_URL` defaults to that origin. `PUBLIC_BASE_URL` defaults to `SITE_URL`. Shell URL overrides take priority, followed by non-local root `.env` URLs and then `site.config.json` defaults. Check these origins in `npm run deploy:dry-run` when changing domains.
- Quote values containing `#` in `.env`. Blank or `REPLACE_` values are omitted. Omitting a key does not explicitly delete an existing remote secret.

## Local Development

```bash
npm --prefix apps/cms run db:migrate:local
npm run dev
```

- CMS runs on `http://localhost:5173`
- Public site runs on `http://localhost:5174` (automatically wired to `CMS_API_URL=http://localhost:5173`)
