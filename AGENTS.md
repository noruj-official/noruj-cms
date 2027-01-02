# Noruj CMS Monorepo - Master Agent Instructions

This is the single source of truth for **every AI coding agent and LLM** working in **Noruj CMS** (MIT License). Keep all shared rules, context pointers, and MCP configuration here at the repository root, do not duplicate agent rules inside sub-apps.

## Monorepo Architecture

| App / Package | Path | Purpose | Dev Port |
| --- | --- | --- | --- |
| **CMS / Workspace** | `apps/cms/` | Owner-only workspace, Notion-like docs, Jira-lite issues/boards/calendar, AI/RAG, and Lab Publisher | `5173` |
| **Public Website** | `apps/website/` | Zero-database public website reading published content over HTTP (`CMS_API_URL`) | `5174` |
| **Shared UI** | `packages/ui/` | Internal shared Tailwind v4 tokens, 6 templates, 6 accent themes, motion helpers, Bits UI v2 primitives (bundled by `create-noruj-cms`) | - |
| **MCP Server** | `packages/mcp/` | Internal unified MCP server (`#mcp`): OAuth 2.1 + PKCE, JSON-RPC 2.0 protocol, resources, prompts, and CMS tools | - |
| **CLI Scaffolder** | `packages/create-noruj-cms/` | Single published npm package (`npx create-noruj-cms`) that scaffolds custom-branded Noruj CMS repos | - |

- **Backend:** Single Cloudflare D1 database (canonical schema & SQL migrations live in `apps/cms/migrations/`), optional R2 media storage (`FILES`), Workers AI, and Better Auth (`camelCase` auth columns).
- **Config & Env:** Runtime branding, folder names (`cmsDir`, `websiteDir`), and deploy target (`workers-dev` or `custom-domain`) live in `site.config.json` (git-ignored; see `site.config.example.json`). All local and deploy environment variables are unified in a single root `.env` (git-ignored; see `.env.example`).
- **Root commands:**
  - `npm run dev` - run both apps via `scripts/dev-all.mjs`
  - `npm run dev:cms` / `npm run dev:website` - run one app
  - `npm run check` - run `svelte-kit sync && svelte-check` in both apps
  - `npm run build` - build both apps
  - `npm run setup` - interactive config wizard (custom domains or `*.workers.dev`)
  - `npm run deploy:dry-run` / `npm run deploy` - existing unified Cloudflare deploy pipeline
  - Workers Builds (`WORKERS_CI=1`) - standalone CMS only, using root `wrangler.jsonc`; no custom domain or personal website deployment.
  - `npm run build:cloudflare` / `npm run deploy:cloudflare:dry-run` - build and validate the standalone CMS package locally.

## Configured MCP & Skills

1. **Svelte MCP Server** (`.mcp.json` → `npx -y @sveltejs/mcp`):
   - `list-sections` - discover available Svelte 5 & SvelteKit documentation sections.
   - `get-documentation` - fetch official up-to-date docs before writing non-trivial Svelte/SvelteKit code.
   - `svelte-autofixer` - **REQUIRED** on every created or edited `.svelte` / `.svelte.ts` file; fix all reported issues and re-run until clean.
2. **Svelte Skills** (when installed in the agent environment):
   - `svelte-code-writer` - Svelte 5 documentation lookup and code analysis.
   - `svelte-core-bestpractices` - modern Svelte 5 reactivity, event handling, styling, and library integration.
3. **Bits UI v2 Context (`llms.txt`)**:
   - Local guide: [docs/llm/bits-ui.md](./docs/llm/bits-ui.md).
   - Live root index: `https://bits-ui.com/llms.txt`
   - Full consolidated docs: `https://bits-ui.com/docs/llms.txt`
4. **Live Web Research Protocol**:
   - See [docs/llm/research-protocol.md](./docs/llm/research-protocol.md).

## Hard Rules (Always Enforce)

1. **No hardcoded personal branding or account IDs:** Never hardcode domains, emails, worker names, or Cloudflare account IDs. Read from `site.config.json` / environment variables.
2. **No remote mutations without explicit approval:** Never run `cf deploy`, `wrangler deploy`, remote D1 migrations, `npm publish`, or push to Git unless the owner explicitly asks.
3. **Svelte 5 + SvelteKit 3 standards:**
   - Use runes (`$state`, `$derived`, `$effect` only for external sync, `$props`, `$bindable`).
   - Use `{@attach}` instead of `use:action` where applicable.
   - Use standard `class={[...]}` arrays, keyed `{#each items as item (item.id)}`, and `{#snippet}` instead of `<slot>`.
   - Avoid legacy Svelte 4 syntax (`export let`, `on:*`, `class:`, `svelte/store`).
   - Run `svelte-autofixer` on modified `.svelte` files.
4. **Bits UI v2 & Overlays:**
   - Always use Bits UI v2 components for dialogs, alert dialogs, popovers, dropdown menus, comboboxes, tooltips, tabs, and drawers.
   - Do not hand-roll `role="dialog"`, `role="menu"`, or custom focus traps.
5. **Tailwind v4 & Design Consistency:**
   - Prefer shared `@noruj-cms/ui` semantic tokens (`Inter Variable`, `Instrument Serif`, `JetBrains Mono`) and `@lucide/svelte` icons.
6. **Security & CSP:**
   - Preserve strict CSP (no untrusted `{@html}`, explicit `img-src`/`connect-src`).
   - Every `apps/cms/` SQL query must scope by `user_id` and keep tenant-isolation tests passing.
7. **Database Schema & Migrations:**
   - Add sequential SQL migration files in `apps/cms/migrations/` and apply locally with `npm --prefix apps/cms run db:migrate:local`.
8. **Secrets:** Never commit `.env`, `.env.*` (except `.example`/`.test`), `.dev.vars`, `site.config.json`, or local `.cloudflare/state`.

## Verification Before Finishing

- Run `npm run check` (or the specific app's `check` script) after code changes.
- Run unit tests when touching `apps/cms/`: `npm --prefix apps/cms run test:unit -- --run`.
- Run `npm --prefix apps/website run test` when touching `apps/website/`.
- Run `svelte-autofixer` via the Svelte MCP on any modified `.svelte` file.
