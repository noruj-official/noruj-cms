#!/usr/bin/env node
/**
 * Interactive & CLI-driven dual-domain setup for the Noruj Platform (Public Website + Flow CMS/PM).
 *
 * Usage:
 *   npm run setup
 *   npm run setup -- --site-domain example.com --cms-domain cms.example.com --site-name "Acme" --app-name "Acme Flow" --owner-email you@example.com
 *   npm run setup -- --dry-run
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const CONFIG_PATH = resolve(ROOT, 'site.config.json');
const FLOW_ENV_PATH = resolve(ROOT, 'flow.noruj.com/.env.production');
const SITE_ENV_PATH = resolve(ROOT, 'noruj.com/.env.production');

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

function slugifyWorker(domain, fallback) {
	const cleaned = domain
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

function detectCloudflareAccountId() {
	const res = spawnSync('npx', ['cf', 'auth', 'whoami', '--json'], {
		cwd: resolve(ROOT, 'noruj.com'),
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
	const nonInteractive = Boolean(flags.yes || (flags['site-domain'] && flags['cms-domain']));
	const current = readExistingConfig();

	console.log('\n=== Noruj Dual-Domain Setup ===');
	console.log('Configure your public website and Flow CMS/PM on separate domains.\n');

	const detectedAccountId = flags['account-id'] || current.accountId || detectCloudflareAccountId();

	let siteDomain = normalizeDomain(flags['site-domain'] || current.siteDomain || '');
	let cmsDomain = normalizeDomain(flags['cms-domain'] || current.cmsDomain || '');
	let siteName = String(flags['site-name'] || current.siteName || 'My Lab').trim();
	let appName = String(flags['app-name'] || current.appName || `${siteName} Flow`).trim();
	let accountId = String(detectedAccountId || '').trim();
	let d1Name = String(flags['d1-name'] || current.d1Name || 'flow').trim();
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
			appName = await ask('CMS / Flow workspace name', appName || `${siteName} Flow`);
			siteDomain = normalizeDomain(await ask('Public website domain (e.g. www.example.com)', siteDomain || 'www.example.com'));
			cmsDomain = normalizeDomain(await ask('CMS / Flow domain (e.g. flow.example.com)', cmsDomain || `flow.${siteDomain.replace(/^www\./, '')}`));
			accountId = await ask('Cloudflare Account ID (blank to keep existing)', accountId);
			d1Name = await ask('Cloudflare D1 database name', d1Name);
			r2Bucket = await ask('Cloudflare R2 bucket name (optional, blank to skip)', r2Bucket);
			ownerEmail = await ask('Owner email(s) for CMS login (comma-separated)', ownerEmail);
		} finally {
			rl.close();
		}
	}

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

	const config = {
		appName,
		siteName,
		siteDomain,
		cmsDomain,
		accountId,
		d1Name,
		r2Bucket,
		siteWorkerName: current.siteWorkerName || slugifyWorker(siteDomain, 'site'),
		cmsWorkerName: current.cmsWorkerName || slugifyWorker(cmsDomain, 'cms')
	};

	console.log('\nPlanned configuration:');
	console.log(`  Public site:  https://${siteDomain}  (worker: ${config.siteWorkerName})`);
	console.log(`  CMS / Flow:   https://${cmsDomain}   (worker: ${config.cmsWorkerName})`);
	console.log(`  Brand / App:  ${siteName} / ${appName}`);
	console.log(`  D1 Database:  ${d1Name}${r2Bucket ? `   R2 Bucket: ${r2Bucket}` : '   (R2 skipped)'}`);

	if (dryRun) {
		console.log('\n[dry-run] Would write site.config.json and scaffold missing keys in .env.production files.');
		return;
	}

	writeFileSync(CONFIG_PATH, JSON.stringify(config, null, '\t') + '\n', 'utf8');
	console.log(`\n✓ Wrote ${CONFIG_PATH}`);

	const flowAdded = mergeDotEnv(
		FLOW_ENV_PATH,
		{
			BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
			GOOGLE_CLIENT_ID: 'REPLACE_WITH_GOOGLE_CLIENT_ID',
			GOOGLE_CLIENT_SECRET: 'REPLACE_WITH_GOOGLE_CLIENT_SECRET',
			ALLOWED_EMAILS: ownerEmail || 'you@example.com',
			FLOW_D1_NAME: d1Name,
			FLOW_R2_BUCKET: r2Bucket || 'REPLACE_WITH_R2_BUCKET',
			SITE_URL: `https://${siteDomain}`
		},
		dryRun
	);
	console.log(`✓ Updated flow.noruj.com/.env.production (${flowAdded} new key(s) added)`);

	const siteAdded = mergeDotEnv(
		SITE_ENV_PATH,
		{
			PUBLIC_BASE_URL: `https://${siteDomain}`,
			FLOW_API_URL: `https://${cmsDomain}`,
			PUBLIC_TURNSTILE_SITE_KEY: 'REPLACE_WITH_TURNSTILE_SITE_KEY',
			TURNSTILE_SECRET_KEY: 'REPLACE_WITH_TURNSTILE_SECRET_KEY',
			YOUTUBE_API_KEY: 'REPLACE_WITH_YOUTUBE_API_KEY'
		},
		dryRun
	);
	console.log(`✓ Updated noruj.com/.env.production (${siteAdded} new key(s) added)`);

	console.log('\nNext steps:');
	console.log(`  1. Add this Google OAuth redirect URI in Google Cloud Console:`);
	console.log(`     https://${cmsDomain}/api/auth/callback/google`);
	console.log('  2. Fill in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in flow.noruj.com/.env.production');
	console.log('  3. Ensure both domains are on your Cloudflare account, then run:');
	console.log('     npm run deploy:dry-run');
	console.log('     npm run deploy\n');
}

main().catch((err) => {
	console.error('\nSetup failed:', err instanceof Error ? err.message : err);
	process.exit(1);
});
