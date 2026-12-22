# Flow

A personal workspace for notes, docs and project tracking, built for one person (or a very small allow-list) and
hosted on Cloudflare: **SvelteKit + Workers + D1 (SQLite) + R2 (images) + Better Auth (Google sign-in only)**.

The name is a placeholder. It is the `APP_NAME` value in `cloudflare.config.ts` (plus the Worker `name`); nothing else
hard-codes it.

- **Pages** — rich-text documents (headings, bold/italic/strike/underline/colours/alignment, floating selection toolbar, links,
  bullet/numbered lists, checklists, callouts, toggles, tables, code highlighting, slash `/` menu, embedded databases, find & replace,
  images pasted/dropped/uploaded to R2), nested in a sidebar tree with drag-reorder, lock indicator, icon, cover, favorites,
  version history (with page-mention/sub-page previews), templates, and Markdown/HTML/TXT/ZIP/JSON export (incl. page settings) & import.
- **Databases** — table, board (with column management), gallery, list, and month calendar views (range bars, drag/Alt+Arrow, unscheduled
  list, "+N more", 375 px agenda) over the same rows, plus databases embedded inside pages. 13 property types (title, text,
  number, select, multi-select, date/time/range, checkbox, URL, checklist, created/last-edited time, relation, media),
  nested AND/OR filters, multi-level sorts, footer calculations, row peek & full-page detail (`/p/:id/r/:rowId`),
  bulk actions, 200-row windowing, and CSV v2 import/export.
- **AI (optional, off by default)** — Settings → AI supports OpenRouter (`OPENROUTER_API_KEY` Worker secret, 25 s timeout,
  `max_tokens: 1024`) or Cloudflare Workers AI (`AI` binding), with a shared D1 rate limiter (`0009_ai_rate_limit.sql`), privacy
  notices in Settings and Editor, and an "Ask AI" assistant in the editor that inserts replies safely via the Markdown parser.
- **Search** — `Ctrl/Cmd+K` quick switcher over titles, document text, and database rows (deep-linking to `?row=<id>`).
- **Trash** — everything is soft-deleted first; restore, restore all, or delete forever.
- **Auth** — Google only, restricted to an allow-list of exact email addresses.

See [PLAN.md](PLAN.md) for scope, security model, test coverage and what is *not* built, and
[DEPLOY.md](DEPLOY.md) for the step-by-step deploy to `flow.noruj.com`.

## Develop

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars   # throwaway local values; never commit .dev.vars
npm run db:migrate:local                # creates the local D1 schema in .cloudflare/state
npm run dev                             # http://localhost:5173
```

Locally, an email/password form appears on `/login` so the app and its tests work without Google. It is enabled
only when `DEV_AUTH=1` **and** `BETTER_AUTH_URL` starts with `http://localhost`; the production config has neither.
The allow-listed local accounts are `me@example.test` and `other@example.test`; the local password is
`correct-horse-battery-staple` (the login page prints it, with one-click "Sign in as …" buttons, in local mode only).

| Command | What it does |
| --- | --- |
| `npm run check` | Type-check Svelte + TypeScript |
| `npm run test:unit -- --run` | Unit tests (51 files, 695 tests: database engine, CSV, Markdown, AI hardening, SSRF unfurl, templates) |
| `npm run test:e2e` | Browser + API tests against the dev server (real workerd, local D1/R2; 511 tests) |
| `npm run test:e2e:build` | The same suite against the compiled production bundle, including its CSP |
| `npm run db:reset` | Wipe local D1/R2 state and re-apply migrations (stop the dev server first) |

## Layout

```
cloudflare.config.ts   Worker config (local + production); the source of truth for bindings and vars
migrations/            D1 schema (Better Auth tables, pages/rows/files)
src/hooks.server.ts    session check, allow-list, CSRF origin check, security headers
src/lib/server/        auth, page/row logic (every query is scoped by user_id), image storage
src/routes/api/        JSON API; src/routes/ UI; src/lib/components/ Editor, DatabaseView, sidebar
tests/                 Playwright (API + browser) tests
```
