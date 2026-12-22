# Flow — complete review (editor, pages, organising)

Scope of this review: the document editor, pages and organising features of AppFlowy (client source, read-only) compared with Flow
as built so far. Desktop-only, multi-user, cloud-only and publish features are out of scope for a single-user personal
workspace (publishing and AI return in the platform program, see PROGRAM.md). Databases are reviewed in the next phase.
No AppFlowy code, name or asset is used; AppFlowy is a feature reference only (AGPL).

Method: two read-only research agents inventoried AppFlowy's editor/pages and its organising features from its source (the
`appflowy_editor` package itself is not in the clone, so a few core behaviours are marked "external"); eight build agents then
implemented the gaps in two waves with disjoint file ownership; the lead merged and tested. Agent reports are condensed in `.reports/`.

## 1. Editor

| Capability | AppFlowy | Flow now |
|---|---|---|
| Headings, bold/italic/strike/code, links | H1-H6 (menu H1-H3) | H1-H3, all marks; links http(s)/mailto only, in an in-app popover |
| Lists | bullet, numbered, to-do, nested | same (nested checklists) |
| Toggle list / toggle headings | yes | toggle (details); toggle headings not built |
| Callout | emoji + colour | callout with cycling icon; no colour |
| Quote, divider, code block | code with language search | code with 10 languages + CSS-class highlighting |
| Table | simple table: header row/column, colours, resize, reorder | table: 3x3 header row, add/remove rows and columns, Tab navigation; no colours, resize or reorder |
| Columns | 2-4 | not built |
| Math (block + inline) | KaTeX | not built (KaTeX is ~75 KB gzip; a MathML renderer is the alternative) |
| Images | upload/URL/Unsplash, resize, align | upload/paste/drop, align, 4 sizes; no URL/Unsplash (CSP) |
| Files, video, bookmark/embed, gallery | yes | not built (link previews need an SSRF-safe server fetch) |
| Page mentions, sub-page block | `@`/`[[`, sub-page | `@` and `[[` mentions with live titles, sub-page card, "Linked from" backlinks (AppFlowy has no backlinks) |
| Date mention / reminder | yes | not built (reminders belong to the platform program) |
| Slash menu | ~30 items, keyword search | 15 items, filtering, keyboard + mouse |
| Selection toolbar | floating bubble | fixed toolbar (floating bubble not built) |
| Block handle (+, drag, turn-into, colour) | yes | not built; Alt+Shift+Up/Down moves a block |
| Text/highlight colour, alignment, underline | yes (hex + palette) | 6 text colours, 5 highlights (fixed palettes), 3 alignments, underline |
| Font family / size per selection | family per selection | page-level font (sans/serif/mono) and small text |
| Text direction (RTL) | opt-in | not built |
| Markdown typing rules, smart arrows | yes | built-in rules + `->` `=>` `--` `...` |
| Paste pipeline | markdown/html/image/url menu | markdown paste, HTML via Tiptap, images; no paste-as-bookmark menu |
| Emoji `:`, find & replace | yes | yes (`:` popup, Ctrl+H) |
| Find in page / outline block | yes | outline panel; find & replace |
| AI writer | yes (cloud) | queued: platform program (OpenRouter + Cloudflare Workers AI) |
| Collaboration cursors / CRDT | yes | not applicable (single user); "last save wins" across tabs |

## 2. Pages

| Capability | AppFlowy | Flow now |
|---|---|---|
| Title/icon/cover | emoji, icon set, upload; covers colour/upload/URL/Unsplash/built-ins | emoji + uploaded image icon (2 MB) + random; cover upload + 6 colour presets + remove |
| Breadcrumbs, page info | breadcrumb; words/chars/created | breadcrumb (collapses when deep); words, characters, reading time, created, edited |
| Page style | font, size, width (device level) | per-page width, small text, font |
| Lock page | cloud only | lock, enforced server-side (HTTP 423 on every write path) |
| History | not in the client UI | automatic + manual versions (30 per page), preview, restore-with-undo |
| Export | md (zip), html, txt, json, csv | md, html, txt (documents), csv (databases), JSON backup, ZIP of everything with images |
| Import | md, txt, csv, Notion zip | md, txt, csv, multi-file (20 files); no Notion |
| Publish / share links | yes (cloud) | queued: platform program (explicit opt-in public links) |
| Copy link, open in new tab, duplicate | yes | yes (page menu and sidebar) |
| Templates | link-out only | 12 original built-ins, your own templates (50), preview, create inside a page |

## 3. Organising

| Capability | AppFlowy | Flow now |
|---|---|---|
| Tree, nesting, drag/drop, Move to | yes | yes; drag (before/after/child), picker, Alt+Arrow, keyboard tree (WAI-ARIA) |
| Expand/collapse, collapse all | yes | yes, persisted; collapse/expand all |
| Page "…" menu | rename, icon, duplicate, move, favorite, delete | rename (F2), add sub-page, duplicate (with children), move, favorite, trash |
| Favorites | pinned, More, reorder | manual order (drag, menu, Alt+Arrow), 6 shown + "More" grouped by recency |
| Recents | search palette empty state | opened-pages "Recent" in sidebar, home and Ctrl+K |
| Trash | restore, delete forever, restore all, delete all | all of those, plus deleted-when and subtree size; confirms in-app |
| Search | Ctrl+P, index, preview pane | Ctrl+K, Unicode-folded full text over pages and database rows, highlighted excerpts |
| Sidebar chrome | resize, hotkeys | resize 220-480 + collapsible rail (no first-paint flash), shortcuts dialog, hotkeys |
| Spaces, workspaces, shared, permissions | yes | deliberately not built (single user) |
| Tabs | yes | deliberately not built (browser tabs) |
| Multi-select in sidebar, sorting | not found in source | not built |

## 4. Beyond AppFlowy (Flow only)

Version history with restore, backlinks, server-enforced lock, unused-image cleanup, ZIP export with images, Markdown/CSV/Text
import in bulk, built-in and personal templates, strict CSP and per-request allow-list, tenant-isolation tests with mutation checks.

## 5. What is still missing (ranked)

1. Block handle (+ / drag / turn into / colour) and a floating selection toolbar — the biggest everyday editor gap.
2. Link previews (bookmark/embed) and file attachments — need an SSRF-safe unfurl and non-image R2 handling.
3. Columns, toggle headings, callout colours, table colours/resize, math, date mentions/reminders, RTL.
4. Icon set with colours; lock icon and 423 messages in the sidebar; "New from template" and "Save as template" in the page menu.
5. Copy link to a block; paste-as-bookmark menu.
6. Version previews should render page-link nodes; templates copied from pages keep sub-page cards pointing at the originals.
7. Backup JSON should include page settings; tree virtualisation for very large workspaces.
8. Design pass: spacing, type scale, motion, empty states, responsive details (queued with the platform program).
9. Databases: reviewed in the next phase.

## 6. Verification state

See the "Verification" section appended below by the lead after the final full run. Not verified anywhere: the real Google round
trip, real Cloudflare D1/R2, custom-domain TLS, other browsers than Chromium, screen readers, the deploy itself.

## 7. Verification

- `npm run check`: **0 errors, 0 warnings**.
- `npx vitest --run`: **51 files, 695 tests passed** (incl. `ai.test.ts` 8 tests, `unfurl.test.ts` 29 tests, `page-doc.test.ts` 10 tests).
- Targeted Playwright E2E run (2026-12-22, 13 specs, **204 passed**): `db-calendar` 17/17, `db-board` 24/24, `db-embed` 29/29,
  `db-grid` 18/18, `db-rows` 15/15, `db-portability` 13/13, `db-table-extra` 13/13, `db-shell` 28/28, `db-query` 7/7,
  `db-views` 5/5, `ai` 5/5 (after AI hardening + migration `0009`), `ui` 24/24 (1 timing rerun), `theme` 6/6 (warm-up rerun).
- Previous full dev-server suite: **504 passed** (migrations `0001`–`0008`).
- Previous `npm run test:e2e:build` (compiled production bundle + strict CSP): **505 passed, 1 skipped, 5 failed** (pre-existing timing/preview-server differences in `tests/links.e2e.ts:875`, `tests/pageview.e2e.ts:1092` [passed on retry], `tests/portability.e2e.ts:534` [2.4 MB raw body returned 500 in `vite preview`], `tests/tree.e2e.ts:640`, `tests/tree.e2e.ts:944`).
- Not verified this session: `npm run db:reset`, full `npx playwright test`, `npm run test:e2e:build`, `tests/editor.e2e.ts` / `tests/tree.e2e.ts` / `tests/portability.e2e.ts` after latest edits, real Google OAuth round trip, real remote Cloudflare D1/R2/Workers AI, live OpenRouter API calls, non-Chromium browsers, screen readers.
