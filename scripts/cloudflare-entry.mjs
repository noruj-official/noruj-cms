import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveWorkerOrigin } from './workers-dev-origin.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const [operation, ...args] = process.argv.slice(2);
const cloudflare = process.env.WORKERS_CI === '1' || args.includes('--cloudflare');
const dryRun = args.includes('--dry-run');
function run(command, values) {
  const result = spawnSync(command, values, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!cloudflare) {
  if (operation === 'build') {
    run('npm', ['--prefix', 'apps/cms', 'run', 'build']);
    run('npm', ['--prefix', 'apps/website', 'run', 'build']);
  } else if (operation === 'deploy') {
    run(process.execPath, ['scripts/deploy-all.mjs', ...args]);
  } else throw new Error('Unknown command');
} else if (operation === 'build') {
  run('npm', ['--prefix', 'apps/cms', 'ci', '--no-audit', '--no-fund']);
  run('npm', ['--prefix', 'apps/cms', 'run', 'build']);
} else if (operation === 'deploy') {
  const wrangler = resolve(root, 'apps/cms/node_modules/wrangler/bin/wrangler.js');
  if (!dryRun && process.env.WORKERS_CI !== '1') throw new Error('Use the Deploy to Cloudflare button to provision and configure resources. Local validation: npm run deploy:cloudflare:dry-run.');
  const origin = dryRun ? 'https://example.invalid' : await resolveWorkerOrigin(process.env);
  if (!dryRun) {
    const template = readFileSync(resolve(root, 'wrangler.jsonc'), 'utf8');
    if (template.includes('00000000-0000-0000-0000-000000000000')) throw new Error('Cloudflare setup must assign the new D1 database before migrations run.');
    run(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--remote', '--config', 'wrangler.jsonc']);
  }
  run(process.execPath, [wrangler, 'deploy', '--config', 'wrangler.jsonc', '--var', `BETTER_AUTH_URL:${origin}`, '--var', `SITE_URL:${origin}`, ...(dryRun ? ['--dry-run'] : [])]);
  if (!dryRun) console.log(`CMS: ${origin} — Google OAuth callback: ${origin}/api/auth/callback/google`);
} else throw new Error('Unknown command');
