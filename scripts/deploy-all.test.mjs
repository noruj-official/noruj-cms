import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./deploy-all.mjs', import.meta.url));
const rootEnv = `
BETTER_AUTH_SECRET='literal $VAL # = secret'
GOOGLE_CLIENT_ID=test-client
GOOGLE_CLIENT_SECRET=test-secret # comment
ADMIN_EMAIL=Owner@example.test
ALLOWED_EMAILS=owner@example.test
CMS_D1_ID=fixture
CMS_D1_NAME=fixture-db
YOUTUBE_API_KEY=videos
OPENROUTER_API_KEY=REPLACE_ME
TURNSTILE_SECRET_KEY=turnstile
CMS_API_URL=https://api.example.test/
SITE_URL=http://localhost:5174
PUBLIC_BASE_URL=http://127.0.0.1:5174
UNRELATED_KEY=never-sync
`;

// Only a local test double is on PATH, so no Cloudflare or npm process can run.
function fixture(t, env = rootEnv) {
	const cwd = mkdtempSync(join(tmpdir(), 'noruj-fixture-'));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	writeFileSync(join(cwd, 'site.config.json'), JSON.stringify({
		cmsUrl: 'https://cms.example.test', siteUrl: 'https://site.example.test'
	}));
	writeFileSync(join(cwd, '.env'), env);
	for (const app of ['cms', 'website']) {
		const dir = join(cwd, 'apps', app);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, '.env.production'), 'GOOGLE_CLIENT_SECRET=stale');
		writeFileSync(join(dir, '.env'), 'YOUTUBE_API_KEY=stale');
	}
	const log = join(cwd, 'commands');
	writeFileSync(join(cwd, 'npx'), `#!${process.execPath}
const fs = require('node:fs');
const [, , cmd, action, flag, file] = process.argv;
const { CMS_URL, CMS_API_URL, SITE_URL, PUBLIC_BASE_URL, SITE_ALIAS_DOMAINS, NORUJ_SECRET_KEYS } = process.env;
const entry = { cmd, action, CMS_URL, CMS_API_URL, SITE_URL, PUBLIC_BASE_URL, SITE_ALIAS_DOMAINS, NORUJ_SECRET_KEYS };
if (flag === '--secrets-file') {
	entry.file = file;
	entry.secrets = JSON.parse(fs.readFileSync(file));
	entry.mode = fs.statSync(file).mode & 0o777;
}
fs.appendFileSync(process.env.TEST_LOG, JSON.stringify(entry) + '\\n');
if (action === 'auth') console.log('{"authenticated":true}');
if (action === 'deploy' && process.env.FAIL) process.exit(1);
`, { mode: 0o700 });
	return (args = [], extra = {}) => {
		const result = spawnSync(process.execPath, [script, ...args], {
			cwd, encoding: 'utf8', env: { PATH: cwd, TEST_LOG: log, TMPDIR: cwd, ...extra }
		});
		const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse) : [];
		return { ...result, calls };
	};
}

test('deployment uses only the current root .env and isolates each Worker', (t) => {
	const { status, stdout, stderr, calls } = fixture(t)();
	assert.equal(status, 0, stderr);
	assert.doesNotMatch(stdout + stderr, /literal|test-secret|Owner@example|never-sync/);
	const [cms, website] = calls.filter((call) => call.action === 'deploy');
	assert.deepEqual(cms.secrets, {
		BETTER_AUTH_SECRET: 'literal $VAL # = secret',
		GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret',
		ADMIN_EMAIL: 'Owner@example.test', ALLOWED_EMAILS: 'owner@example.test', YOUTUBE_API_KEY: 'videos', TURNSTILE_SECRET_KEY: 'turnstile'
	});
	assert.deepEqual(website.secrets, {
		PUBLIC_BASE_URL: 'https://site.example.test'
	});
	assert.equal(cms.CMS_URL, 'https://cms.example.test');
	assert.equal(cms.SITE_URL, website.PUBLIC_BASE_URL);
	assert.equal(website.CMS_API_URL, 'https://api.example.test');
	const builds = calls.filter((call) => call.action === 'build');
	for (const [index, worker] of [cms, website].entries()) {
		assert.equal(builds[index].NORUJ_SECRET_KEYS, Object.keys(worker.secrets).join(','));
		assert.equal(worker.mode, 0o600);
		assert.ok(!existsSync(worker.file));
	}
});

test('invalid owner or missing required key stops before authentication and migrations', (t) => {
	for (const env of ['', rootEnv.replace('Owner@', 'Other@')]) {
		const { status, calls } = fixture(t, env)();
		assert.equal(status, 1);
		assert.deepEqual(calls, []);
	}
});

test('dry run uses no commands and failed uploads remove temporary files', (t) => {
	const run = fixture(t);
	const dry = run(['--dry-run']);
	assert.equal(dry.status, 0);
	assert.deepEqual(dry.calls, []);
	const failed = run([], { FAIL: '1' });
	assert.equal(failed.status, 1);
	assert.ok(failed.calls.at(-1).file);
	assert.ok(!existsSync(failed.calls.at(-1).file));
});

test('deployment derives bare-domain alias for www host and rejects invalid aliases before auth', (t) => {
	const ok = fixture(t)( [], {
		SITE_DOMAIN: 'www.example.test',
		CMS_DOMAIN: 'cms.example.test'
	});
	assert.equal(ok.status, 0, ok.stderr);
	const [cmsBuild, websiteBuild] = ok.calls.filter((call) => call.action === 'build');
	assert.equal(cmsBuild.SITE_ALIAS_DOMAINS, undefined);
	assert.equal(websiteBuild.SITE_ALIAS_DOMAINS, 'example.test');

	const bad = fixture(t)([], {
		SITE_DOMAIN: 'www.example.test',
		SITE_ALIAS_DOMAINS: 'https://bad.example.test'
	});
	assert.equal(bad.status, 1);
	assert.deepEqual(bad.calls, []);
});


test('CMS-only deployment never builds, uploads or changes the public website', (t) => {
  const result = fixture(t)(['--cms-only'], {SITE_DOMAIN: 'www.example.test', CMS_DOMAIN: 'cms.example.test'});
  assert.equal(result.status, 0, result.stderr);
  const builds = result.calls.filter(call => call.action === 'build');
  const deploys = result.calls.filter(call => call.action === 'deploy');
  assert.equal(builds.length, 1);
  assert.equal(deploys.length, 1);
  assert.equal(deploys[0].CMS_URL, 'https://cms.example.test');
  assert.equal(deploys[0].CMS_API_URL, undefined);
  assert.equal(deploys[0].SITE_ALIAS_DOMAINS, undefined);
  assert.ok(!Object.hasOwn(deploys[0].secrets, 'PUBLIC_BASE_URL'));
  assert.match(result.stdout, /public website was not deployed/);
});
