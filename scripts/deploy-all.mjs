import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const SITE_CONFIG_PATH = resolve(ROOT, 'site.config.json');
const DRY_RUN = process.argv.includes('--dry-run');

function loadSiteConfig() {
	if (!existsSync(SITE_CONFIG_PATH)) return {};
	try {
		return JSON.parse(readFileSync(SITE_CONFIG_PATH, 'utf8'));
	} catch {
		return {};
	}
}

const siteConfig = loadSiteConfig();
const CMS_DIR_NAME = siteConfig.cmsDir || 'apps/cms';
const WEB_DIR_NAME = siteConfig.webDir || 'apps/web';
const CMS_DIR = resolve(ROOT, CMS_DIR_NAME);
const WEB_DIR = resolve(ROOT, WEB_DIR_NAME);
const ROOT_ENV = resolve(ROOT, '.env');

const CMS_D1_NAME = process.env.CMS_D1_NAME || siteConfig.d1Name || 'noruj-cms';
const CMS_DOMAIN = (process.env.CMS_DOMAIN || siteConfig.cmsDomain || '').trim();
const SITE_DOMAIN = (process.env.SITE_DOMAIN || siteConfig.siteDomain || '').trim();
const CMS_URL = (process.env.CMS_URL || siteConfig.cmsUrl || (CMS_DOMAIN ? `https://${CMS_DOMAIN}` : 'http://localhost:5173')).replace(/\/+$/, '');
const SITE_URL = (process.env.SITE_URL || siteConfig.siteUrl || (SITE_DOMAIN ? `https://${SITE_DOMAIN}` : 'http://localhost:5174')).replace(/\/+$/, '');
const CMS_API_URL = (process.env.CMS_API_URL || CMS_URL).replace(/\/+$/, '');

const CMS_SECRET_KEYS = [
	'BETTER_AUTH_SECRET',
	'GOOGLE_CLIENT_ID',
	'GOOGLE_CLIENT_SECRET',
	'ALLOWED_EMAILS',
	'OPENROUTER_API_KEY'
];

const WEB_SECRET_KEYS = [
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

function parseJsonFromCf(stdout) {
	const text = (stdout ?? '').trim();
	const arrStart = text.indexOf('[');
	const objStart = text.indexOf('{');
	const start =
		arrStart >= 0 && objStart >= 0 ? Math.min(arrStart, objStart) : arrStart >= 0 ? arrStart : objStart;
	if (start < 0) throw new Error(`Could not parse JSON from cf output: ${text.slice(0, 200)}`);
	return JSON.parse(text.slice(start));
}

function ensureAuth() {
	console.log('1/5 Checking Cloudflare authentication (cf)...');
	if (DRY_RUN) {
		console.log('   [dry-run] Skipping live auth check');
		return;
	}
	const check = spawnSync('npx', ['cf', 'auth', 'whoami', '--json'], { cwd: WEB_DIR, stdio: 'pipe', encoding: 'utf8' });
	if (check.status !== 0) {
		console.error('Not logged in to Cloudflare. Run: npx cf auth login');
		process.exit(1);
	}
	try {
		const info = parseJsonFromCf(check.stdout);
		if (!info.authenticated) {
			console.error('Not logged in to Cloudflare. Run: npx cf auth login');
			process.exit(1);
		}
		console.log(`   Logged in as ${info.email ?? 'Cloudflare user'}`);
	} catch {}
}

function ensureD1(cmsVars) {
	console.log(`2/5 Checking D1 database '${CMS_D1_NAME}' (cf)...`);
	if (cmsVars.CMS_D1_ID && !cmsVars.CMS_D1_ID.startsWith('REPLACE_')) {
		console.log(`   Using configured CMS_D1_ID=${cmsVars.CMS_D1_ID}`);
		return cmsVars.CMS_D1_ID;
	}
	if (DRY_RUN) {
		console.log(`   [dry-run] Would look up or create D1 '${CMS_D1_NAME}' via cf`);
		return 'REPLACE_WITH_D1_DATABASE_ID';
	}
	const listOut = run(CMS_DIR, ['cf', 'd1', 'list', '--name', CMS_D1_NAME, '-q'], { stdio: 'pipe' });
	const list = parseJsonFromCf(listOut);
	let db = Array.isArray(list) ? list.find((d) => d.name === CMS_D1_NAME) : undefined;
	if (!db) {
		console.log(`   Creating D1 database '${CMS_D1_NAME}'...`);
		run(CMS_DIR, ['cf', 'd1', 'create', '--name', CMS_D1_NAME]);
		const afterOut = run(CMS_DIR, ['cf', 'd1', 'list', '--name', CMS_D1_NAME, '-q'], { stdio: 'pipe' });
		const after = parseJsonFromCf(afterOut);
		db = Array.isArray(after) ? after.find((d) => d.name === CMS_D1_NAME) : undefined;
	}
	if (!db?.uuid) throw new Error(`Could not resolve D1 UUID for '${CMS_D1_NAME}'`);
	console.log(`   Found D1 '${CMS_D1_NAME}' (${db.uuid})`);
	return db.uuid;
}

function deployCms(d1Id, cmsVars) {
	console.log(`3/5 Migrating D1 & deploying CMS (${CMS_URL})...`);
	const r2 = cmsVars.CMS_R2_BUCKET || siteConfig.r2Bucket;
	const hasR2 = Boolean(r2 && !r2.startsWith('REPLACE_'));
	if (!hasR2) {
		console.warn('   ⚠️  CMS_R2_BUCKET is not configured yet. Deploying CMS without R2 FILES binding.');
	}

	const tmpSecrets = resolve(CMS_DIR, '.env.deploy.tmp');
	try {
		run(CMS_DIR, ['cf', 'd1', 'migrations', 'apply', d1Id, '--dir', 'migrations']);

		const openRouterKey = cmsVars.OPENROUTER_API_KEY;
		const hasOpenRouterKey = Boolean(openRouterKey && !openRouterKey.startsWith('REPLACE_'));
		const adminEmail = (cmsVars.ADMIN_EMAIL || '').trim();
		const buildEnv = {
			CMS_DOMAIN,
			SITE_DOMAIN,
			CMS_URL,
			SITE_URL,
			CMS_D1_NAME,
			CMS_D1_ID: d1Id,
			...(hasR2 ? { CMS_R2_BUCKET: r2 } : {}),
			...(hasOpenRouterKey ? { OPENROUTER_API_KEY: openRouterKey } : {}),
			...(adminEmail ? { ADMIN_EMAIL: adminEmail } : {})
		};
		run(CMS_DIR, ['vite', 'build', '--mode', 'production'], { env: buildEnv });

		const count = writeFilteredSecrets(ROOT_ENV, CMS_SECRET_KEYS, tmpSecrets);
		console.log(`   Passing ${count} active CMS secrets.`);
		run(CMS_DIR, ['cf', 'deploy', '--secrets-file', tmpSecrets], { env: buildEnv });
	} finally {
		rmSync(tmpSecrets, { force: true });
	}
}

function deployWeb() {
	console.log(`4/5 Building & deploying public site (${SITE_URL}, CMS_API_URL=${CMS_API_URL})...`);
	const buildEnv = { CMS_DOMAIN, SITE_DOMAIN, CMS_API_URL };
	run(WEB_DIR, ['vite', 'build', '--mode', 'production'], { env: buildEnv });
	const tmpSecrets = resolve(WEB_DIR, '.env.deploy.tmp');
	try {
		const count = writeFilteredSecrets(ROOT_ENV, WEB_SECRET_KEYS, tmpSecrets);
		console.log(`   Passing ${count} active site secrets.`);
		run(WEB_DIR, ['cf', 'deploy', '--secrets-file', tmpSecrets], { env: buildEnv });
	} finally {
		rmSync(tmpSecrets, { force: true });
	}
}

try {
	console.log(DRY_RUN ? `=== DRY RUN: Noruj CMS Deploy (${CMS_URL} + ${SITE_URL}) ===` : `=== Deploying Noruj CMS (${CMS_URL} + ${SITE_URL}) ===`);

	if (!DRY_RUN && !existsSync(SITE_CONFIG_PATH)) {
		console.error('\nMissing site.config.json! Refusing to deploy with generic defaults.');
		console.error('Run `npm run setup` first (or create site.config.json from site.config.example.json)');
		console.error('so your existing worker names, domains, and URLs are not replaced by defaults.\n');
		process.exit(1);
	}
	if (!DRY_RUN && (CMS_URL.includes('localhost') || SITE_URL.includes('localhost') || CMS_API_URL.includes('localhost'))) {
		console.error(`\nRefusing to deploy with localhost URLs (CMS_URL=${CMS_URL}, SITE_URL=${SITE_URL}, CMS_API_URL=${CMS_API_URL}).`);
		console.error('Update site.config.json or run `npm run setup` with your real domains or *.workers.dev subdomain.\n');
		process.exit(1);
	}

	ensureAuth();
	const envVars = parseDotEnv(ROOT_ENV);
	const d1Id = ensureD1(envVars);
	deployCms(d1Id, envVars);
	deployWeb();
	console.log('\n5/5 Done! Both apps are ready.');
} catch (err) {
	console.error('\nDeploy failed:', err instanceof Error ? err.message : err);
	process.exit(1);
}
