# Flow — handoff (updated 2026-12-22)

Flow = a private, branding-free workspace (notes, pages, databases) for **flow.noruj.com**: SvelteKit 3 (Svelte 5 runes) + Tailwind v4 +
Tiptap 3 on Cloudflare Workers + D1 + R2, Better Auth with Google (allow-list). The OWNER deploys; nobody else deploys or touches remote
Cloudflare. The reference app (AGPL) is a feature reference only: no code, name, logo or assets are copied. Repo:
github.com/noruj-official/flow.noruj.com (branch main). Do not commit or push unless the owner asks.

## 1. State (see section 6 for the numbers of the last verification run)
- Core platform, editor, pages, organising, search, trash, export/import, templates, settings: DONE and tested.
- Databases: schema v2 + Row API v2 (server), client store/shell/tabs/undo, filters/sorts/calc/search UI, row peek + full row page,
  table with all cell editors, gallery, list, board (with column management), month calendar (range bars, drag/Alt+Arrow, unscheduled
  list, "+N more", 375 px agenda), embedded databases in pages, CSV import/export v2, templates v2: DONE and E2E-verified.
- AI (Settings > AI, OpenRouter or Cloudflare Workers AI, "Ask AI" in the editor, off by default): **HARDENED**.
  `cloudflare.config.ts` production env declares `OPENROUTER_API_KEY` secret and `AI` binding; replies insert via Markdown parser
  (`src/lib/editor/ai-insert.ts`); OpenRouter calls have a 25 s timeout (504) and `max_tokens: 1024`; Workers AI passes `max_tokens: 1024`;
  per-user rate limiting is shared across Worker instances via D1 (`migrations/0009_ai_rate_limit.sql`); Settings > AI and the Ask AI
  popover show a privacy notice (`data-testid="ai-privacy-notice"`).
- Small follow-ups DONE: `toPage` strips `search_title`/`search_body` from API responses; sidebar `TreeItem` shows a lock icon
  (`tree-lock-icon`) and `tree/errors.ts` maps HTTP 423; `page-doc.ts` preview renders `pageMention` and `subPage` safely as text;
  backup JSON includes page `settings` (`LEFT JOIN page_settings` scoped by `user_id`).
- Editor additions DONE: floating selection formatting toolbar (`src/lib/editor/SelectionBar.svelte`), block handle (`src/lib/editor/BlockHandle.svelte`),
  SSRF-safe link preview endpoint (`POST /api/unfurl`, `src/lib/server/unfurl.ts`, 29 unit tests) + bookmark UI node (`BookmarkCard.svelte` /
  `bookmark-node.svelte.ts`), file attachments (`POST /api/attachments`, `AttachmentCard.svelte` / `attachment-node.svelte.ts`, forced
  `Content-Disposition: attachment` + `nosniff`), 2/3-column layout (`columns.ts` + responsive CSS in `layout.css`), and toggle-heading slash command.
  Math (KaTeX ~75 KB gzip) skipped to stay within the bundle budget.
- Platform program DONE (Step 5): installable PWA (`static/manifest.webmanifest`, `static/sw.js` that never caches `/api/` or `/s/`,
  `static/favicon.svg`), per-user reminders + opt-in browser notifications (`migrations/0010_reminders_and_shares.sql`, `/api/reminders/**`,
  Settings > Reminders), opt-in read-only public sharing (`/api/pages/[id]/share`, `/s/[token]`, Share button in `PageView.svelte`),
  and richer themes (System / Light / Dark + 5 accents in Settings > Appearance via CSS custom properties, no inline styles).

## 2. NOT DONE (in priority order)
1. **Go-live checks** (back up `.cloudflare/state` first): `npm run db:reset`, `npm run check`, `npx vitest --run`,
   `npx playwright test` (full), `npm run test:e2e:build` (production bundle + strict CSP).
   Triage the 5 failures a previous production run reported (`links.e2e.ts`, `pageview.e2e.ts`, `portability.e2e.ts` 2.4 MB body
   -> 500 in `vite preview`, `tree.e2e.ts` x2). Also add/run E2E tests for the new Step 4 & Step 5 features.
   Never verified: real Google login, real D1/R2, deploy, live OpenRouter/Workers AI.
2. **Owner steps** (DEPLOY.md): Google OAuth client, `cf d1 create`, apply ALL migrations **0001–0010** remotely, `.env.deploy` with the
   secrets (incl. `OPENROUTER_API_KEY`, any placeholder if unused), dry run, deploy, smoke test.
3. **Small follow-up remaining**: templates copied from pages keep sub-page cards pointing at the originals.

## 3. Local development
- `npm run dev` (port 5173, strict). Local login: `http://localhost:5173/login` -> one-click "Sign in as" or password
  `correct-horse-battery-staple` (me@example.test = main test user, other@example.test = second tenant). Dev-only (`DEV_AUTH=1` +
  localhost URL); never present in production config.
- Local D1/R2 live in `.cloudflare/state` (git-ignored). `npm run db:migrate:local` is idempotent.
- Tests: `npm run check`, `npx vitest --run`, `npx playwright test <spec>` (workers 1).
  Specs: auth, workspace, ui, theme, search, editor, pageview, tree, shell, links, templates, portability, ai, db-api, db-shell, db-grid,
  db-query, db-views, db-rows, db-portability, db-calendar, db-board, db-embed, db-table-extra.

## 4. Rules that never change
Never deploy / run `cf deploy` / touch remote Cloudflare; secrets only as Cloudflare secrets or git-ignored files (`.dev.vars`,
`.env.deploy`); no reference-app branding/code; every SQL query filters by `user_id` and gets an isolation test (verify one by mutation);
strict CSP (no inline script/style, no `{@html}` with user data, `img-src 'self' data: blob:`); D1 limits (2 MB row, LIKE/GLOB pattern <= 50
bytes); Svelte 5 runes, `{const x = $derived(...)}` not `{@const}`, imports `#lib/...js`; tests must be real (act -> assert server -> reload ->
assert), readable in dark and light (`tests/contrast.ts`), usable at 375 px, no console errors (fixtures fail on them); CRLF-aware edits.

## 5. Verification run of 2026-12-22
- `pw-rows.tmp.log`: confirmed absent.
- `npm run check`: **0 errors, 0 warnings**.
- `npx vitest --run`: **51 files, 695 tests passed** (incl. new `ai.test.ts` 8 tests, `unfurl.test.ts` 29 tests, `page-doc.test.ts` 10 tests).
- Step-0 Playwright specs (13 specs, **204 passed**): `db-calendar` 17/17, `db-board` 24/24, `db-embed` 29/29, `db-grid` 18/18,
  `db-rows` 15/15, `db-portability` 13/13, `db-table-extra` 13/13, `db-shell` 28/28, `db-query` 7/7, `db-views` 5/5, `ai` 5/5
  (re-verified after AI hardening + migration `0009`), `ui` 24/24 (1 timing rerun), `theme` 6/6 (warm-up rerun).
- Not verified this session: `npm run db:reset`, full `npx playwright test`, `npm run test:e2e:build`, `editor.e2e.ts` / `tree.e2e.ts` /
  `portability.e2e.ts` after latest edits, real Google OAuth, remote D1/R2/Workers AI, live OpenRouter.
