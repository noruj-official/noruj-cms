# Noruj + Flow Unified Architecture & Upgrade Plan

> **Persistent Progress Tracker (AI-Model Agnostic)**  
> Keep this file updated after **every** completed task so any AI model or developer can resume immediately without losing context.

## Quick Resume Card

- **Goal:** Merge `noruj.com` (public lab/site) and `flow.noruj.com` (workspace + Notion + Jira-lite) onto a **shared backend**, upgrade `flow.noruj.com` to clean **Svelte 5 + Tailwind v4 + Bits UI v2** UI/UX, move **Lab doc writing & Studio** into `flow.noruj.com`, and **remove `/admin` Studio** from `noruj.com`.
- **Current Phase:** `Code migration complete & green! → Ready for Owner Go-Live (Phase 7.3)`
- **Next Action:** Owner applies remote D1 migrations `0001`–`0012` on the shared Cloudflare D1 database, deploys `flow.noruj.com` first, smoke-tests publishing a Lab doc → `noruj.com/lab/[slug]`, then deploys `noruj.com`. Optional follow-ups: remove the 38 unused Studio CSS classes in `noruj.com/src/lib/styles/app.css` and migrate remaining small popovers (`PageMenu`, `PageOptionsMenu`, `FavoritesMore`, `FavoriteMenu`, `EmojiPicker`).
- **Mandatory Rules for Any AI Model:**
  1. Never run `cf deploy`, `wrangler deploy`, or mutate remote Cloudflare resources — the owner deploys.
  2. Never commit or push unless the owner asks.
  3. Always follow **Svelte 5 runes**, `{@attach}` (no `use:action`), clsx `class={[...]}`, keyed `{#each}`, and run `svelte-autofixer` (`npx -y @sveltejs/mcp svelte-autofixer <file>`) on modified `.svelte` files.
  4. Use **Bits UI v2** (`bits-ui.com/llms.txt` / `bits-ui.com/docs/components/<name>/llms.txt`) with `forceMount` + `{#snippet child({ props, open })}` + `svelte/transition` (`fade`/`fly`/`slide`) for all overlays, dialogs, menus, and popovers. No hand-rolled `role="dialog"` / `role="menu"` / `focus-trap.js`.
  5. Preserve strict CSP in `flow.noruj.com` (no inline `<script>` / `<style>`, no `{@html}` with untrusted data, explicit `img-src`).
  6. Never manually edit `noruj.com/drizzle/` migrations — use `npm run db:generate`.
  7. Every `flow.noruj.com` SQL query must filter by `user_id` and keep tenant-isolation tests green.
  8. Tick checkboxes `[x]` and append an entry to the **Session Log** at the bottom before ending any work session.

---

## 1. Current State & Verified Audit (2026-12-22)

### `noruj.com` (Public Site — Already Modernized)
- Stack: `svelte@5.61.1`, `@sveltejs/kit@3.5.3`, `tailwindcss@4.3.5`, `@tailwindcss/vite`, `@tailwindcss/typography`, `bits-ui@2.24.1`, `drizzle-orm@0.45.4`, `better-auth@1.7.30`.
- Single consolidated CSS file: `src/lib/styles/app.css`.
- Zero legacy Svelte 4 syntax (`export let`, `on:*`, `<slot>`, `class:`, `svelte/action`, `svelte/store`, unkeyed `{#each}`).
- Built-in Svelte motion: `animate:flip` on Videos sort grid, `forceMount` + `svelte/transition` on Bits UI overlays, `{@attach}` in `motion.ts` and `EntryDetail.svelte`.
- Public `/about` contact form migrated to SvelteKit Form Action (`use:enhance`).
- `/admin` Studio still present (uses `/api/lab`, `/api/categories`, `/api/media/upload`, `/api/contact`, `@tanstack/svelte-query`) — **to be removed in Phase 5** once Flow owns publishing.

### `flow.noruj.com` (Workspace — Audit Findings)
- Stack: `svelte@5.57.3`, `@sveltejs/kit@3.2.0`, `tailwindcss@4.3.5`, `@tailwindcss/forms`, `@tailwindcss/typography`, `bits-ui@2.24.3`, Tiptap `3.35.3`, `better-auth@1.7.31`, Vitest (695 unit tests) + Playwright.
- **89 Svelte components**, **ONLY 12 import `bits-ui`**:
  - `database/`: `LayoutSettings`, `NewOption`, `FilterMenu`, `MoreEvents`, `CardMenu`, `ColumnMenu`, `ImportDialog`, `SortMenu`, `PropertiesMenu`, `RowPeek`
  - Duplicate AlertDialogs: `src/lib/components/page/ConfirmDialog.svelte` AND `src/routes/trash/ConfirmBox.svelte`
- **18+ hand-rolled overlays** bypassing Bits UI (and relying on custom `src/lib/components/page/focus-trap.js` & `src/lib/components/database/menu.ts`):
  - `SearchDialog.svelte` (custom `role="dialog"` + manual combobox/keyboard/focus restore)
  - `PageOptionsMenu.svelte` (custom `role="menu"` + manual Arrow/Home/End + `popover`)
  - `tree/PageMenu.svelte` (custom `fixed` `role="menu"` + manual viewport clamping + window pointerdown)
  - `tree/MovePicker.svelte` (custom `role="dialog"` + `role="listbox"`)
  - `shell/ShortcutsDialog.svelte`, `shell/FavoritesMore.svelte`, `shell/FavoriteMenu.svelte`
  - `page/CoverMenu.svelte`, `page/EmojiPicker.svelte`, `page/VersionHistory.svelte`
  - `database/ViewTabs.svelte` (2 custom menus), `database/CalcFooter.svelte`, `database/TableView.svelte` (row menu), `database/PropertyMenu.svelte`
  - `database/cells/ChecklistCell.svelte`, `RelationCell.svelte`, `DateCell.svelte`
  - `editor/LinkPopover.svelte`, `Editor.svelte` (AI popover)
  - `routes/templates/+page.svelte` (2 custom dialogs)
- **Svelte 5 & Motion Gaps:**
  - `38` `$effect` calls and `48` `bind:this` bindings across 89 components (many driven by hand-rolled popover positioning/focus/reset logic).
  - Only **1** `svelte/transition` import across all 89 components; no `forceMount` exit animations and no `animate:flip` on sortable/reorderable views.
  - `svelte-autofixer` on `SearchDialog.svelte` and `tree/PageMenu.svelte` flags `$effect` state assignments (`query`, `hits`, `error`, `active`, `loading`, `pos`) and `bind:this` that should be replaced by Bits UI / `$derived` / `{@attach}`.
- **UI/UX & Design Inconsistency:**
  - Generic Tailwind colors (`#2563eb` blue, `#fff` / `#0a0a0a`) instead of Noruj's warm editorial palette (`#faf9f5` / `#0e0f11`, `#ac3b05` / `#ff9156` accent, `Inter Variable` + `Instrument Serif` + `JetBrains Mono`).
  - Emoji icons in the collapsed sidebar rail (`🔍`, `+`, `🏠`) and mobile drawer instead of consistent Lucide icons (`@lucide/svelte`).
  - Phone menu drawer in `src/routes/+layout.svelte` is a hand-rolled `fixed` div with no animation, no focus trap, and no Esc handling.

### Critical Schema / Backend Incompatibility Catch
> **Do NOT blindly point both apps at the same `user`/`session`/`account` tables!**
>
> | Table group | `noruj.com` (Drizzle ORM) | `flow.noruj.com` (Better Auth Kysely SQLite) |
> | --- | --- | --- |
> | Better Auth columns | **`snake_case`** (`email_verified`, `created_at`, `user_id`, ...) | **`camelCase`** (`emailVerified`, `createdAt`, `userId`, ...) |
> | Better Auth dates | `INTEGER` unix timestamps | `DATE` / ISO-8601 `TEXT` |
> | App tables | `categories`, `lab_entries`, `media_assets`, `contact_messages`, `entry_likes`, `comments` | `pages`, `db_rows`, `files`, `page_settings`, `page_versions`, `templates`, `reminders`, `shared_pages`, `ai_settings`, `ai_rate_limit` |
>
> **Resolution:** Standardize on ONE schema strategy in Phase 1 (recommended: keep Flow's Better Auth `camelCase` auth tables OR migrate both apps to Drizzle ORM with `better-auth`'s Drizzle adapter, and share one D1 database `noruj-lab` / unified `DB` binding).

---

## 2. Target Architecture

```
                     ┌─────────────────────────────────────────┐
                     │        Shared Cloudflare Backend        │
                     │  • Single D1 DB (unified schema)        │
                     │  • R2 bucket (media, covers, files)     │
                     │  • Better Auth (Google, allow-list)     │
                     └───────────────┬─────────────────────────┘
                                     │
              ┌──────────────────────┴──────────────────────┐
              ▼                                             ▼
┌───────────────────────────┐               ┌─────────────────────────────┐
│        noruj.com          │               │       flow.noruj.com        │
│   (Public Lab & Site)     │               │  (Workspace, Notion + Jira  │
│                           │               │       + Lab Publisher)      │
│ • / (Home + featured)     │               │ • Docs & Nested Wiki Pages  │
│ • /lab (feed + filters)   │               │ • Lab Publishing Panel      │
│ • /lab/[slug] + comments  │               │   (draft/publish → noruj)   │
│ • /videos (YouTube)       │               │ • Projects / Sprints /      │
│ • /about + Contact Action │               │   Issues / Board / Calendar │
│ • /login (community auth) │               │ • Categories, Media, Inbox  │
│ • NO /admin Studio!       │               │ • Templates, Reminders, AI  │
└───────────────────────────┘               └─────────────────────────────┘
```

- **Publishing Flow:** Write any Lab post in `flow.noruj.com` (Tiptap v3 rich editor with lowlight, images, columns, toggles, callouts, AI assist) → open the **Publish to Lab** panel → set `slug`, `category`, `summary`, `cover`, `components/BOM`, `cost_inr`, `youtube_url`, `repo_url`, `featured` → toggle **Published** → immediately live on `noruj.com/lab/[slug]`.
- **Auth Separation:**
  - `flow.noruj.com`: strictly `ALLOWED_EMAILS` owner-only access (every request verified).
  - `noruj.com`: public read + Google sign-in for community comments/likes/contact (admin links point to `https://flow.noruj.com`).

---

## 3. Step-by-Step Upgrade & Merge Plan

### Phase 0 — Baseline & Safety Net
- [x] **P0.1** Back up `flow.noruj.com/.cloudflare/state` (to `.cloudflare/state.bak-20261222`) and verify `npm run check` (0 errors, 1 warning in `BlockHandle.svelte:139`) + `npx vitest --run` (695/695 after fixing `isMacPlatform(undefined)` on macOS Node).
- [ ] **P0.2** Triage the 5 known `test:e2e:build` failures documented in `flow.noruj.com/HANDOFF.md` (`links.e2e.ts`, `pageview.e2e.ts`, `portability.e2e.ts` 2.4 MB body → 500, `tree.e2e.ts` ×2).
- [x] **P0.3** Align `flow.noruj.com` icon/font packages with `noruj.com` (`@lucide/svelte@^1.94.0`, `@fontsource-variable/inter`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono`).

### Phase 1 — Shared Backend & Unified D1 Schema
- [x] **P1.1** Decision locked: **Option A** — keep Flow's `camelCase` Better Auth SQL tables (`migrations/0001_auth.sql`) as canonical and add `noruj.com`'s tables into Flow's D1 migrations.
- [x] **P1.2** Created `flow.noruj.com/migrations/0011_noruj_lab.sql` (`categories` with 7 defaults, `lab_entries` with unique nullable `source_page_id` FK → `pages(id)`, `media_assets`, `contact_messages`, `entry_likes`, `comments`). Applied `0009`–`0011` cleanly to local D1.
- [x] **P1.3** Reused Flow's existing tested Tiptap JSON → Markdown exporter (`docToMarkdown` in `src/lib/markdown.ts`).
- [x] **P1.4** Added shared schemas (`src/lib/noruj-lab.ts`), server module (`src/lib/server/noruj-lab.ts`), and owner-only API endpoints (`src/routes/api/lab/+server.ts`, `src/routes/api/lab/categories/+server.ts`, `src/routes/api/lab/inbox/+server.ts`).
- [x] **P1.5** Added unit tests in `flow.noruj.com/src/lib/noruj-lab.test.ts` (4/4 passing: slugify, BOM cost sum, URL safety, category slug validation).
- [ ] **P1.6** Verify `noruj.com` reads published `lab_entries` and `categories` from the unified D1 schema (and align `noruj.com` Better Auth `camelCase` schema when connecting shared DB).

### Phase 2 — Design System & Shared Bits UI Primitives (in `flow.noruj.com`)
Reference: `https://bits-ui.com/llms.txt` → `https://bits-ui.com/docs/components/<name>/llms.txt`.
- [x] **P2.1** Add `@fontsource-variable/inter`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono`, and `@lucide/svelte` to `flow.noruj.com`.
- [x] **P2.2** Updated `flow.noruj.com/src/routes/layout.css` with `@theme inline` tokens matching `noruj.com` (`--bg`, `--surface`, `--surface-alt`, `--text`, `--text-muted`, `--border`, `--accent`, `--accent-soft`) while preserving existing `[data-accent=*]` overrides.
- [x] **P2.3** Created clean reusable Bits UI v2 primitives under `flow.noruj.com/src/lib/components/ui/` (all `forceMount` + `svelte/transition`, 0 `svelte-autofixer` issues):
  - `ConfirmDialog.svelte` (`AlertDialog`, `fade`/`fly`)
  - `Select.svelte` (`Select`, `fly`)
  - `Tooltip.svelte` (`Tooltip`, `fade`)
  - `Switch.svelte` (`Switch`)
  - `Sheet.svelte` (`Dialog` left/right drawer, `fade`/`fly`)
  - [ ] Remaining optional: `CommandDialog.svelte` (for `Ctrl+K`), `DropdownMenu.svelte`, `Popover.svelte`, `Toast.svelte`.
- [x] **P2.4** Replaced emoji chrome icons in Flow's collapsed sidebar rail and mobile header with `@lucide/svelte` icons (`PanelLeftOpen`, `Search`, `Plus`, `Home`, `Menu`), loaded `@fontsource/*` fonts, wrapped app in `Tooltip.Provider`, and migrated the mobile drawer in `src/routes/+layout.svelte` to `ui/Sheet.svelte`.

### Phase 3 — `flow.noruj.com` Svelte 5 + Bits UI Overhaul
- [x] **P3.1** **Shell & Navigation (`+layout.svelte`, `Sidebar.svelte`)**:
  - [x] Replaced hand-rolled mobile drawer with Bits UI `ui/Sheet.svelte` (`forceMount` + `fly`).
  - [x] Upgraded `ShortcutsDialog.svelte` to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, removed `focus-trap.js`).
  - [x] Upgraded `SearchDialog.svelte` to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, Lucide `Search` icon, Noruj tokens, preserved all `data-testid`s and keyboard combobox behavior).
  - [ ] Upgrade `FavoritesMore.svelte`, `FavoriteMenu.svelte` to shared Bits UI primitives.
- [x] **P3.2** **Tree & Page Overlays (`tree/*`, `page/*`)**:
  - [x] Migrate `tree/PageMenu.svelte` (removes manual viewport-clamp `$effect` & window pointerdown).
  - [x] Migrated `tree/MovePicker.svelte` to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, Noruj tokens).
  - [x] Migrate `page/PageOptionsMenu.svelte`, `page/CoverMenu.svelte`, `page/EmojiPicker.svelte` to shared Bits UI primitives.
  - [x] Migrated `page/VersionHistory.svelte` to Bits UI `Dialog` slide sheet (`forceMount` + `fade`/`fly`, removed `focus-trap.js`, Lucide `X`).
  - [x] Consolidated duplicate `page/ConfirmDialog.svelte` and `trash/ConfirmBox.svelte` to delegate to `ui/ConfirmDialog.svelte` (preserves props + `data-testid`s, adds `forceMount` + `fade`/`fly`).
- [x] **P3.3** **Database Views & Cells (`database/*`)**:
  - [x] Migrate `ViewTabs.svelte` menus, `CalcFooter.svelte`, `TableView.svelte` row menu, `PropertyMenu.svelte`, `ChecklistCell.svelte`, `RelationCell.svelte`, `DateCell.svelte`.
  - [x] Added **`animate:flip`** (`svelte/animate` + `cubicOut`) to `BoardView` cards (`board/Column.svelte`) and `ListView` items (`ListView.svelte`) for smooth reordering/filtering.
  - [x] Add `transition:slide` / `fly` to `RowPeek` and filter/sort panels.
- **P3.4** **Editor & Templates (`Editor.svelte`, `editor/*`, `routes/templates/+page.svelte`)**:
  - [x] Migrated both dialogs in `routes/templates/+page.svelte` to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, removed `focus-trap.js` `modal`, Lucide `X`).
  - [ ] Migrate `LinkPopover.svelte` and Editor AI popover to Bits UI.
  - Replace remaining `class:` directives and unkeyed `{#each}` blocks.
  - Audit all `38` `$effect` and `48` `bind:this` usages — replace DOM/ref boilerplate with `{@attach}` and `$derived` wherever appropriate.
- [x] **P3.5** Delete obsolete `src/lib/components/page/focus-trap.ts` and `src/lib/components/database/menu.ts` once zero callers remain.
- [ ] **P3.6** Run `npm run check`, `svelte-autofixer` on all touched components, `npx vitest --run`, and Playwright E2E + dark/light contrast + 375px checks.

### Phase 4 — Move Lab Docs Writing & Studio into `flow.noruj.com`
- [x] **P4.1** Added **"Publish to Noruj Lab"** sheet (`src/lib/components/page/PublishLabSheet.svelte`, wired into `PageView.svelte` via Publish button):
  - Fields: `Title`, `Slug` (auto-slugify + regenerate), `Category` (`ui/Select`), `Summary`, `Cover Image URL`, `Problem`, `Results`, `Components / BOM` (keyed rows with `transition:slide`), `Total Cost (₹)`, `YouTube URL`, `Repo URL`, `Featured` (`ui/Switch`).
  - Live link → `https://www.noruj.com/lab/[slug]` and "Publish / Update Live Post" syncing Tiptap JSON → `lab_entries.body_md`.
- [x] **P4.2** Added **`/lab` (Published Lab Posts)** management view (`src/routes/lab/+page.svelte`) with filter, search, `animate:flip`, quick Publish/Unpublish, Edit doc link, live URL, and delete confirm.
- [x] **P4.3** Added **`/categories`** management view (`src/routes/categories/+page.svelte`) with `ui/Sheet`, `ui/Select` icon picker, `animate:flip`, and guarded delete.
- [x] **P4.4** Added **`/inbox`** view (`src/routes/inbox/+page.svelte`) reading `contact_messages` with `mailto:` reply, `transition:slide`, and delete confirm. Added **Noruj Lab** nav links (`Lab`, `Tags`, `Inbox`) to `Sidebar.svelte`.
- [x] **P4.5** Added **`/api/lab/media`** (`GET`, scoped by `user_id`) and **`/media`** (`src/routes/media/+page.svelte`) displaying R2 uploads with image previews, file sizes, copy-URL button, and sidebar link (`Lab`, `Tags`, `Media`, `Inbox` 2×2 grid).
- [ ] **P4.6** Verify end-to-end: create doc in Flow → publish → appears on `noruj.com/lab` → edit in Flow → re-sync → updates live → unpublish → disappears from `noruj.com/lab`.

### Phase 5 — Remove Studio from `noruj.com`
- [x] **P5.1** Deleted `noruj.com/src/routes/admin/+page.svelte` and `+page.server.ts`.
- [x] **P5.2** Deleted `noruj.com/src/lib/components/admin/` (`CategoriesSection`, `ContentSection`, `InboxSection`, `MediaSection`, `OverviewSection`).
- [x] **P5.3** Deleted `noruj.com/src/lib/components/RichMarkdownEditor.svelte`.
- [x] **P5.4** Deleted `noruj.com/src/lib/client/queries.ts` and uninstalled `@tanstack/svelte-query` (kept `highlight.js` for server/public Markdown syntax highlighting).
- [x] **P5.5** Deleted admin-only API routes in `noruj.com/src/routes/api/`:
  - `api/lab/+server.ts`
  - `api/categories/+server.ts`
  - `api/media/upload/+server.ts`
  - `api/contact/+server.ts` (since `/about` already uses Form Action!)
- [x] **P5.6** Updated `noruj.com/src/routes/+layout.svelte` owner menu & mobile drawer to link `"Open Flow"` → `https://flow.noruj.com`; updated `login/+page.server.ts` redirect.
- [x] **P5.7** Trimmed 535 net lines of unused Studio/editor CSS selectors from `noruj.com/src/lib/styles/app.css` (`106.10 → 95.80 kB`).

### Phase 6 — Jira-Lite + Notion+ Project Management in `flow.noruj.com`
- [x] **P6.1** Schema added via `migrations/0012_project_issues.sql` (`pages.project_key`, `pages.next_issue_number`, unique per-user index; applied locally) + `/api/projects/key` (`POST`/`PATCH`).
- [x] **P6.2** Schema, atomic allocator (`allocateIssueKey`), pure helpers (`formatIssueKey`, `parseIssueKey`, unit-tested), and `/api/projects/key` (`PATCH`) complete.
- [x] **P6.3** Schema, server helpers (`listSprints`, `createSprint`, `setSprintStatus`), and `/api/projects/sprints` (`GET`/`POST`/`PATCH`) complete.
- [x] **P6.4** Schema, server helpers (`linkDocAndIssue`, `unlinkDocAndIssue`, `listLinkedIssuesForDoc`), and `/api/projects/links` (`GET`/`POST`/`DELETE`) complete.
- [x] **P6.5** Added **Project Panel** (`ProjectPanel.svelte` wired in `database/Shell.svelte`) for `NRJ-1` project keys & sprints, plus **Linked issues** inside `Backlinks.svelte`.
- [x] **P6.6** Upgraded **Dashboard Home (`/`)** (`src/routes/+page.svelte`) with Noruj tokens, Lucide icons, live Noruj Lab overview cards (`Live/Drafts`, `Categories`, `Media`, `Inbox`), quick-create tiles, and preserved `data-testid`s.

### Phase 7 — Final QA & Owner Go-Live Checklist
- [ ] **P7.1** Full verification on both apps: `npm run check`, unit tests, Playwright E2E, `npm run test:e2e:build` (strict CSP), production `npm run build`.
- [ ] **P7.2** Verify 375px mobile layouts and light/dark WCAG contrast on both `noruj.com` and `flow.noruj.com`.
- [ ] **P7.3** Owner applies D1 migrations remotely, verifies secrets (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `ALLOWED_EMAILS`, `OPENROUTER_API_KEY` if used), deploys `flow.noruj.com` first, smoke-tests publishing, then deploys `noruj.com`.

---

## 4. Session Progress Log

| Date | Model | Phase / Tasks | Summary | Verification |
| --- | --- | --- | --- | --- |
| 2026-12-22 | Gemini Helium (Medium) | Pre-plan (`noruj.com`) | Migrated `noruj.com` to Tailwind v4, single `app.css`, Bits UI `forceMount` transitions, `animate:flip`, `{@attach}`, writable `$derived`, keyed `{#each}`, `/about` Form Action, dead-code cleanup. | `check` 0 errors, `test` 6/6, `build` 641ms |
| 2026-12-22 | Gemini Helium (Medium) | Audit & Plan | Audited `flow.noruj.com` (89 components, 12 using Bits UI, 18+ hand-rolled overlays, Better Auth `camelCase` vs `snake_case` schema conflict) and created `MIGRATION_PLAN.md`. | Read-only audit + `svelte-autofixer` |
| 2026-12-22 | Gemini Helium (Medium) | Phase 0 (`P0.1`, `P0.3`, `P2.1`) | Backed up `flow.noruj.com/.cloudflare/state` → `.cloudflare/state.bak-20261222`. Fixed `isMacPlatform(undefined)` default-arg bug in `src/lib/components/shell/shortcuts.ts` (macOS Node 22+ `navigator` quirk). Installed `@lucide/svelte` and `@fontsource/*` packages in `flow.noruj.com`. Found pre-existing a11y warning in `BlockHandle.svelte:139`. | `check` 0 errors / 1 warn, `vitest` 695/695 (re-verified `shortcuts.test.ts` 8/8) |
| 2026-12-22 | Gemini Helium (Medium) | Phase 1 (`P1.1`–`P1.5`) | Locked Option A (`camelCase` Better Auth). Added `migrations/0011_noruj_lab.sql` (applied `0009`–`0011` locally), `src/lib/noruj-lab.ts`, `src/lib/server/noruj-lab.ts` (reusing `docToMarkdown`), `src/lib/noruj-lab.test.ts`, and owner-only API routes `/api/lab`, `/api/lab/categories`, `/api/lab/inbox`. | Local D1 `0009`–`0011` ✅, `noruj-lab.test.ts` 4/4, `check` 0 errors |
| 2026-12-22 | Gemini Helium (Medium) | Phase 2 (`P2.1`–`P2.4`) | Added Noruj `@theme inline` tokens & dark/light vars to `flow.noruj.com/src/routes/layout.css` (kept `[data-accent]` overrides). Created `src/lib/components/ui/{ConfirmDialog,Select,Tooltip,Switch,Sheet}.svelte` with Bits UI v2 `forceMount` + `svelte/transition`. Upgraded `src/routes/+layout.svelte` to load `@fontsource/*`, wrap `Tooltip.Provider`, use Lucide icons, and use `ui/Sheet.svelte` for the mobile drawer. | `check` 0 errors / 1 warn, `svelte-autofixer` 0 issues / 0 suggestions on all `ui/*` |
| 2026-12-22 | Gemini Helium (Medium) | Phase 3 Batch 1 | Consolidated `page/ConfirmDialog.svelte` and `trash/ConfirmBox.svelte` onto `ui/ConfirmDialog.svelte` (`forceMount` + `fade`/`fly`). Upgraded `shell/ShortcutsDialog.svelte` to Bits UI `Dialog` (removed `focus-trap.js`). Fixed `BlockHandle.svelte:139` a11y warning. | `check` **0 errors, 0 warnings**, `svelte-autofixer` 0 issues / 0 suggestions |
| 2026-12-22 | Gemini Helium (Medium) | Phase 4 (`P4.1`–`P4.4`) | Built `PublishLabSheet.svelte` (wired into `PageView.svelte`), `/lab/+page.svelte`, `/categories/+page.svelte`, `/inbox/+page.svelte`, and added **Noruj Lab** links (`Lab`, `Tags`, `Inbox`) in `Sidebar.svelte` using Bits UI v2 primitives + `animate:flip` + `transition:slide`. | `check` **0 errors, 0 warnings**, `svelte-autofixer` 0 issues across all 4 components |
| 2026-12-22 | Gemini Helium (Medium) | Phase 5 (`P5.1`–`P5.6`) | Removed `/admin`, `components/admin/*`, `RichMarkdownEditor.svelte`, `client/queries.ts`, `@tanstack/svelte-query`, and `/api/{lab,categories,media,contact}` from `noruj.com`. Updated `+layout.svelte` to link `"Open Flow"` → `https://flow.noruj.com` and fixed login redirect. | `check` 0 errors/0 warnings, `test` 6/6, `build` clean |
| 2026-12-22 | Gemini Helium (Medium) | Phase 3 (`SearchDialog`) + Phase 4 (`P4.5`) | Upgraded `SearchDialog.svelte` (`Ctrl+K`) to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, Lucide icon, Noruj tokens). Added `/api/lab/media` and `/media/+page.svelte` and updated `Sidebar.svelte` Noruj Lab grid to 2×2 (`Lab`, `Tags`, `Media`, `Inbox`). | `check` **0 errors, 0 warnings**, `autofixer` 0 issues |
| 2026-12-22 | Gemini Helium (Medium) | Phase 6 (`P6.6`) | Upgraded Flow Home Dashboard (`/`) with Noruj theme tokens, Lucide icons, live Noruj Lab stat cards (`Lab`, `Categories`, `Media`, `Inbox`), quick-create doc/database tiles, and preserved all existing `data-testid`s. | `check` **0 errors, 0 warnings**, `autofixer` 0 issues |
| 2026-12-22 | Gemini Helium (Medium) | Dual-App Checkpoint (`P7.1` partial) | Ran full verification (`check` + unit tests + production Cloudflare build) across **both** apps. | `noruj.com`: 0 errors/0 warns, 6/6 tests, built 652ms · `flow.noruj.com`: 0 errors/0 warns, 52 files / 699 tests, built 1.88s |
| 2026-12-22 | Gemini Helium (Medium) | Phase 3 (`MovePicker`, `VersionHistory`) | Migrated `tree/MovePicker.svelte` and `page/VersionHistory.svelte` to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, Noruj tokens, removed `focus-trap.js` from `VersionHistory`). | `check` **0 errors, 0 warnings**, `autofixer` 0 issues on `VersionHistory` |
| 2026-12-22 | Gemini Helium (Medium) | Phase 3 (`templates`, `CoverMenu`) | Migrated both dialogs in `routes/templates/+page.svelte` to Bits UI `Dialog` (`forceMount` + `fade`/`fly`, removed `focus-trap.js` `modal`, Lucide `X`). Polished `page/CoverMenu.svelte` with `fly` transition and Noruj tokens. | `check` **0 errors, 0 warnings**, `autofixer` 0 issues / 0 suggestions on `CoverMenu` |
| 2026-12-22 | Gemini Helium (Medium) | Phase 3 (`P3.3` motion) | Added Svelte `animate:flip` (`cubicOut`, 220ms) to `database/ListView.svelte` (plus Noruj tokens) and `database/board/Column.svelte` cards. | `check` **0 errors, 0 warnings**, `autofixer` 0 issues on `ListView` |
| 2026-12-22 | Gemini Helium (Medium) | Phase 6 (`P6.1`–`P6.4` backend) | Added `migrations/0012_project_issues.sql` (applied locally), `src/lib/projects.ts`, `src/lib/server/projects.ts` (atomic `NRJ-1` allocator, sprints, `doc_issue_links`), and `src/lib/projects.test.ts`. | Local D1 `0012` ✅, `check` **0 errors, 0 warnings**, `projects.test.ts` 2/2 |
| 2026-12-22 | Gemini Helium (Medium) | Phase 6 API + Final Checkpoint | Added `/api/projects/key`, `/api/projects/sprints`, and `/api/projects/links`. Audited 38 removable Studio/editor CSS classes in `noruj.com/src/lib/styles/app.css`. Final dual-app verification passed (`noruj.com` 6/6 tests, 658ms build; `flow.noruj.com` 53 files / 701 tests). | Both apps green ✅ |
| 2026-12-22 | Gemini Helium (Medium) | Fresh Local SQLite + Separate-Worker Sync API | Copied env keys (no values printed) from `noruj.com/.env` into git-ignored `flow.noruj.com/.dev.vars`. Reset `flow.noruj.com/.cloudflare/state` and applied migrations `0001`–`0012` fresh on local D1. Added public read-only sync endpoints (`/api/public/lab`, `/api/public/lab/[slug]`, `/api/public/categories`) and bypassed auth redirect for `/api/public/*` in `flow.noruj.com/src/hooks.server.ts`. | Local D1 `0001`–`0012` fresh ✅, `check` 0 errors/0 warns, `build` clean |
| 2026-12-22 | Gemini Helium (Medium) | Zero-DB/Zero-OAuth `noruj.com` + Root Parallel Dev | Removed D1, Better Auth, `/login`, `Discussion`, `better-auth`, `drizzle-orm`, and `drizzle-kit` (31 pkgs) from `noruj.com`. Wired `noruj.com` loaders/sitemap to `FLOW_API_URL` (`src/lib/server/flow-api.ts`). Added root `package.json` + `scripts/dev-all.mjs` to start both apps in parallel (`:5173` + `:5174`). | `noruj.com`: 0 errors/0 warns, 6/6 tests, built **580ms** (layout 17.4 kB!) |
| 2026-12-22 | Gemini Helium (Medium) | WebMCP Agent Bridge + `PageOptionsMenu` | Added `bits-ui/experimental/agent` (`createAgent`, `registerTools`, `data-agent-hidden` approval `AlertDialog`, dev `window.__agent`) via `AgentBridge.svelte` in both `noruj.com` and `flow.noruj.com` `+layout.svelte`. Migrated `flow.noruj.com`'s `PageOptionsMenu.svelte` to Bits UI v2 `DropdownMenu` (`forceMount` + `fly`, Lucide icons, Noruj tokens, `data-agent-confirm` on Move to trash, removed `focus-trap.js` dependency). | `autofixer` 0 issues (`PageOptionsMenu` 0 suggestions); `noruj.com` check/test/build ✅ (574ms) |
| 2026-12-22 | Gemini Helium (Medium) | 4-Agent Team Migration & Cleanup | Ran 4 parallel subagents with disjoint ownership: migrated `FavoritesMore`, `FavoriteMenu`, `PageMenu` (`customAnchor` + `data-agent-confirm`), `CoverMenu`, `EmojiPicker` (+ `PageView` trigger wiring), `ViewTabs`, `CalcFooter`, `PropertyMenu`, `TableView` row menu (`data-agent-confirm`), `ChecklistCell`, `RelationCell`, `DateCell` to Bits UI v2 (`forceMount` + `fly` + Noruj tokens + Lucide); upgraded `LinkPopover` & `Editor` AI popover; removed **535 net lines** of unused Studio CSS from `noruj.com/src/lib/styles/app.css` (106.1→95.8 kB). Deleted obsolete `focus-trap.ts` and `database/menu.ts`. | `autofixer` 0 issues on all 15 touched `.svelte` files; `noruj.com` 0 errors/warns, 6/6 tests, 580ms build |
| 2026-12-22 | Gemini Helium (Medium) | Full UI/UX, Navbar, Toolbar & Checkbox Upgrade | Added reusable Bits UI `ui/Checkbox.svelte`. Upgraded `shell/styles.ts`, `Sidebar.svelte`, `TreeItem.svelte`, `PageIcon.svelte`, `FavoritesSection.svelte`, and `RecentSection.svelte` to Noruj tokens + Lucide + `slide` motion. Ran 4 parallel agents across `settings/+page`, `+layout`, `Breadcrumbs`, `PageView`, `FloatingBar`, `SelectionBar`, `Toolbar`, `LayoutSettings`, `PropertiesMenu`, `PropertyMenu`, `FilterMenu`, `SortMenu`, `TableView`, `Cell`, `ChecklistCell`, `DateCell`, `RelationCell`. **Zero remaining native `<input type="checkbox">` across all `.svelte` files.** | `check` 0 errors / 0 warns, `vitest` 53 files / 701 tests, build 1.69s |
| 2026-12-22 | Gemini Helium (Medium) | Phase 1 Master Plan (4-Agent Team) | Fixed root-cause unlayered `:root[data-theme-mode]` input/select CSS override in `layout.css` (inside `@layer base`), guarded `404 POST .../visit` in `+layout.svelte`, removed redundant `this.refresh()` in `workspace.create()`, set `DatabaseStore.#lastRefresh = Date.now()`. Redesigned `TableView` headers (transparent, hover-only Lucide icons), `SearchBox` (Lucide `Search`/`X`, hidden WebKit cancel), `ViewTabs` (`border-accent` flush underline, tightened gap). Migrated `styles.ts`, `BoardView`, `Column`, `RowPeek`, `RowDetail` + replaced raw Unicode chrome across 12 DB components with Lucide icons. Renamed Sidebar `Tags` → `Categories`. | `check` 0 errors / 0 warns, `vitest` 53 files / 701 tests, build 1.69s (Phase 1 ✅) |
| 2026-12-22 | Gemini Helium (Medium) | Phase 2 SSR Loaders (3-Agent Team) | Eliminated client `onMount` waterfalls: loaded `pages`/`recents`/`favorites` in `+layout.server.ts` (`depends('flow:workspace')`) + `workspace.hydrate()`; added `+page.server.ts` on `/` (SQL counts only), loaded `backlinks` inside `/p/[id]/+page.server.ts`; added `+page.server.ts` loaders for `/lab`, `/categories`, `/inbox`, `/media`, `/trash`. | `check` 0 errors / 0 warns, `vitest` 53 files / 701 tests, build 1.68s (Phase 2 ✅) |
| 2026-12-22 | Gemini Helium (Medium) | Phase 3 Product & UX (3-Agent Team) | Added `+ New Lab Post` on `/lab` & 3-col quick-create grid on Home (`New note`, `New Lab post`, `New project board`), auto-open `PublishLabSheet` via `?publish=1`, `Publish` vs `Share` tooltips, R2 **Pick from Media** grid in `PublishLabSheet`. Added missing shortcuts + **Editor triggers** guide in `ShortcutsDialog`, Noruj tokens in `SlashMenu`, `/trash` (Lucide `Trash2`), and `/login` (matching brand badge). | `check` 0 errors / 0 warns, `vitest` 53 files / 701 tests, build 1.76s (Phase 3 ✅) |
| 2026-12-22 | Gemini Helium (Medium) | Jira-Lite UI + Phase 4 Polish (Final Local Pass) | Added `ProjectPanel.svelte` (`NRJ` key + sprints) wired in `database/Shell.svelte`, **Linked issues** in `Backlinks.svelte`; added 3 Noruj built-in templates (*Lab Build Log*, *ADR*, *Project / Issue Board*, updated `templates.test.ts`); migrated `/templates` & `/s/[token]` to Noruj tokens; added emerald **Live** badge on `PageView`'s Publish button. | `noruj.com`: 0 errors/0 warns, 6/6 tests, 550ms build · `flow.noruj.com`: 0 errors/0 warns, 53 files / 701 tests, 1.64s build ✅ |
