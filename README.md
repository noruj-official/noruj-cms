# Noruj Monorepo

Unified repository for **Noruj**, combining both applications and centralized AI/LLM context into a single source of truth.

## Applications

| App | Directory | Description | Local Dev URL |
| --- | --- | --- | --- |
| **Flow** | [`flow.noruj.com/`](./flow.noruj.com) | Owner-only workspace, Notion-style docs, Jira-lite issues/boards/calendar, and Lab Publisher | `http://localhost:5173` |
| **Site** | [`noruj.com/`](./noruj.com) | Public lab & site (`noruj.com`, `/lab`, `/lab/[slug]`, `/videos`, `/about`) | `http://localhost:5174` |

See [`MIGRATION_PLAN.md`](./MIGRATION_PLAN.md) for the shared Cloudflare D1 / R2 / Better Auth architecture and migration status.

## Quick Start

```sh
# Install dependencies inside each app (if needed)
npm --prefix flow.noruj.com install
npm --prefix noruj.com install

# Run both apps together
npm run dev

# Or run one app
npm run dev:flow
npm run dev:site

# Type-check & Svelte-check both apps
npm run check

# Build both apps
npm run build
```

## Centralized AI / LLM Context

All agent instructions, MCP configuration, and documentation references live at the root so **any AI model or IDE** receives identical, up-to-date context without duplicating files inside each app:

- [`AGENTS.md`](./AGENTS.md) — Canonical master instructions, hard rules, stack, and verification workflow.
- [`CLAUDE.md`](./CLAUDE.md) — Pointer to `AGENTS.md` for Claude Code.
- [`GEMINI.md`](./GEMINI.md) — Pointer to `AGENTS.md` for Gemini CLI / Antigravity.
- [`.github/copilot-instructions.md`](./.github/copilot-instructions.md) — Pointer to `AGENTS.md` for GitHub Copilot.
- [`.mcp.json`](./.mcp.json) — Official Svelte MCP server (`@sveltejs/mcp`) for live docs & `svelte-autofixer`.
- [`docs/llm/bits-ui.md`](./docs/llm/bits-ui.md) — Bits UI v2 patterns and live `llms.txt` endpoints (plus [`llms.txt`](./llms.txt)).
- [`docs/llm/research-protocol.md`](./docs/llm/research-protocol.md) — Workflow for checking installed versions and fetching live docs via MCP / web search before coding.
- [`MIGRATION_PLAN.md`](./MIGRATION_PLAN.md) — Persistent cross-app architecture & progress tracker.

## Repository Notes

- **Database migrations:** Canonical SQL migrations live in [`flow.noruj.com/migrations/`](./flow.noruj.com/migrations).
- **Secrets:** `.env`, `.env.*` (except examples/tests), `.dev.vars`, and `.cloudflare/` are ignored at the root — never commit them.
- **Historical repos:** This monorepo merges the former standalone `noruj.com` and `flow.noruj.com` repositories into `noruj-official/noruj`.
