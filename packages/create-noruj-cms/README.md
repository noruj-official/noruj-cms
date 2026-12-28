# create-noruj-cms

The **single npm package** for **Noruj CMS** (open-source, MIT-licensed, created by [noruj.com](https://noruj.com)).

No extra packages to install or manage — this one CLI bundles the complete CMS/workspace app, zero-database public site, shared design system (`packages/ui/`), D1 migrations, and Cloudflare deploy scripts with **zero hardcoded domains or credentials**.

## Quick Start

```sh
npx create-noruj-cms@latest my-project
cd my-project
npm --prefix cms run db:migrate:local
npm run dev
```

## Non-Interactive Example

```sh
npx create-noruj-cms@latest my-project \
  --site-name "My Lab" \
  --app-name "My Studio" \
  --cms-dir studio \
  --website-dir site \
  --workers-dev \
  --subdomain your-cf-subdomain \
  --owner-email you@example.com \
  --yes
```

## What Gets Scaffolded

- **`<cms-dir>/`** — Owner-only workspace, Notion-style docs (Tiptap v3), Jira-lite boards/table/calendar/sprints, AI/RAG, media library (R2), dynamic site routes & design studio, backed by Cloudflare D1 + Better Auth.
- **`<website-dir>/`** — Zero-database public website reading published content over HTTP (`CMS_API_URL`) with strict CSP, SEO, RSS, sitemap, and optional YouTube/Turnstile integrations.
- **`packages/ui/`** — Included directly in your repo (Tailwind v4 tokens, 6 visual templates, 6 accent themes, and Bits UI v2 primitives).
- **`site.config.json` + `scripts/`** — Interactive setup, parallel dev launcher, and unified Cloudflare deploy pipeline.

## License

MIT © 2026 Shaik Noor ([noruj.com](https://noruj.com))
