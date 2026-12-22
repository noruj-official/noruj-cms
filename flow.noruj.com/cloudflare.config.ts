import { bindings, defineConfig } from 'cf/config';

/**
 * Runtime configuration for the Worker (used by `vite dev`, `vite preview`, the build, and deploys).
 * `wrangler.jsonc` only exists for Wrangler CLI tasks (D1 migrations, secrets) — keep its D1/R2 names in sync.
 *
 * - default mode  = local development & tests: simulated D1/R2 on disk, throwaway test values.
 * - "production"  = flow.noruj.com. Secrets are NEVER stored in this file: set them via
 *                   `flow.noruj.com/.env.production` (used by `npm run deploy` at repo root)
 *                   or `wrangler secret put <NAME>`.
 *
 * R2 placeholder: once R2 is enabled in Cloudflare Dashboard and a bucket is created,
 * set `FLOW_R2_BUCKET=flow-files` in your deploy env (or `.env.production`) so FILES binds automatically.
 */
const ACCOUNT_ID = 'eb90c8072673f0be9cf5f37918100885';
const PROD_D1_NAME = process.env.FLOW_D1_NAME || 'flow';
const PROD_D1_ID = process.env.FLOW_D1_ID || 'REPLACE_WITH_D1_DATABASE_ID';
const PROD_R2_BUCKET = process.env.FLOW_R2_BUCKET;
const hasR2Bucket = Boolean(PROD_R2_BUCKET && !PROD_R2_BUCKET.startsWith('REPLACE_'));
const hasOpenRouterKey = Boolean(
	process.env.OPENROUTER_API_KEY && !process.env.OPENROUTER_API_KEY.startsWith('REPLACE_')
);

const worker = {
	name: 'flow',
	compatibilityDate: '2026-12-01',
	compatibilityFlags: ['nodejs_compat']
};

export default defineConfig((ctx) => {
	if (ctx.mode === 'production') {
		return {
			accountId: ACCOUNT_ID,
			worker: {
				...worker,
				domains: ['flow.noruj.com'],
				env: {
					BETTER_AUTH_URL: bindings.text('https://flow.noruj.com'),
					APP_NAME: bindings.text('Flow'),
					DB: bindings.d1({ name: PROD_D1_NAME, id: PROD_D1_ID }),
					...(hasR2Bucket ? { FILES: bindings.r2({ name: PROD_R2_BUCKET! }) } : {}),
					// Secrets (set out-of-band or via .env.production):
					BETTER_AUTH_SECRET: bindings.secret(),
					GOOGLE_CLIENT_ID: bindings.secret(),
					GOOGLE_CLIENT_SECRET: bindings.secret(),
					ALLOWED_EMAILS: bindings.secret(),
					// Optional AI (Settings → AI):
					...(hasOpenRouterKey ? { OPENROUTER_API_KEY: bindings.secret() } : {}),
					AI: bindings.ai()
				}
			}
		};
	}

	return {
		accountId: ACCOUNT_ID,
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
