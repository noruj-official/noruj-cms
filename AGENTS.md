# Noruj Monorepo — Master Agent Instructions

This is the single source of truth for **every AI coding agent and LLM** working in this monorepo (`noruj.com` + `flow.noruj.com`). Keep all shared rules, context pointers, and MCP configuration here at the repository root — do not duplicate agent rules inside sub-apps.

## Monorepo Architecture

| App | Path | Purpose | Dev Port |
| --- | --- | --- | --- |
| **Flow** | `flow.noruj.com/` | Owner-only workspace, Notion-like docs, Jira-lite issues/boards/calendar, and Lab Publisher | `5173` |
| **Site** | `noruj.com/` | Public lab & marketing site (`noruj.com`, `/lab`, `/lab/[slug]`, `/videos`, `/about`) | `5174` |

- **Shared backend direction:** Single Cloudflare D1 database (canonical schema & SQL migrations live in `flow.noruj.com/migrations/`), R2 media storage, and Better Auth (`camelCase` auth columns).
- **Persistent project plan:** Read and update [MIGRATION_PLAN.md](./MIGRATION_PLAN.md) when working on cross-app migration or architecture tasks.
- **Root commands:**
  - `npm run dev` — run both apps via `scripts/dev-all.mjs`
  - `npm run dev:flow` / `npm run dev:site` — run one app
  - `npm run check` — run `svelte-kit sync && svelte-check` in both apps
  - `npm run build` — build both apps

## Configured MCP & Skills (Use Maximum Context!)

1. **Svelte MCP Server** (`.mcp.json` → `npx -y @sveltejs/mcp`):
   - `list-sections` — discover available Svelte 5 & SvelteKit documentation sections.
   - `get-documentation` — fetch official up-to-date docs for any section before writing non-trivial Svelte/SvelteKit code.
   - `svelte-autofixer` — **REQUIRED** on every created or edited `.svelte` / `.svelte.ts` file; fix all reported issues and re-run until clean.
   - `playground-link` — generate shareable Svelte playground repros when helpful.
2. **Svelte Skills** (when installed in the agent environment):
   - `svelte-code-writer` — Svelte 5 documentation lookup and code analysis.
   - `svelte-core-bestpractices` — modern Svelte 5 reactivity, event handling, styling, and library integration.
3. **Bits UI v2 Context (`llms.txt`)**:
   - Local overview: [llms.txt](./llms.txt) and [docs/llm/bits-ui.md](./docs/llm/bits-ui.md).
   - Live root index: `https://bits-ui.com/llms.txt`
   - Full consolidated docs: `https://bits-ui.com/docs/llms.txt`
   - Per-component docs: `https://bits-ui.com/docs/components/<name>/llms.txt`
4. **Live Web Research Protocol**:
   - See [docs/llm/research-protocol.md](./docs/llm/research-protocol.md). Before relying on memory for Svelte 5, SvelteKit 3, Bits UI v2, Tailwind v4, Better Auth, Tiptap v3, or Cloudflare Workers/D1/R2 APIs, check the installed version in the app's `package.json`, fetch the latest official docs via MCP / `llms.txt` / web search, and verify locally.

## Hard Rules (Always Enforce)

1. **No remote mutations without explicit approval:** Never run `cf deploy`, `wrangler deploy`, remote D1 migrations, or push to Git unless the owner explicitly asks.
2. **Svelte 5 + SvelteKit 3 standards:**
   - Use runes (`$state`, `$derived`, `$effect` only when synchronizing with external systems, `$props`, `$bindable`).
   - Use `{@attach}` instead of `use:action` where applicable.
   - Use standard `class={[...]}` / clsx arrays, keyed `{#each items as item (item.id)}`, and `{#snippet}` instead of `<slot>`.
   - Avoid legacy Svelte 4 syntax (`export let`, `on:*`, `class:`, `svelte/store`).
   - Run `svelte-autofixer` on modified `.svelte` files.
3. **Bits UI v2 & Overlays:**
   - Always use Bits UI v2 components for dialogs, alert dialogs, popovers, dropdown menus, comboboxes, tooltips, tabs, and drawers.
   - For animated overlays, use `forceMount` + `{#snippet child({ props, open })}` + `svelte/transition` (`fade`/`fly`/`slide`).
   - Do not hand-roll `role="dialog"`, `role="menu"`, or custom focus traps.
4. **Tailwind v4 & Design Consistency:**
   - Prefer existing Noruj design tokens (warm editorial palette, `Inter Variable`, `Instrument Serif`, `JetBrains Mono`) and `@lucide/svelte` icons over ad-hoc colors or emojis.
5. **Security & CSP (`flow.noruj.com`):**
   - Preserve strict CSP (no inline `<script>` / `<style>`, no `{@html}` with untrusted data, explicit `img-src`).
   - Every `flow.noruj.com` SQL query must scope by `user_id` and keep tenant-isolation tests passing.
6. **Database Schema & Migrations:**
   - **Canonical migrations (`flow.noruj.com/migrations/`):** add sequential SQL migration files (e.g., `0013_*.sql`) and apply locally with `npm --prefix flow.noruj.com run db:migrate:local`.
   - **Legacy Drizzle files (`noruj.com/drizzle/`):** never manually edit existing files in `drizzle/` or `drizzle/meta/` (`_journal.json`, `*_snapshot.json`). If Drizzle is ever re-enabled, change the schema source and run `npm run db:generate` so snapshots stay in sync.
7. **Secrets:** Never commit `.env`, `.env.*` (except `.example`/`.test`), `.dev.vars`, or local `.cloudflare/state`.

## Verification Before Finishing

- Run `npm run check` (or the specific app's `check` script) after code changes.
- Run unit tests in `flow.noruj.com` when touching `flow.noruj.com`: `npm --prefix flow.noruj.com run test:unit -- --run`.
- Run `npm --prefix noruj.com run test` when touching `noruj.com`.
- Run `svelte-autofixer` via the Svelte MCP on any modified `.svelte` file.
