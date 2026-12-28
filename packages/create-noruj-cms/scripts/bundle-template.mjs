#!/usr/bin/env node
/**
 * Copies the clean Noruj CMS template files from the monorepo root into
 * `packages/create-noruj-cms/template/` before publishing to npm.
 * Strictly excludes secrets, node_modules, build artifacts, and local DB state.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(pkgDir, '../..');
const outDir = resolve(pkgDir, 'template');

const EXCLUDE_NAMES = new Set([
	'node_modules',
	'.git',
	'.svelte-kit',
	'.cloudflare',
	'.wrangler',
	'.env',
	'.env.production',
	'.env.deploy.tmp',
	'.dev.vars',
	'site.config.json',
	'dist',
	'build',
	'playwright-report',
	'test-results'
]);

const INCLUDE_ROOT = [
	'apps/cms',
	'apps/website',
	'packages/ui',
	'packages/mcp',
	'scripts',
	'docs',
	'package.json',
	'site.config.example.json',
	'.env.example',
	'AGENTS.md',
	'CLAUDE.md',
	'GEMINI.md',
	'.mcp.json',
	'.gitignore',
	'LICENSE',
	'README.md',
	'CONTRIBUTING.md',
	'CODE_OF_CONDUCT.md',
	'SECURITY.md'
];

function shouldCopy(src) {
	const name = src.split(/[/\\]/).pop() ?? '';
	if (EXCLUDE_NAMES.has(name)) return false;
	if (name.startsWith('.env.') && name !== '.env.example' && name !== '.env.production.example' && name !== '.env.test') {
		return false;
	}
	return true;
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

for (const rel of INCLUDE_ROOT) {
	const src = resolve(repoRoot, rel);
	if (!existsSync(src)) continue;
	const dest = resolve(outDir, rel);
	mkdirSync(dirname(dest), { recursive: true });
	cpSync(src, dest, { recursive: true, filter: shouldCopy });
}

console.log(`✓ Bundled clean Noruj CMS template into ${outDir}`);
