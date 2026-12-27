// Wipes the LOCAL simulated D1/R2 state and re-applies migrations. Never touches remote.
// The Cloudflare Vite plugin keeps local state in .cloudflare/state (not .wrangler/state), so migrations are applied there.
// STOP the dev server first (it holds the SQLite files open).
import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

export const LOCAL_STATE = '.cloudflare/state';

if (process.argv[1]?.endsWith('reset-local-db.mjs')) {
	rmSync(LOCAL_STATE, { recursive: true, force: true });
	rmSync('.wrangler/state', { recursive: true, force: true });
	const r = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', LOCAL_STATE], {
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});
	process.exit(r.status ?? 1);
}
