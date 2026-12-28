# Noruj CMS

**Noruj CMS** (by [noruj.com](https://noruj.com)) is an open-source, edge-native **Personal Workspace, Project Manager, Headless CMS & Public Website** built on **Svelte 5, SvelteKit, Tailwind v4, Bits UI v2, and Cloudflare Workers**.

Track what you're learning or building privately — docs, Kanban boards, tables, calendars, sprints, and AI/RAG — and publish straight to a blazing-fast zero-database public site with your own branding.

## Quick Start (npm CLI)

```sh
npx create-noruj-cms@latest my-project
cd my-project
npm --prefix apps/cms run db:migrate:local
cp .env.example .env
npm run dev
```

Or run non-interactively with your own folder names and domain-free `*.workers.dev` hosting:

```sh
npx create-noruj-cms@latest my-project \
  --site-name "My Lab" \
  --app-name "My Studio" \
  --cms-dir studio \
  --website-dir site \
  --workers-dev \
  --subdomain myname \
  --owner-email you@example.com \
  --yes
```

## Monorepo Layout

| Directory | Purpose | Local Dev |
| --- | --- | --- |
| [`apps/cms/`](./apps/cms) | Owner-only workspace, Tiptap v3 docs, Jira-lite databases/sprints, AI/RAG, media library (R2), dynamic site routes & theme studio | `http://localhost:5173` |
| [`apps/website/`](./apps/website) | Zero-database public website reading `/api/public/*` from `CMS_API_URL` | `http://localhost:5174` |
| [`packages/mcp/`](./packages/mcp) | Internal unified MCP server (`#mcp`) with OAuth 2.1 + PKCE, resources, prompts, and CMS tools | — |
| [`packages/ui/`](./packages/ui) | Internal shared design system (6 templates, 6 accent themes, Bits UI v2 primitives) — bundled directly into every scaffold | — |
| [`packages/create-noruj-cms/`](./packages/create-noruj-cms) | The single published npm package (`npx create-noruj-cms`) | — |
| [`scripts/`](./scripts) | Parallel dev runner, interactive setup wizard, and unified Cloudflare deploy pipeline | — |

## Commands (From Repo Root)

```sh
npm run install:all     # install dependencies in apps/cms/ and apps/website/
npm run setup           # interactive setup wizard (writes site.config.json & root .env)
npm run dev             # run both apps together
npm run check           # svelte-kit sync + svelte-check in both apps
npm run build           # build both apps
npm run deploy:dry-run  # preview Cloudflare deployment steps
npm run deploy          # migrate D1 & deploy both Workers
```

## Documentation & Community

- [Self-Hosting Guide](./docs/self-hosting.md) — custom domains & `*.workers.dev` setup
- [Contributing](./CONTRIBUTING.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Security Policy](./SECURITY.md)
- [Agent & MCP Instructions](./AGENTS.md) (`CLAUDE.md`, `GEMINI.md`, `.mcp.json`)
- [GitHub Repository](https://github.com/noruj-official/noruj-cms)

## License

MIT © 2026 Shaik Noor ([noruj.com](https://noruj.com)) — see [`LICENSE`](./LICENSE).
