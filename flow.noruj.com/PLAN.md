# Flow — scope, design and roadmap

## Why this exists

The goal was a personal, self-hosted workspace at `flow.noruj.com` with the everyday core of AppFlowy — notes, project
tracking, images, sign-in — running entirely on Cloudflare. AppFlowy itself cannot run there: its open-source repo is
only the Flutter/Rust *client*; its server needs Postgres, Redis, an auth server and S3-style storage. So this is a
from-scratch rewrite in SvelteKit that uses AppFlowy only as a feature reference. **No AppFlowy code, name, logo or
asset is used** (AppFlowy is AGPL-3.0, and you asked for no branding), and a test fails if the word appears on the
login page.

## What is built

| Area | Built |
| --- | --- |
| Documents | Tiptap editor: H1–H3, bold/italic/strike/underline/colours/alignment, links (http/https/mailto only), bullet/numbered lists, checklists, quotes, callouts, toggles, tables, code highlighting, slash `/` menu, `@`/`[[` page mentions, sub-page cards, find & replace, `:` emoji picker, Markdown paste, undo/redo, autosave, and optional "Ask AI". |
| Images | Upload button, paste, drag-drop → R2. Type decided by magic bytes (PNG/JPEG/GIF/WebP/AVIF, ≤10 MB); SVG refused. Served only to the owner, with `nosniff` and a locked-down CSP. |
| Organisation | Nested page tree with drag-reorder, icon/cover pickers, favorites, lock (423), version history, 12 built-in + personal templates, Markdown/HTML/TXT/CSV/ZIP/JSON export & import, soft-delete trash, orphan-image cleanup. |
| Databases | Table, Board, Gallery, List, and month Calendar views. 13 property types (incl. checklist, relation, media, computed timestamps), nested AND/OR filters, multi-level sorts, footer calculations, row peek + `/p/:id/r/:rowId` detail pages, bulk actions, 200-row windowing, 5,000 rows/db, CSV v2 import/export. |
| AI | Off by default. Settings → AI configures OpenRouter (`OPENROUTER_API_KEY` Worker secret) or Cloudflare Workers AI (`AI` binding) via `/api/ai/chat` (auth, CSRF, rate limit, size cap). |
| Search | `Ctrl/Cmd+K` (or the sidebar button) opens a quick switcher: recent pages when empty, otherwise instant search over page titles, document text and database rows. Every word must match, case-insensitively (Unicode-aware, so `É`/`é` match), results show a highlighted excerpt, arrow keys + Enter to open. Trashed pages are excluded. |
| Auth | Google only (Better Auth), exact-email allow-list re-checked on every request, 30-day sessions. |
| Look | Light/dark follow the system; responsive (sidebar behind a menu on phones). |

## Security model

- **Who gets in:** only Google accounts on `ALLOWED_EMAILS` (a Worker secret). Sign-up of anyone else is blocked in a
  Better Auth hook *and* every request re-checks the list. Empty list = nobody.
- **No password login in production.** Email/password exists only when `DEV_AUTH=1` and the URL is `http://localhost…`.
- **Data isolation:** every query filters by `user_id`; a second signed-in user gets 404s everywhere (tested).
- **Browser hardening:** strict CSP (scripts same-origin + per-request nonce, no inline `<style>`), HSTS, `nosniff`,
  frame denial, same-origin referrer, `SameSite=Lax` HttpOnly cookies, `Origin` check on every write.
- **Secrets:** only in Cloudflare secrets / a git-ignored file; none in the repo or the config.
- **Known accepted risk:** `npm audit` reports two *moderate* findings, both `postcss-selector-parser` reached through
  `@tailwindcss/typography` (CPU use when parsing hostile CSS selectors at **build time**). Not reachable at runtime; the
  suggested "fix" is a downgrade, so it is left alone.

## How it was tested

All against workerd with local simulated D1/R2 — the same runtime as production — and repeated against the compiled
production bundle (`npm run test:e2e:build`):

- **695 unit tests** (51 files via `npx vitest --run`): allow-list, image sniffing, autosave, search text, CSV parser/inference, Markdown/HTML/TXT export & import, database pure engine (filter/sort/group/calc/convert/query), schema validation, row validation, AI hardening (D1 rate limit, timeout, `max_tokens`), SSRF-safe link unfurl, templates.
- **511 Playwright E2E tests** across auth, editor, pages, tree, search, templates, portability, database API/shell/query/rows/grid/views, AI (mock provider), dark/light contrast, and 375 px phone layouts.
- **0 errors, 0 warnings** from `npm run check` (`svelte-check`).

Bugs these tests found and that are fixed: lost updates when two cells of a row were edited quickly (now an atomic SQL
`json_patch`, with per-row ordering on the client); sidebar showing a stale title after creating a sub-page; trash
page not refreshing when something was trashed from the sidebar; near-invisible light text on white inputs in dark mode; an autosave retry loop that would have hammered the
server on a rejected save; Tiptap's inline `<style>` blocked by the CSP.

**Not testable here:** the real Google login, the real custom domain, real D1/R2. See DEPLOY.md.

## What is deliberately not built (vs. AppFlowy)

Real-time multi-user collaboration, sharing and public publish links, workspaces with members, AI features, templates,
calendar/gallery/list database views, filters/sorts/formulas/relations, row detail pages (the table has a column ready
for them), `/` slash menu, drag-to-reorder and move in the sidebar, duplicate page, Markdown/CSV
import and export, version history, comments, offline mode, native mobile/desktop apps.

## How search works (and why not FTS5)

D1 supports FTS5, but its docs state that **export is not supported for databases that contain virtual tables** — that
would break the `wrangler d1 export` backup in DEPLOY.md. So the index is three plain columns (`pages.search_title`,
`pages.search_body`, `db_rows.search_text`, migration `0003`) holding Unicode-folded text, rewritten on every save, and
each search word is matched with `instr()`. That is substring matching (finding "road" inside "roadmap"), with title
hits ranked above body hits, then favorites, then most recently edited. Cost: a search reads every live page and row
of the signed-in user, which is fine at personal scale (thousands of items) but is the thing to revisit if the
workspace grows to tens of thousands — the upgrade path is FTS5 plus a different backup (Time Travel, or drop the
virtual table around exports).

Not searched: option names of select properties (they would go stale on rename), checkbox values, image alt text, and
text beyond the first 100,000 characters of one document. If a database property is deleted, rows keep matching its
old text until they are next edited (the data is hidden, not erased).

## Known limitations

- Hard-deleting a page leaves its images in R2 (cheap, but not swept yet).
- A document is one JSON blob capped at 1.5 MB (D1 allows 2 MB per row); it is saved whole, so very long notes with
  many embedded images are fine (images are separate objects) but a book-length single page is not.
- Two browser tabs editing the *same* page: last save wins (no merge).
- Rate limiting of sign-in is left to Google and the allow-list.
- The page route ships one ~160 KB (gzip) editor chunk to every page view.

## Roadmap (suggested order)

1. Sidebar drag-reorder / move, duplicate page, `/` slash menu.
2. Database filters and sorts; row detail pages (rich text per row); calendar view.
3. Markdown/CSV export and import (your data is yours — do this before you depend on it).
4. Sweep orphaned R2 images; lazy-load the editor.
5. Component pass with a UI library (shadcn-svelte / Bits UI: dialogs, menus, popovers) to replace native `confirm()`
   and `prompt()` and improve keyboard accessibility.
6. Optional: invite a second person (needs a sharing model — a real design task).
