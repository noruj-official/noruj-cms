import { defineConfig } from '@playwright/test';

// Tests run against the real app in workerd (the Cloudflare Vite plugin) with LOCAL simulated D1 + R2 - the same
// runtime as production. The dev server must be on :5173 because BETTER_AUTH_URL is http://localhost:5173.
// TARGET=build runs the very same suite against the compiled production bundle (what gets deployed, including the
// Content-Security-Policy) instead of the dev server. Both use LOCAL simulated D1/R2 and local-only test config.
const fromBuild = process.env.TARGET === 'build';

export default defineConfig({
	testDir: 'tests',
	testMatch: '**/*.e2e.ts',
	globalSetup: './tests/global-setup.ts',
	fullyParallel: false,
	workers: 1,
	timeout: 30_000,
	use: { baseURL: 'http://localhost:5173' },
	webServer: {
		// Migrations first so a fresh clone (or a new migration) works without a manual step; they are idempotent.
		command: `npm run db:migrate:local && ${fromBuild ? 'npm run build:local && npm run preview' : 'npm run dev'} -- --port 5173 --strictPort`,
		url: 'http://localhost:5173/login',
		reuseExistingServer: true,
		timeout: 240_000
	}
});
