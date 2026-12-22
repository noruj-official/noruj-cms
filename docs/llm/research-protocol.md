# AI Research & Accuracy Protocol

Every AI model working in this monorepo (regardless of vendor or size) should follow this workflow to avoid stale API hallucinations and subtle bugs.

## 1. Check Installed Versions First

Never assume a package version. Inspect the target app's `package.json` before writing code:
- `flow.noruj.com/package.json`
- `noruj.com/package.json`

Key fast-moving dependencies in this repo:
- `svelte` (5.x), `@sveltejs/kit` (3.x), `vite` (8.x)
- `bits-ui` (2.x)
- `tailwindcss` (4.x), `@tailwindcss/vite`
- `better-auth` (1.7.x)
- `@tiptap/*` (3.x, in `flow.noruj.com`)
- `wrangler` (4.x), `@sveltejs/adapter-cloudflare` (10.x)

## 2. Fetch Authoritative Live Docs (Do Not Guess)

- **Svelte 5 / SvelteKit:** Call the `svelte` MCP tools (`list-sections` → `get-documentation`).
- **Bits UI v2:** Fetch `https://bits-ui.com/docs/components/<name>/llms.txt` (or `https://bits-ui.com/docs/llms.txt`).
- **Other libraries / Cloudflare APIs:** Use web search targeting official documentation (`developers.cloudflare.com`, `better-auth.com`, `tiptap.dev`, `tailwindcss.com`). Check release notes/breaking changes when using newer minor/major versions.

## 3. Keep Changes Scoped & Verified

1. Search the codebase before creating new helpers or components — reuse existing shared modules.
2. Make minimal, clean edits matching the repo's conventions.
3. Run `svelte-autofixer` on every touched `.svelte` file and fix every finding.
4. Run type/Svelte checks (`npm run check`) and relevant unit tests (`test:unit` / `test`).
5. Never claim a command or check passed without running it in the current session.
