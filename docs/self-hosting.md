# Self-Hosting & Dual-Domain Setup

This monorepo pairs two fast, Cloudflare-native SvelteKit apps backed by a single shared design system (`packages/ui/`):

- **Website (`noruj.com/`)** — Zero-database public site reading published content from the CMS via HTTP (`FLOW_API_URL`).
- **CMS & Project Management (`flow.noruj.com/`)** — Owner-only Notion-style docs, Jira-lite boards/tables/calendar, media storage (R2), AI/RAG, and Lab publisher backed by Cloudflare D1 + Better Auth.
- **Shared Design System (`packages/ui/`)** — Canonical Tailwind v4 tokens, warm editorial light/dark palette, 6 accent themes, motion helpers, and Bits UI v2 primitives used by both apps.

## Quick Setup (Separate Domains)

Run the interactive setup wizard from the repository root:

```bash
npm run setup
```

Or pass flags non-interactively:

```bash
npm run setup -- \
  --site-name "Acme Lab" \
  --app-name "Acme Flow" \
  --site-domain www.example.com \
  --cms-domain flow.example.com \
  --owner-email you@example.com
```

This generates `site.config.json` (domain routing & Cloudflare resource names) and scaffolds any missing keys in `flow.noruj.com/.env.production` and `noruj.com/.env.production` without overwriting existing secrets.

## Google OAuth & Deployment

1. In Google Cloud Console, add the authorized redirect URI for your CMS domain:
   ```text
   https://<cms-domain>/api/auth/callback/google
   ```
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `flow.noruj.com/.env.production`.
3. Preview the deployment plan (no remote changes):
   ```bash
   npm run deploy:dry-run
   ```
4. Migrate D1 and deploy both workers to their configured domains:
   ```bash
   npm run deploy
   ```

## Local Development

```bash
npm run dev
```

- Flow CMS/PM runs on `http://localhost:5173`
- Public site runs on `http://localhost:5174` (automatically wired to `FLOW_API_URL=http://localhost:5173`)
