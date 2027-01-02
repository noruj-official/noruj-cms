#!/usr/bin/env node
/**
 * create-noruj-cms - Official CLI scaffolder for Noruj CMS (by noruj.com).
 *
 * Usage:
 *   npx create-noruj-cms@latest my-project
 *   npm create noruj-cms@latest my-project
 *   npx create-noruj-cms my-project --cms-dir studio --website-dir site --workers-dev --subdomain myname --yes
 */
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bundledTemplate = resolve(pkgRoot, 'template');

function parseArgs(argv) {
	const flags = {};
	const positional = [];
	for (let i = 0; i < argv.length; i++) {
		const token = argv[i];
		if (!token.startsWith('--')) {
			positional.push(token);
			continue;
		}
		const key = token.slice(2);
		const next = argv[i + 1];
		if (!next || next.startsWith('--')) {
			flags[key] = true;
		} else {
			flags[key] = next;
			i++;
		}
	}
	return { flags, positional };
}

function slugify(raw, fallback) {
	const cleaned = String(raw ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
	return cleaned || fallback;
}

function normalizeDomain(raw) {
	return String(raw ?? '')
		.trim()
		.replace(/^https?:\/\//i, '')
		.replace(/\/.*$/, '')
		.toLowerCase();
}

async function main() {
	const { flags, positional } = parseArgs(process.argv.slice(2));
	const nonInteractive = Boolean(flags.yes);

	console.log('\n╔══════════════════════════════════════════════╗');
	console.log('║   Noruj CMS - Open-Source Workspace & Site     ║');
	console.log('║         created by noruj.com (MIT)           ║');
	console.log('╚══════════════════════════════════════════════╝\n');

	if (!existsSync(bundledTemplate)) {
		console.error(
			'Template files not bundled yet. If running from the monorepo, run:\n  npm --prefix packages/create-noruj-cms run bundle-template'
		);
		process.exit(1);
	}

	let projectDirName = positional[0] || String(flags.name || 'my-noruj-cms');
	let siteName = String(flags['site-name'] || 'My Lab');
	let appName = String(flags['app-name'] || `${siteName} CMS`);
	let cmsDir = slugify(flags['cms-dir'] || 'cms', 'cms');
	let websiteDir = slugify(flags['website-dir'] || flags['web-dir'] || 'website', 'website');
	let deployMode = flags['workers-dev'] ? 'workers-dev' : flags['site-domain'] ? 'custom-domain' : 'workers-dev';
	let subdomain = String(flags.subdomain || '').toLowerCase().replace(/\.workers\.dev$/, '');
	let siteDomain = normalizeDomain(flags['site-domain'] || '');
	let cmsDomain = normalizeDomain(flags['cms-domain'] || '');
	let cmsWorkerName = slugify(flags['cms-worker'] || `${projectDirName}-${cmsDir}`, 'noruj-cms');
	let siteWorkerName = slugify(flags['site-worker'] || `${projectDirName}-${websiteDir}`, 'noruj-cms-site');
	let d1Name = slugify(flags['d1-name'] || cmsWorkerName, 'noruj-cms');
	let r2Bucket = String(flags['r2-bucket'] || '').trim();
	let ownerEmail = String(flags['owner-email'] || 'you@example.com').trim();
	let installDeps = !flags['no-install'];

	if (!nonInteractive) {
		const rl = readline.createInterface({ input, output });
		try {
			const ask = async (label, def) => {
				const ans = (await rl.question(`${label}${def ? ` [${def}]` : ''}: `)).trim();
				return ans || def || '';
			};

			projectDirName = await ask('Project folder name', projectDirName);
			siteName = await ask('Public site brand name', siteName);
			appName = await ask('CMS / Workspace name', `${siteName} CMS`);
			cmsDir = slugify(await ask('Backend / CMS folder name', cmsDir), 'cms');
			websiteDir = slugify(await ask('Frontend / Website folder name', websiteDir), 'website');

			if (cmsDir === websiteDir) {
				console.error('CMS folder name and Website folder name must be different.');
				process.exit(1);
			}

			const modeAns = (await ask('Deploy mode ("workers-dev" or "custom-domain")', deployMode)).toLowerCase();
			deployMode = modeAns.startsWith('c') ? 'custom-domain' : 'workers-dev';

			if (deployMode === 'workers-dev') {
				cmsWorkerName = slugify(await ask('CMS Worker name', cmsWorkerName), 'noruj-cms');
				siteWorkerName = slugify(await ask('Site Worker name', siteWorkerName), 'noruj-cms-site');
				subdomain = (await ask('Cloudflare *.workers.dev subdomain (optional for now)', subdomain))
					.toLowerCase()
					.replace(/\.workers\.dev$/, '');
			} else {
				siteDomain = normalizeDomain(await ask('Public website domain (e.g. www.example.com)', siteDomain || 'www.example.com'));
				cmsDomain = normalizeDomain(
					await ask('CMS domain (e.g. cms.example.com)', cmsDomain || `cms.${siteDomain.replace(/^www\./, '')}`)
				);
				cmsWorkerName = slugify(cmsDomain, cmsWorkerName);
				siteWorkerName = slugify(siteDomain, siteWorkerName);
			}

			d1Name = slugify(await ask('Cloudflare D1 database name', d1Name || cmsWorkerName), 'noruj-cms');
			r2Bucket = await ask('Cloudflare R2 bucket name (optional, blank to skip)', r2Bucket);
			ownerEmail = await ask('Owner email(s) for CMS login (comma-separated)', ownerEmail);
		} finally {
			rl.close();
		}
	}

	const targetDir = resolve(process.cwd(), projectDirName);
	if (existsSync(targetDir)) {
		console.error(`Directory already exists: ${targetDir}`);
		process.exit(1);
	}

	const cmsUrl =
		deployMode === 'custom-domain' && cmsDomain
			? `https://${cmsDomain}`
			: subdomain
				? `https://${cmsWorkerName}.${subdomain}.workers.dev`
				: 'http://localhost:5173';
	const siteUrl =
		deployMode === 'custom-domain' && siteDomain
			? `https://${siteDomain}`
			: subdomain
				? `https://${siteWorkerName}.${subdomain}.workers.dev`
				: 'http://localhost:5174';

	console.log(`\nScaffolding Noruj CMS into ${targetDir}...`);
	mkdirSync(targetDir, { recursive: true });
	cpSync(bundledTemplate, targetDir, { recursive: true });

	// Rename apps/cms and apps/website (or legacy cms/ and web/) folders if the user chose custom names
	if (existsSync(resolve(targetDir, 'apps', 'cms'))) {
		const targetCmsDir = resolve(targetDir, cmsDir);
		if (targetCmsDir !== resolve(targetDir, 'apps', 'cms')) {
			renameSync(resolve(targetDir, 'apps', 'cms'), targetCmsDir);
		}
	} else if (cmsDir !== 'cms' && existsSync(resolve(targetDir, 'cms'))) {
		renameSync(resolve(targetDir, 'cms'), resolve(targetDir, cmsDir));
	}
	if (existsSync(resolve(targetDir, 'apps', 'website'))) {
		const targetWebsiteDir = resolve(targetDir, websiteDir);
		if (targetWebsiteDir !== resolve(targetDir, 'apps', 'website')) {
			renameSync(resolve(targetDir, 'apps', 'website'), targetWebsiteDir);
		}
	} else if (websiteDir !== 'web' && existsSync(resolve(targetDir, 'web'))) {
		renameSync(resolve(targetDir, 'web'), resolve(targetDir, websiteDir));
	}

	// Update root package.json scripts to use chosen folder names
	const rootPkgPath = resolve(targetDir, 'package.json');
	if (existsSync(rootPkgPath)) {
		const rootPkg = JSON.parse(readFileSync(rootPkgPath, 'utf8'));
		rootPkg.name = slugify(projectDirName, 'my-noruj-cms');
		rootPkg.scripts = {
			...rootPkg.scripts,
			'install:all': `npm --prefix ${cmsDir} install && npm --prefix ${websiteDir} install`,
			'install:cms': `npm --prefix ${cmsDir} install`,
			'install:website': `npm --prefix ${websiteDir} install`,
			'install:web': `npm --prefix ${websiteDir} install`,
			'dev:cms': `npm --prefix ${cmsDir} run dev -- --port 5173`,
			'dev:website': `npm --prefix ${websiteDir} run dev -- --port 5174`,
			'dev:web': `npm --prefix ${websiteDir} run dev -- --port 5174`,
			check: `npm --prefix ${cmsDir} run check && npm --prefix ${websiteDir} run check`,
			build: `npm --prefix ${cmsDir} run build && npm --prefix ${websiteDir} run build`,
			deploy: 'node scripts/deploy-all.mjs'
		};
		// The Deploy Button targets the upstream monorepo; custom scaffold paths retain CLI deployment.
		delete rootPkg.cloudflare;
		for (const key of ['build:cloudflare', 'deploy:cloudflare', 'deploy:cloudflare:dry-run']) delete rootPkg.scripts[key];
		writeFileSync(rootPkgPath, JSON.stringify(rootPkg, null, '\t') + '\n', 'utf8');
	}

	// Write site.config.json
	const siteConfig = {
		appName,
		siteName,
		cmsDir,
		websiteDir,
		deployMode,
		siteDomain,
		cmsDomain,
		siteUrl,
		cmsUrl,
		accountId: '',
		d1Name,
		r2Bucket,
		siteWorkerName,
		cmsWorkerName
	};
	writeFileSync(resolve(targetDir, 'site.config.json'), JSON.stringify(siteConfig, null, '\t') + '\n', 'utf8');

	// Write starter .env.production templates (git-ignored)
	const cmsEnv = [
		`BETTER_AUTH_SECRET=${randomBytes(32).toString('base64url')}`,
		'GOOGLE_CLIENT_ID=REPLACE_WITH_GOOGLE_CLIENT_ID',
		'GOOGLE_CLIENT_SECRET=REPLACE_WITH_GOOGLE_CLIENT_SECRET',
		`ALLOWED_EMAILS=${ownerEmail}`,
		`CMS_D1_NAME=${d1Name}`,
		`CMS_R2_BUCKET=${r2Bucket || 'REPLACE_WITH_R2_BUCKET'}`,
		`SITE_URL=${siteUrl}`
	].join('\n') + '\n';
	writeFileSync(resolve(targetDir, cmsDir, '.env.production'), cmsEnv, 'utf8');

	const websiteEnv = [
		`PUBLIC_BASE_URL=${siteUrl}`,
		`CMS_API_URL=${cmsUrl}`,
		'PUBLIC_TURNSTILE_SITE_KEY=REPLACE_WITH_TURNSTILE_SITE_KEY',
		'TURNSTILE_SECRET_KEY=REPLACE_WITH_TURNSTILE_SECRET_KEY',
		'YOUTUBE_API_KEY=REPLACE_WITH_YOUTUBE_API_KEY'
	].join('\n') + '\n';
	writeFileSync(resolve(targetDir, websiteDir, '.env.production'), websiteEnv, 'utf8');

	// Copy .dev.vars.example -> .dev.vars for local CMS dev if present
	const devVarsExample = resolve(targetDir, cmsDir, '.dev.vars.example');
	const devVars = resolve(targetDir, cmsDir, '.dev.vars');
	if (existsSync(devVarsExample) && !existsSync(devVars)) {
		cpSync(devVarsExample, devVars);
	}

	if (installDeps) {
		console.log('\nInstalling dependencies...');
		spawnSync('npm', ['--prefix', cmsDir, 'install'], { cwd: targetDir, stdio: 'inherit' });
		spawnSync('npm', ['--prefix', websiteDir, 'install'], { cwd: targetDir, stdio: 'inherit' });
	}

	console.log('\n✓ Noruj CMS project ready!');
	console.log(`\nNext steps:`);
	console.log(`  cd ${projectDirName}`);
	console.log(`  npm --prefix ${cmsDir} run db:migrate:local`);
	console.log('  npm run dev');
	console.log(`\nWhen ready to deploy to Cloudflare:`);
	console.log(`  1. Add OAuth redirect URI: ${cmsUrl}/api/auth/callback/google`);
	console.log(`  2. Fill in Google OAuth credentials in ${cmsDir}/.env.production`);
	console.log('  3. npx cf auth login');
	console.log('  4. npm run deploy:dry-run && npm run deploy\n');
}

main().catch((err) => {
	console.error('\nFailed:', err instanceof Error ? err.message : err);
	process.exit(1);
});
