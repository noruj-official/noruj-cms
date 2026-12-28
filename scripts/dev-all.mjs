import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadSiteConfig() {
	const file = resolve(process.cwd(), 'site.config.json');
	if (!existsSync(file)) return {};
	try {
		return JSON.parse(readFileSync(file, 'utf8'));
	} catch {
		return {};
	}
}

const cfg = loadSiteConfig();
const cmsDir = cfg.cmsDir || 'apps/cms';
const websiteDir = cfg.websiteDir || cfg.webDir || 'apps/website';
const cmsPort = process.env.CMS_PORT || '5173';
const websitePort = process.env.WEBSITE_PORT || process.env.WEB_PORT || '5174';

const apps = [
	{ name: 'cms', color: '\x1b[36m', cwd: cmsDir, args: ['run', 'dev', '--', '--port', cmsPort] },
	{ name: 'website', color: '\x1b[33m', cwd: websiteDir, args: ['run', 'dev', '--', '--port', websitePort] }
];

const reset = '\x1b[0m';
const children = [];

function prefix(label, color, stream, target) {
	let buf = '';
	stream.on('data', (chunk) => {
		buf += chunk.toString();
		const lines = buf.split(/\r?\n/);
		buf = lines.pop() ?? '';
		for (const line of lines) {
			target.write(`${color}[${label}]${reset} ${line}\n`);
		}
	});
	stream.on('end', () => {
		if (buf) target.write(`${color}[${label}]${reset} ${buf}\n`);
	});
}

for (const app of apps) {
	const child = spawn('npm', app.args, {
		cwd: app.cwd,
		env: {
			...process.env,
			CMS_API_URL: `http://localhost:${cmsPort}`,
			SITE_URL: `http://localhost:${websitePort}`
		},
		stdio: ['ignore', 'pipe', 'pipe']
	});
	prefix(app.name, app.color, child.stdout, process.stdout);
	prefix(app.name, app.color, child.stderr, process.stderr);
	child.on('exit', (code) => {
		if (code !== 0 && code !== null) {
			console.error(`${app.color}[${app.name}]${reset} exited with code ${code}`);
		}
	});
	children.push(child);
}

console.log('Starting Noruj CMS apps in parallel:');
console.log(`  ${cmsDir}/ -> http://localhost:${cmsPort}`);
console.log(`  ${websiteDir}/ -> http://localhost:${websitePort} (syncs from http://localhost:${cmsPort})`);

const shutdown = () => {
	for (const child of children) {
		try {
			child.kill('SIGINT');
		} catch {}
	}
	process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
