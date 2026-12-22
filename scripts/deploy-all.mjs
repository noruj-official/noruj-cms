import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const FLOW_DIR = resolve(ROOT, 'flow.noruj.com');
const SITE_DIR = resolve(ROOT, 'noruj.com');
const FLOW_ENV = resolve(FLOW_DIR, '.env.production');
const SITE_ENV = resolve(SITE_DIR, '.env.production');
const FLOW_D1_NAME = process.env.FLOW_D1_NAME || 'flow';
const ACCOUNT_ID = 'eb90c8072673f0be9cf5f37918100885';
const DRY_RUN = process.argv.includes('--dry-run');

const FLOW_SECRET_KEYS = [
	'BETTER_AUTH_SECRET',
	'GOOGLE_CLIENT_ID',
	'GOOGLE_CLIENT_SECRET',
	'ALLOWED_EMAILS',
	'OPENROUTER_API_KEY'
];

const SITE_SECRET_KEYS = [
	'PUBLIC_BASE_URL',
	'PUBLIC_TURNSTILE_SITE_KEY',
	'TURNSTILE_SECRET_KEY',
	'YOUTUBE_API_KEY'
];

function parseDotEnv(filePath) {
	if (!existsSync(filePath)) return {};
	const vars = {};
	for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const eq = trimmed.indexOf('=');
		if (eq <= 0) continue;
		const key = trimmed.slice(0, eq).trim();
		let value = trimmed.slice(eq + 1).trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		if (value !== '') vars[key] = value;
	}
	return vars;
}

function run(cwd, args, opts = {}) {
	if (DRY_RUN) {
		console.log(`   [dry-run] (${cwd.split('/').pop()}) npx ${args.join(' ')}`);
		return '';
	}
	const result = spawnSync('npx', args, {
		cwd,
		stdio: opts.stdio ?? 'inherit',
		input: opts.input,
		env: { ...process.env, ...opts.env },
		encoding: 'utf8'
	});
	if (result.status !== 0) {
		throw new Error(`Command failed in ${cwd}: npx ${args.join(' ')}`);
	}
	return result.stdout ?? '';
}

function writeFilteredSecrets(envPath, allowedKeys, outPath) {
	const vars = parseDotEnv(envPath);
	const lines = [];
	for (const key of allowedKeys) {
		const val = vars[key];
		if (val && !val.startsWith('REPLACE_')) lines.push(`${key}=${val}`);
	}
	writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
	return lines.length;
}

function ensureAuth() {
	console.log('1/5 Checking Cloudflare authentication...');
	const check = spawnSync('npx', ['wrangler', 'whoami', '--json'], { cwd: SITE_DIR, stdio: 'pipe', encoding: 'utf8' });
	if (check.status !== 0) {
		console.error('Not logged in to Cloudflare. Run: npx wrangler login');
		process.exit(1);
	}
	try {
		const info = JSON.parse(check.stdout);
		console.log(`   Logged in as ${info.email ?? 'Cloudflare user'}`);
	} catch {}
}

function ensureFlowD1(flowVars) {
	console.log(`2/5 Checking Flow D1 database '${FLOW_D1_NAME}'...`);
	if (flowVars.FLOW_D1_ID && !flowVars.FLOW_D1_ID.startsWith('REPLACE_')) {
		console.log(`   Using configured FLOW_D1_ID=${flowVars.FLOW_D1_ID}`);
		return flowVars.FLOW_D1_ID;
	}
	if (DRY_RUN) {
		console.log(`   [dry-run] Would look up or create D1 '${FLOW_D1_NAME}' (never touches legacy 'noruj-lab')`);
		return 'REPLACE_WITH_D1_DATABASE_ID';
	}
	const listOut = run(FLOW_DIR, ['wrangler', 'd1', 'list', '--json'], { stdio: 'pipe' });
	const list = JSON.parse(listOut);
	let db = Array.isArray(list) ? list.find((d) => d.name === FLOW_D1_NAME) : undefined;
	if (!db) {
		console.log(`   Creating D1 database '${FLOW_D1_NAME}'...`);
		run(FLOW_DIR, ['wrangler', 'd1', 'create', FLOW_D1_NAME]);
		const afterOut = run(FLOW_DIR, ['wrangler', 'd1', 'list', '--json'], { stdio: 'pipe' });
		const after = JSON.parse(afterOut);
		db = Array.isArray(after) ? after.find((d) => d.name === FLOW_D1_NAME) : undefined;
	}
	if (!db?.uuid) throw new Error(`Could not resolve D1 UUID for '${FLOW_D1_NAME}'`);
	console.log(`   Found D1 '${FLOW_D1_NAME}' (${db.uuid})`);
	return db.uuid;
}

function deployFlow(d1Id, flowVars) {
	console.log('3/5 Migrating D1 & deploying flow.noruj.com...');
	const r2 = flowVars.FLOW_R2_BUCKET;
	const hasR2 = Boolean(r2 && !r2.startsWith('REPLACE_'));
	if (!hasR2) {
		console.warn('   ⚠️  FLOW_R2_BUCKET is not configured yet (placeholder). Deploying Flow WITHOUT R2 FILES binding.');
	}

	const tmpWrangler = resolve(FLOW_DIR, 'wrangler.deploy.tmp.jsonc');
	const tmpSecrets = resolve(FLOW_DIR, '.env.deploy.tmp');
	try {
		if (!DRY_RUN) {
			writeFileSync(
				tmpWrangler,
				JSON.stringify(
					{
						name: 'flow',
						account_id: ACCOUNT_ID,
						compatibility_date: '2026-12-01',
						compatibility_flags: ['nodejs_compat'],
						d1_databases: [
							{
								binding: 'DB',
								database_name: FLOW_D1_NAME,
								database_id: d1Id,
								migrations_dir: 'migrations'
							}
						]
					},
					null,
					2
				),
				'utf8'
			);
		}
		run(FLOW_DIR, ['wrangler', 'd1', 'migrations', 'apply', FLOW_D1_NAME, '--remote', '--config', 'wrangler.deploy.tmp.jsonc'], {
			input: 'y\n',
			stdio: ['pipe', 'inherit', 'inherit']
		});

		const openRouterKey = flowVars.OPENROUTER_API_KEY;
		const hasOpenRouterKey = Boolean(openRouterKey && !openRouterKey.startsWith('REPLACE_'));
		const buildEnv = {
			FLOW_D1_NAME,
			FLOW_D1_ID: d1Id,
			...(hasR2 ? { FLOW_R2_BUCKET: r2 } : {}),
			...(hasOpenRouterKey ? { OPENROUTER_API_KEY: openRouterKey } : {})
		};
		run(FLOW_DIR, ['vite', 'build', '--mode', 'production'], { env: buildEnv });

		const count = writeFilteredSecrets(FLOW_ENV, FLOW_SECRET_KEYS, tmpSecrets);
		console.log(`   Passing ${count} active Flow secrets (excluding placeholder/resource vars).`);
		run(FLOW_DIR, ['cf', 'deploy', '--secrets-file', tmpSecrets], { env: buildEnv });
	} finally {
		rmSync(tmpWrangler, { force: true });
		rmSync(tmpSecrets, { force: true });
	}
}

function deploySite() {
	console.log('4/5 Building & deploying noruj.com (zero-DB, FLOW_API_URL=https://flow.noruj.com)...');
	run(SITE_DIR, ['vite', 'build', '--mode', 'production']);
	const tmpSecrets = resolve(SITE_DIR, '.env.deploy.tmp');
	try {
		const count = writeFilteredSecrets(SITE_ENV, SITE_SECRET_KEYS, tmpSecrets);
		console.log(`   Passing ${count} active Site secrets (dropping legacy D1/OAuth/ImageKit keys).`);
		run(SITE_DIR, ['cf', 'deploy', '--secrets-file', tmpSecrets]);
	} finally {
		rmSync(tmpSecrets, { force: true });
	}
}

try {
	console.log(DRY_RUN ? '=== DRY RUN: Dual-App Deploy ===' : '=== Deploying flow.noruj.com + noruj.com ===');
	ensureAuth();
	const flowVars = parseDotEnv(FLOW_ENV);
	const d1Id = ensureFlowD1(flowVars);
	deployFlow(d1Id, flowVars);
	deploySite();
	console.log('\n5/5 Done! Both apps are ready.');
} catch (err) {
	console.error('\nDeploy failed:', err instanceof Error ? err.message : err);
	process.exit(1);
}
