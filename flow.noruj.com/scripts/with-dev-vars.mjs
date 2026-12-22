// Runs a command with the contents of ./.dev.vars (git-ignored, LOCAL secrets only) exported as environment
// variables. Needed because adapter-cloudflare generates its worker config under .svelte-kit/cloudflare/, so
// Wrangler never finds a project-root .dev.vars; process env is the supported fallback for `secrets.required`.
//
// usage: node scripts/with-dev-vars.mjs <command> [args...]
import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const env = { ...process.env };
if (existsSync('.dev.vars')) {
	for (const line of readFileSync('.dev.vars', 'utf8').split(/\r?\n/)) {
		const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
		if (!m || line.trimStart().startsWith('#')) continue;
		// Real environment variables win over the file.
		env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, '$2');
	}
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
	console.error('usage: node scripts/with-dev-vars.mjs <command> [args...]');
	process.exit(2);
}
// Run Node-based tools through their JS entry point so no shell is involved (arguments are never re-parsed).
const entry = { vite: 'node_modules/vite/bin/vite.js' }[cmd];
if (!entry) {
	console.error(`with-dev-vars: unsupported command "${cmd}" (add its JS entry point to this script)`);
	process.exit(2);
}
const child = spawn(process.execPath, [entry, ...args], { stdio: 'inherit', env });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
