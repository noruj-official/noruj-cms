# Self-Hosting & Deployment Guide

Noruj CMS pairs two Cloudflare-native SvelteKit apps under `apps/` backed by shared packages (`packages/ui/`, `packages/mcp/`) and a single root `.env`:

- **CMS & Workspace (`apps/cms/`)** — Owner-only Notion-style docs, Jira-lite boards/tables/calendar/sprints, media storage (R2), AI/RAG, and headless publishing backed by Cloudflare D1 + Better Auth.
- **Public Website (`apps/web/`)** — Zero-database public site reading published content from the CMS via HTTP (`CMS_API_URL`).
- **Shared Design System (`packages/ui/`)** — Canonical Tailwind v4 tokens, 6 visual templates, 6 accent themes, motion helpers, and Bits UI v2 primitives.
- **MCP Server (`packages/mcp/`)** — Unified OAuth 2.1 + JSON-RPC 2.0 MCP server (`#mcp`).

## Option A — Domain-Free (`*.workers.dev`) Setup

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

## Option B — Separate Custom Domains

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

## Local Development

```bash
npm --prefix apps/cms run db:migrate:local
npm run dev
```

- CMS runs on `http://localhost:5173`
- Public site runs on `http://localhost:5174` (automatically wired to `CMS_API_URL=http://localhost:5173`)
