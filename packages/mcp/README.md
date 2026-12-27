# `@noruj-cms/mcp` — Noruj CMS MCP Server

Dedicated workspace package for the **Noruj CMS** Model Context Protocol (MCP) server, imported inside `apps/cms/` via the `#mcp` alias (same pattern as `@noruj-cms/ui` via `#ui`).

## Structure

```text
packages/mcp/
├── package.json         # @noruj-cms/mcp workspace package metadata & exports
├── README.md            # This guide
└── src/
    ├── index.ts         # Public barrel exports
    ├── protocol.ts      # JSON-RPC 2.0 MCP protocol router (initialize, tools/*, resources/*, prompts/*)
    ├── context.ts       # Server metadata, instructions, resources (noruj://*), and prompts
    ├── oauth.ts         # OAuth 2.1 + PKCE S256, DCR, token issuance/verification/revocation, discovery metadata
    ├── tools.ts         # Unified tool registry & handlers (site, page builder, lab, workspace, projects, utilities)
    └── mcp.test.ts      # Unit tests for owner allowlist & OAuth 2.1 helpers
```

## Wired Endpoints & Schema (in `apps/cms/`)

Because Cloudflare Workers routes and D1 migrations must live inside `apps/cms/`, those thin adapters stay in `apps/cms/` and import directly from `#mcp/*`:

- **Transport**: `apps/cms/src/routes/mcp/+server.ts` (`POST /mcp`)
- **OAuth Consent UI**: `apps/cms/src/routes/mcp/authorize/+page.server.ts` & `+page.svelte`
- **OAuth API**:
  - `apps/cms/src/routes/api/mcp/oauth/register/+server.ts` (Dynamic Client Registration)
  - `apps/cms/src/routes/api/mcp/oauth/token/+server.ts` (Code / Refresh exchange)
  - `apps/cms/src/routes/api/mcp/oauth/revoke/+server.ts` (Token revocation)
- **Discovery Metadata**:
  - `apps/cms/src/routes/.well-known/openid-configuration/+server.ts`
  - `apps/cms/src/routes/.well-known/oauth-authorization-server/+server.ts`
  - `apps/cms/src/routes/.well-known/oauth-protected-resource/+server.ts`
  - `apps/cms/src/routes/.well-known/oauth-protected-resource/mcp/+server.ts`
- **D1 Migration**: `apps/cms/migrations/0025_mcp_oauth.sql`

## How Alias Resolution Works

- `apps/cms/tsconfig.json` maps `#mcp` → `../../packages/mcp/src/index.ts`, `#mcp/*` → `../../packages/mcp/src/*`, and `#lib` / `#lib/*` → `./src/lib/*`.
- `apps/cms/vite.config.ts` registers matching `resolve.alias` entries, allows `packages/mcp/src` in `server.fs.allow`, and includes `../../packages/mcp/src/**/*.{test,spec}.{js,ts}` in Vitest.

## Common Workflows

- **Add a new MCP tool**: Add the tool definition and handler in `packages/mcp/src/tools.ts`, and document it in `SERVER_INSTRUCTIONS` in `packages/mcp/src/context.ts` if agents should know about it.
- **Type-check & sync**: `npm --prefix apps/cms run check`
- **Run unit tests**: `npm --prefix apps/cms run test:unit -- --run`
- **Build CMS worker**: `npm --prefix apps/cms run build`

## Manage access

Open **Settings → MCP** (`/settings#mcp`) to copy the server URL, review authorized clients, refresh usage totals or revoke a client's access. Authorization means at least one unexpired, unrevoked access or refresh token. It does not indicate a live network connection. Revocation applies to all sessions and pending codes for that client and the signed-in user.

Migration `0026_mcp_usage.sql` adds daily counters. Each authenticated POST to `/mcp` counts once, including batches and notifications. A batch with any error counts as one failed request. Discovery, failed authentication, OAuth exchanges and other HTTP methods are excluded. The 7-day and 30-day windows include the current UTC day. Tracking starts after deployment, with no backfill. At most 30 daily buckets are stored per user and client. The counters store no tool arguments, content or credentials.
