import { bindings, defineConfig } from 'cf/config';

/**
 * Runtime configuration for the Worker (used by `vite dev`, `vite preview`, the build, and deploys).
 * `wrangler.jsonc` only exists for Wrangler CLI tasks (D1 migrations, secrets) — keep its D1/R2 names in sync.
 *
 * - default mode  = local development & tests: simulated D1/R2 on disk, throwaway test values.
 * - "production"  = flow.noruj.com. Secrets are NEVER stored in this file: set them with
 *                   `wrangler secret put <NAME>` (see DEPLOY.md).
 */
const worker = {
	name: 'flow',
	compatibilityDate: '2026-12-01',
	compatibilityFlags: ['nodejs_compat']
};

export default defineConfig((ctx) => {
	if (ctx.mode === 'production') {
		return {
			worker: {
				...worker,
				domains: ['flow.noruj.com'],
				env: {
					BETTER_AUTH_URL: bindings.text('https://flow.noruj.com'),
					APP_NAME: bindings.text('Flow'),
					DB: bindings.d1({ name: 'flow', id: 'REPLACE_WITH_D1_DATABASE_ID' }),
					FILES: bindings.r2({ name: 'flow-files' }),
					// Secrets (set out-of-band):
					BETTER_AUTH_SECRET: bindings.secret(),
					GOOGLE_CLIENT_ID: bindings.secret(),
					GOOGLE_CLIENT_SECRET: bindings.secret(),
					ALLOWED_EMAILS: bindings.secret(),
					// Optional AI (Settings → AI). Nothing leaves the app unless a provider is chosen there.
					// OpenRouter reads this secret server-side only; Workers AI uses the `AI` binding below.
					OPENROUTER_API_KEY: bindings.secret(),
					AI: bindings.ai()
				}
			}
		};
	}

	return {
		worker: {
			...worker,
			env: {
				BETTER_AUTH_URL: bindings.text('http://localhost:5173'),
				APP_NAME: bindings.text('Flow'),
				// Local-only test switches. DEV_AUTH additionally requires a localhost BETTER_AUTH_URL (see auth.ts).
				DEV_AUTH: bindings.text('1'),
				ALLOWED_EMAILS: bindings.text('me@example.test,other@example.test'),
				DB: bindings.d1({ name: 'flow-local', id: '00000000-0000-0000-0000-000000000000' }),
				FILES: bindings.r2({ name: 'flow-files-local' }),
				// Provided by .dev.vars (git-ignored):
				BETTER_AUTH_SECRET: bindings.secret(),
				GOOGLE_CLIENT_ID: bindings.secret(),
				GOOGLE_CLIENT_SECRET: bindings.secret()
			}
		}
	};
});
