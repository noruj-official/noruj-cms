#!/usr/bin/env node
/**
 * Interactive & CLI-driven setup wizard for Noruj CMS (CMS / Workspace + Public Site).
 * Supports both custom domains and domain-free `*.workers.dev` deploys.
 *
 * Usage:
 *   npm run setup
 *   npm run setup -- --site-name "Acme" --app-name "Acme CMS" --site-domain example.com --cms-domain cms.example.com --owner-email you@example.com
 *   npm run setup -- --workers-dev --cms-worker my-cms --site-worker my-site --subdomain myname --owner-email you@example.com
 *   npm run setup -- --dry-run
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawnSync } from 'node:child_process';
import { resolveSiteDomains } from '../packages/ui/src/site-domains.ts';

const ROOT = process.cwd();
const CONFIG_PATH = resolve(ROOT, 'site.config.json');

function parseArgs(argv) {
	const args = {};
	for (let i = 0; i < argv.length; i++) {
		const token = argv[i];
		if (!token.startsWith('--')) continue;
		const key = token.slice(2);
		const next = argv[i + 1];
		if (!next || next.startsWith('--')) {
			args[key] = true;
		} else {
			args[key] = next;
			i++;
		}
	}
	return args;
}

function normalizeDomain(raw) {
	return String(raw ?? '')
		.trim()
		.replace(/^https?:\/\//i, '')
		.replace(/\/.*$/, '')
		.toLowerCase();
}

function isValidDomain(domain) {
	return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(domain);
}

function slugifyWorker(raw, fallback) {
	const cleaned = String(raw ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
	return cleaned || fallback;
}

function readExistingConfig() {
	if (!existsSync(CONFIG_PATH)) return {};
	try {
		return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
	} catch {
		return {};
	}
}

function detectCloudflareAccountId(cwd) {
	const res = spawnSync('npx', ['cf', 'auth', 'whoami', '--json'], {
		cwd,
		stdio: 'pipe',
		encoding: 'utf8'
	});
	if (res.status !== 0) return '';
	try {
		const text = (res.stdout ?? '').trim();
		const start = text.indexOf('{');
		if (start < 0) return '';
		const data = JSON.parse(text.slice(start));
		return data?.account?.id ?? data?.accounts?.[0]?.id ?? '';
	} catch {
		return '';
	}
}

function mergeDotEnv(filePath, defaults, dryRun) {
	const existing = existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
	const existingKeys = new Set();
	for (const line of existing.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const eq = trimmed.indexOf('=');
		if (eq > 0) existingKeys.add(trimmed.slice(0, eq).trim());
	}

	const additions = [];
	for (const [key, val] of Object.entries(defaults)) {
		if (!existingKeys.has(key) && val !== undefined && val !== '') {
			additions.push(`${key}=${val}`);
		}
	}

	if (additions.length === 0) return 0;
	if (!dryRun) {
		const next = (existing ? existing.replace(/\s*$/, '\n\n') : '') + additions.join('\n') + '\n';
		writeFileSync(filePath, next, 'utf8');
	}
	return additions.length;
}

async function main() {
	const flags = parseArgs(process.argv.slice(2));
	const dryRun = Boolean(flags['dry-run']);
	const current = readExistingConfig();

	const cmsDir = String(flags['cms-dir'] || current.cmsDir || 'apps/cms').trim();
	const websiteDir = String(flags['website-dir'] || flags['web-dir'] || current.websiteDir || current.webDir || 'apps/website').trim();
	const rootEnvPath = resolve(ROOT, '.env');

	const hasDomainFlags = Boolean(flags['site-domain'] && flags['cms-domain']);
	const hasWorkersDevFlag = Boolean(flags['workers-dev']);
	const nonInteractive = Boolean(flags.yes || hasDomainFlags || hasWorkersDevFlag);

	console.log('\n=== Noruj CMS Setup ===');
	console.log('Configure your CMS workspace and public website (custom domain or *.workers.dev).\n');

	const detectedAccountId =
		flags['account-id'] ||
		current.accountId ||
		detectCloudflareAccountId(resolve(ROOT, existsSync(resolve(ROOT, websiteDir)) ? websiteDir : '.'));

	let deployMode = hasWorkersDevFlag ? 'workers-dev' : hasDomainFlags ? 'custom-domain' : current.deployMode || 'custom-domain';
	let siteName = String(flags['site-name'] || current.siteName || 'My Site').trim();
	let appName = String(flags['app-name'] || current.appName || `${siteName} CMS`).trim();
	let siteDomain = normalizeDomain(flags['site-domain'] || current.siteDomain || '');
	let siteAliasDomains =
		flags['site-aliases'] !== undefined
			? flags['site-aliases'] === true
				? []
				: String(flags['site-aliases'])
			: current.siteAliasDomains;
	let cmsDomain = normalizeDomain(flags['cms-domain'] || current.cmsDomain || '');
	let subdomain = String(flags.subdomain || '').trim().toLowerCase().replace(/\.workers\.dev$/, '');
	let cmsWorkerName = slugifyWorker(flags['cms-worker'] || current.cmsWorkerName || appName, 'noruj-cms');
	let siteWorkerName = slugifyWorker(flags['site-worker'] || current.siteWorkerName || siteName, 'noruj-cms-site');
	let accountId = String(detectedAccountId || '').trim();
	let d1Name = String(flags['d1-name'] || current.d1Name || cmsWorkerName).trim();
	let r2Bucket = String(flags['r2-bucket'] || current.r2Bucket || '').trim();
	let ownerEmail = String(flags['owner-email'] || '').trim();

	if (!nonInteractive) {
		const rl = readline.createInterface({ input, output });
		try {
			const ask = async (label, def) => {
				const suffix = def ? ` [${def}]` : '';
				const ans = (await rl.question(`${label}${suffix}: `)).trim();
				return ans || def || '';
			};

			siteName = await ask('Public site brand name', siteName);
			appName = await ask('CMS workspace name', appName || `${siteName} CMS`);
			const modeAnswer = (await ask('Deploy mode ("custom-domain" or "workers-dev")', deployMode)).toLowerCase();
			deployMode = modeAnswer.startsWith('w') ? 'workers-dev' : 'custom-domain';

			if (deployMode === 'custom-domain') {
				siteDomain = normalizeDomain(await ask('Public website domain (e.g. www.example.com)', siteDomain || 'www.example.com'));
				cmsDomain = normalizeDomain(
					await ask('CMS domain (e.g. cms.example.com)', cmsDomain || `cms.${siteDomain.replace(/^www\./, '')}`)
				);
				cmsWorkerName = slugifyWorker(cmsDomain, cmsWorkerName);
				siteWorkerName = slugifyWorker(siteDomain, siteWorkerName);
			} else {
				siteDomain = '';
				cmsDomain = '';
				cmsWorkerName = slugifyWorker(await ask('CMS Worker name', cmsWorkerName), 'noruj-cms');
				siteWorkerName = slugifyWorker(await ask('Public site Worker name', siteWorkerName), 'noruj-cms-site');
				subdomain = (await ask('Your Cloudflare *.workers.dev subdomain (e.g. myname)', subdomain))
					.toLowerCase()
					.replace(/\.workers\.dev$/, '');
			}

			accountId = await ask('Cloudflare Account ID (blank to auto-detect on deploy)', accountId);
			d1Name = await ask('Cloudflare D1 database name', d1Name || cmsWorkerName);
			r2Bucket = await ask('Cloudflare R2 bucket name (optional, blank to skip)', r2Bucket);
			ownerEmail = await ask('Owner email(s) for CMS login (comma-separated)', ownerEmail);
		} finally {
			rl.close();
		}
	}

	let cmsUrl = '';
	let siteUrl = '';

	if (deployMode === 'custom-domain') {
		if (!isValidDomain(siteDomain)) {
			console.error(`Invalid website domain: "${siteDomain}"`);
			process.exit(1);
		}
		if (!isValidDomain(cmsDomain)) {
			console.error(`Invalid CMS domain: "${cmsDomain}"`);
			process.exit(1);
		}
		if (siteDomain === cmsDomain) {
			console.error('Website domain and CMS domain must be different.');
			process.exit(1);
		}
		const resolvedDomains = resolveSiteDomains({
			siteDomain,
			siteAliasDomains,
			cmsDomain
		});
		if (siteAliasDomains !== undefined) {
			siteAliasDomains = resolvedDomains.aliases;
		}
		cmsUrl = `https://${cmsDomain}`;
		siteUrl = `https://${siteDomain}`;
	} else {
		siteAliasDomains = undefined;
		if (!subdomain) {
			console.error('Subdomain is required for workers-dev mode (e.g. --subdomain myname).');
			process.exit(1);
		}
		cmsUrl = `https://${cmsWorkerName}.${subdomain}.workers.dev`;
		siteUrl = `https://${siteWorkerName}.${subdomain}.workers.dev`;
	}

	const INTEGRATION_PRESETS = {
		minimal: ['lab-publisher'],
		creator: ['youtube', 'lab-publisher', 'storage-r2'],
		full: ['youtube', 'ai-rag', 'mcp', 'lab-publisher', 'projects', 'reminders', 'storage-r2']
	};
	const presetArg = String(flags.preset ?? '').toLowerCase();
	const preset = presetArg in INTEGRATION_PRESETS ? presetArg : 'full';
	const integrations = Array.isArray(current.integrations) && !presetArg
		? current.integrations
		: INTEGRATION_PRESETS[preset];

	const config = {
		appName,
		siteName,
		cmsDir,
		websiteDir,
		deployMode,
		siteDomain,
		...(siteAliasDomains !== undefined ? { siteAliasDomains } : {}),
		cmsDomain,
		siteUrl,
		cmsUrl,
		accountId,
		d1Name,
		r2Bucket,
		siteWorkerName,
		cmsWorkerName,
		integrations
	};

	console.log('\nPlanned configuration:');
	console.log(`  Public site:  ${siteUrl}  (dir: ${websiteDir}/, worker: ${config.siteWorkerName})`);
	console.log(`  CMS app:      ${cmsUrl}   (dir: ${cmsDir}/, worker: ${config.cmsWorkerName})`);
	console.log(`  Brand / App:  ${siteName} / ${appName}`);
	console.log(`  D1 Database:  ${d1Name}${r2Bucket ? `   R2 Bucket: ${r2Bucket}` : '   (R2 skipped)'}`);
	console.log(`  Integrations: ${integrations.join(', ')}`);

	if (dryRun) {
		console.log('\n[dry-run] Would write site.config.json and scaffold missing keys in root .env.');
		return;
	}

	writeFileSync(CONFIG_PATH, JSON.stringify(config, null, '\t') + '\n', 'utf8');
	console.log(`\n✓ Wrote ${CONFIG_PATH}`);

	const envAdded = mergeDotEnv(
		rootEnvPath,
		{
			BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
			GOOGLE_CLIENT_ID: 'REPLACE_WITH_GOOGLE_CLIENT_ID',
			GOOGLE_CLIENT_SECRET: 'REPLACE_WITH_GOOGLE_CLIENT_SECRET',
			ALLOWED_EMAILS: ownerEmail || 'you@example.com',
			ADMIN_EMAIL: ownerEmail ? ownerEmail.split(',')[0].trim() : 'you@example.com',
			CMS_D1_NAME: d1Name,
			CMS_R2_BUCKET: r2Bucket || 'REPLACE_WITH_R2_BUCKET',
			SITE_URL: siteUrl,
			PUBLIC_BASE_URL: siteUrl,
			CMS_API_URL: cmsUrl,
			PUBLIC_TURNSTILE_SITE_KEY: 'REPLACE_WITH_TURNSTILE_SITE_KEY',
			TURNSTILE_SECRET_KEY: 'REPLACE_WITH_TURNSTILE_SECRET_KEY',
			YOUTUBE_API_KEY: 'REPLACE_WITH_YOUTUBE_API_KEY'
		},
		dryRun
	);
	console.log(`✓ Updated .env (${envAdded} new key(s) added)`);

	console.log('\nNext steps:');
	console.log('  1. Add this Google OAuth redirect URI in Google Cloud Console:');
	console.log(`     ${cmsUrl}/api/auth/callback/google`);
	console.log('  2. Fill in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in root .env');
	console.log('  3. Run: npx cf auth login');
	console.log('  4. Preview and deploy:');
	console.log('     npm run deploy:dry-run');
	console.log('     npm run deploy\n');
}

main().catch((err) => {
	console.error('\nSetup failed:', err instanceof Error ? err.message : err);
	process.exit(1);
});
