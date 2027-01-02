import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import { resolveSiteDomains } from '../packages/ui/src/site-domains.ts';

const ROOT = process.cwd();
const SITE_CONFIG_PATH = resolve(ROOT, 'site.config.json');
const DRY_RUN = process.argv.includes('--dry-run');
const CMS_ONLY = process.argv.includes('--cms-only');

function loadSiteConfig() {
	if (!existsSync(SITE_CONFIG_PATH)) return {};
	try {
		return JSON.parse(readFileSync(SITE_CONFIG_PATH, 'utf8'));
	} catch {
		throw new Error('Invalid site.config.json. Run npm run setup to repair deployment configuration.');
	}
}

const siteConfig = loadSiteConfig();
const CMS_DIR_NAME = siteConfig.cmsDir || 'apps/cms';
const WEBSITE_DIR_NAME = siteConfig.websiteDir || siteConfig.webDir || 'apps/website';
const CMS_DIR = resolve(ROOT, CMS_DIR_NAME);
const WEBSITE_DIR = resolve(ROOT, WEBSITE_DIR_NAME);
const ROOT_ENV = resolve(ROOT, '.env');

// Read one snapshot per invocation. Never load app-local dotenv files or pass
// the entire root environment to either Worker.
const rootEnv = existsSync(ROOT_ENV) ? parseEnv(readFileSync(ROOT_ENV, 'utf8')) : {};
const configured = (value) => value?.trim() && !value.trim().startsWith('REPLACE_');
const vars = Object.fromEntries(Object.entries(rootEnv).filter(([, value]) => configured(value)));

function deploymentUrl(key, fallback) {
	// Local URLs in the shared .env.example are dev defaults. Prefer configured
	// production origins in that case, but preserve explicit shell overrides.
	const fileValue = vars[key];
	const value = process.env[key] || (fileValue && !isLocal(fileValue) ? fileValue : fallback);
	if (!URL.canParse(value)) throw new Error(`Invalid ${key}. Expected an HTTP(S) URL.`);
	const url = new URL(value);
	if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
		throw new Error(`Invalid ${key}. Use a URL without credentials, query or fragment.`);
	}
	return url.href.replace(/\/+$/, '');
}

function isLocal(value) {
	return URL.canParse(value) && /^(localhost|127\..*|0\.0\.0\.0|\[::1\])$/i.test(new URL(value).hostname);
}

const CMS_D1_NAME = process.env.CMS_D1_NAME || vars.CMS_D1_NAME || siteConfig.d1Name || 'noruj-cms';
const CMS_DOMAIN = (process.env.CMS_DOMAIN || vars.CMS_DOMAIN || siteConfig.cmsDomain || '').trim();
const SITE_DOMAIN = (process.env.SITE_DOMAIN || vars.SITE_DOMAIN || siteConfig.siteDomain || '').trim();
const RAW_SITE_ALIAS_DOMAINS = process.env.SITE_ALIAS_DOMAINS ?? vars.SITE_ALIAS_DOMAINS ?? siteConfig.siteAliasDomains;
const SITE_DOMAINS = resolveSiteDomains({
	siteDomain: SITE_DOMAIN,
	siteAliasDomains: RAW_SITE_ALIAS_DOMAINS,
	cmsDomain: CMS_DOMAIN
});
const SITE_ALIAS_DOMAINS = SITE_DOMAINS.aliases.join(',');
const CMS_URL = deploymentUrl('CMS_URL', siteConfig.cmsUrl || (CMS_DOMAIN ? `https://${CMS_DOMAIN}` : 'http://localhost:5173'));
const SITE_URL = deploymentUrl('SITE_URL', siteConfig.siteUrl || (SITE_DOMAIN ? `https://${SITE_DOMAIN}` : 'http://localhost:5174'));
const CMS_API_URL = deploymentUrl('CMS_API_URL', CMS_URL);
const PUBLIC_BASE_URL = deploymentUrl('PUBLIC_BASE_URL', SITE_URL);

const REQUIRED_CMS_SECRETS = ['BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ALLOWED_EMAILS'];
function selectSecrets(keys) {
	return Object.fromEntries(keys.filter((key) => vars[key] && !vars[key].startsWith('REPLACE_')).map((key) => [key, vars[key]]));
}
const cmsSecrets = selectSecrets([...REQUIRED_CMS_SECRETS, 'ADMIN_EMAIL', 'OPENROUTER_API_KEY', 'YOUTUBE_API_KEY', 'TURNSTILE_SECRET_KEY', 'INTEGRATION_VAULT_KEY']);
const websiteSecrets = {
	PUBLIC_BASE_URL,
	...selectSecrets(['PUBLIC_TURNSTILE_SITE_KEY'])
};

function validateEnv() {
	const missing = REQUIRED_CMS_SECRETS.filter((key) => !cmsSecrets[key]);
	if (missing.length) throw new Error(`Missing required root .env values: ${missing.join(', ')}`);
	const owners = cmsSecrets.ALLOWED_EMAILS.split(',').map((email) => email.trim().toLowerCase());
	if (cmsSecrets.ADMIN_EMAIL && !owners.includes(cmsSecrets.ADMIN_EMAIL.trim().toLowerCase())) {
		throw new Error('Root .env ADMIN_EMAIL must be listed in ALLOWED_EMAILS for MCP authorization.');
	}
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
		const detail = (result.stderr || result.stdout || '').trim();
		throw new Error(
			`Command failed in ${cwd}: npx ${args.join(' ')}${detail ? `\n${detail}` : ''}`
		);
	}
	return result.stdout ?? '';
}

function deployWorker(cwd, secrets, buildEnv) {
	console.log(`   Syncing root .env keys: ${Object.keys(secrets).join(', ')}`);
	run(cwd, ['vite', 'build', '--mode', 'production'], { env: buildEnv });
	// cf expands dollar signs and inherited variables in dotenv files. JSON
	// preserves the exact values, including quotes, hashes and dollar signs.
	const dir = DRY_RUN ? undefined : mkdtempSync(resolve(tmpdir(), 'noruj-deploy-'));
	const file = dir ? resolve(dir, 'secrets.json') : '<private-temp>/secrets.json';
	try {
		if (dir) writeFileSync(file, JSON.stringify(secrets), { mode: 0o600, flag: 'wx' });
		run(cwd, ['cf', 'deploy', '--secrets-file', file], { env: buildEnv });
	} finally {
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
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
	const check = spawnSync('npx', ['cf', 'auth', 'whoami', '--json'], { cwd: CMS_ONLY ? CMS_DIR : WEBSITE_DIR, stdio: 'pipe', encoding: 'utf8' });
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
		const expectedAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || vars.CLOUDFLARE_ACCOUNT_ID || siteConfig.accountId;
		const accounts = Array.isArray(info.accounts) ? info.accounts : [];
		if (expectedAccountId && accounts.length > 0 && !accounts.some((acc) => acc.id === expectedAccountId)) {
			const available = accounts.map((acc) => `${acc.name} (${acc.id})`).join(', ');
			throw new Error(
				`Account mismatch: logged in as ${info.email ?? 'Cloudflare user'}, which has access to [${available}], ` +
				`but configured accountId is ${expectedAccountId}. ` +
				`Run \`npx cf auth login\` with the account that owns ${expectedAccountId} or update site.config.json.`
			);
		}
	} catch (err) {
		if (err instanceof Error && err.message.startsWith('Account mismatch:')) throw err;
	}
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
	if (!db && CMS_ONLY) throw new Error('The existing CMS D1 database was not found; refusing to create a replacement.');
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

	run(CMS_DIR, ['cf', 'd1', 'migrations', 'apply', d1Id, '--dir', 'migrations']);
	deployWorker(CMS_DIR, cmsSecrets, {
		CMS_DOMAIN,
		SITE_DOMAIN,
		CMS_URL,
		SITE_URL,
		CMS_D1_NAME,
		CMS_D1_ID: d1Id,
		...(hasR2 ? { CMS_R2_BUCKET: r2 } : {}),
		NORUJ_SECRET_KEYS: Object.keys(cmsSecrets).join(',')
	});
}

function deployWebsite() {
	const domainSummary = SITE_DOMAINS.domains.length ? `, domains=${SITE_DOMAINS.domains.join(',')}` : '';
	console.log(`4/5 Building & deploying public website (${SITE_URL}${domainSummary}, CMS_API_URL=${CMS_API_URL})...`);
	deployWorker(WEBSITE_DIR, websiteSecrets, {
		CMS_DOMAIN,
		SITE_DOMAIN,
		...(RAW_SITE_ALIAS_DOMAINS !== undefined || SITE_DOMAINS.aliases.length > 0
			? { SITE_ALIAS_DOMAINS }
			: {}),
		SITE_URL,
		CMS_API_URL,
		PUBLIC_BASE_URL,
		PUBLIC_TURNSTILE_SITE_KEY: websiteSecrets.PUBLIC_TURNSTILE_SITE_KEY || '',
		NORUJ_SECRET_KEYS: Object.keys(websiteSecrets).join(',')
	});
}

try {
	const targets = CMS_ONLY ? CMS_URL : `${CMS_URL} + ${SITE_URL}`;
	console.log(DRY_RUN ? `=== DRY RUN: Noruj CMS Deploy (${targets}) ===` : `=== Deploying Noruj CMS (${targets}) ===`);

	if (!DRY_RUN && !existsSync(SITE_CONFIG_PATH)) {
		console.error('\nMissing site.config.json! Refusing to deploy with generic defaults.');
		console.error('Run `npm run setup` first (or create site.config.json from site.config.example.json)');
		console.error('so your existing worker names, domains, and URLs are not replaced by defaults.\n');
		process.exit(1);
	}
	if (!DRY_RUN && [CMS_URL, SITE_URL, CMS_API_URL, PUBLIC_BASE_URL].some(isLocal)) {
		console.error(`\nRefusing to deploy with localhost URLs (CMS_URL=${CMS_URL}, SITE_URL=${SITE_URL}, CMS_API_URL=${CMS_API_URL}).`);
		console.error('Update site.config.json or run `npm run setup` with your real domains or *.workers.dev subdomain.\n');
		process.exit(1);
	}

	try {
		validateEnv();
	} catch (err) {
		if (!DRY_RUN) throw err;
		console.warn(`   [dry-run] ${err.message}`);
	}
	ensureAuth();
	const d1Id = ensureD1(vars);
	deployCms(d1Id, vars);
	if (CMS_ONLY) {
		console.log('\nDone! CMS updated; public website was not deployed.');
	} else {
		deployWebsite();
		console.log('\n5/5 Done! Both apps are ready.');
	}
} catch (err) {
	console.error('\nDeploy failed:', err instanceof Error ? err.message : err);
	process.exit(1);
}
