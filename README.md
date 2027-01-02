# Noruj CMS

**Noruj CMS** is an open-source, edge-native **Personal Workspace, Project Manager, Headless CMS & Public Website** built on **Svelte 5, SvelteKit, Tailwind v4, Bits UI v2, and Cloudflare Workers**.

Track what you're learning or building privately - docs, Kanban boards, tables, calendars, sprints, and AI/RAG - and publish straight to a blazing-fast zero-database public site with your own branding.

## Deploy Noruj CMS to Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fnoruj-official%2Fnoruj-cms)

**No custom domain required.** This button deploys the standalone CMS/workspace Worker, not a personal website. It uses Cloudflare's native deployment flow to create a copy of this repository in your GitHub/GitLab account, provision D1 and R2 bindings, build the CMS, apply its database migrations, and serve it at `https://<worker>.<account-subdomain>.workers.dev`.

1. Sign in to Cloudflare and connect a Git provider. Select your account and accept or customize the suggested resource names.
2. Enable a workers.dev subdomain if your account has never deployed a Worker, and enable R2 if Cloudflare requests it. Review the applicable Cloudflare limits and costs.
3. Provide a random `BETTER_AUTH_SECRET` (generate using `openssl rand -hex 32`) and your exact owner email in `ALLOWED_EMAILS`. Supply your own Google OAuth client ID and secret when available. Never use the example placeholders as secrets.
4. Keep the proposed build command `npm run build` and deployment command `npm run deploy`. Workers Builds selects the CMS-only pipeline automatically; the existing manual two-Worker commands still work locally.
5. Open your generated workers.dev URL after deployment. For the first CMS login, configure an OAuth web client in [Google Cloud](https://console.cloud.google.com/apis/credentials), add the generated URL's `/api/auth/callback/google` as an authorized redirect URI, and place `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Worker runtime secrets if not already provided. Sign in with your allow-listed Google account.

**Cloudflare authentication authorizes deployment, not CMS sign-in.** The CMS intentionally retains strict Google OAuth/owner allow-list authentication. Google OAuth callback registration is a one-time provider requirement, even on workers.dev. No DNS entries, domain purchases, or custom-domain routes are needed. If the Cloudflare account is new, it may require initial account resource activation. The button does not deploy a second Worker; creators may optionally self-host the generic public website frontend later.

Cloudflare's official [Deploy button guide](https://developers.cloudflare.com/workers/platform/deploy-buttons/) describes repository cloning, resource provisioning, secret prompts and monorepo limitations. See also [self-hosting](./docs/self-hosting.md) for traditional custom-domain deployments.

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
| [`packages/mcp/`](./packages/mcp) | Internal unified MCP server (`#mcp`) with OAuth 2.1 + PKCE, resources, prompts, and CMS tools | - |
| [`packages/ui/`](./packages/ui) | Internal shared design system (6 templates, 6 accent themes, Bits UI v2 primitives) - bundled directly into every scaffold | - |
| [`packages/create-noruj-cms/`](./packages/create-noruj-cms) | The single published npm package (`npx create-noruj-cms`) | - |
| [`scripts/`](./scripts) | Parallel dev runner, interactive setup wizard, and unified Cloudflare deploy pipeline | - |

## Commands (From Repo Root)

```sh
npm run install:all     # install dependencies in apps/cms/ and apps/website/
npm run setup           # interactive setup wizard (writes site.config.json & root .env)
npm run dev             # run both apps together
npm run check           # svelte-kit sync + svelte-check in both apps
npm run build           # build both apps
npm run deploy:dry-run  # preview Cloudflare deployment steps
npm run deploy          # migrate D1 & deploy both Workers
npm run deploy:cms      # update existing CMS Worker only (without touching public website)
```

## Documentation & Community

- [Self-Hosting Guide](./docs/self-hosting.md) - custom domains & `*.workers.dev` setup
- [Contributing](./CONTRIBUTING.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Security Policy](./SECURITY.md)
- [Agent & MCP Instructions](./AGENTS.md) (`CLAUDE.md`, `GEMINI.md`, `.mcp.json`)
- [GitHub Repository](https://github.com/noruj-official/noruj-cms)

## License

MIT © 2026 Shaik Noor - see [`LICENSE`](./LICENSE).
