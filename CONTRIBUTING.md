# Contributing to Noruj CMS

Thank you for contributing to **Noruj CMS** (created by [noruj.com](https://noruj.com)).

## Local Development

```sh
# 1. Install dependencies for both apps
npm run install:all

# 2. Apply local D1 migrations for the CMS
npm --prefix apps/cms run db:migrate:local

# 3. Copy the unified env template (never commit real secrets)
cp .env.example .env

# 4. Run both apps together (CMS on :5173, Public Site on :5174)
npm run dev
```

## Coding Standards

- Follow [`AGENTS.md`](./AGENTS.md) for architecture, Svelte 5 runes, Bits UI v2, Tailwind v4, security, and D1 migration rules.
- Never hardcode personal domains, Cloudflare account IDs, emails, or brand names into shared code. Use `site.config.json` and environment variables.
- Scope all CMS SQL queries by `user_id`.
- Add sequential SQL migrations in `apps/cms/migrations/` rather than editing previously applied migrations.

## Verification Before Opening a PR

```sh
npm run check
npm --prefix apps/cms run test:unit -- --run
npm --prefix apps/website run test
```

## Pull Requests

1. Create a focused branch from `main`.
2. Keep changes minimal, tested, and well-described.
3. Confirm no `.env`, `.dev.vars`, or `.cloudflare/state` files are staged.
