// Derive the canonical origin using authenticated account metadata (not Host headers).
// No credentials are logged or saved. Only Cloudflare's API is contacted.
import { readFile } from 'node:fs/promises';
const workerLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function workersDevOrigin(name, subdomain) {
  if (typeof name !== 'string' || typeof subdomain !== 'string' || !workerLabel.test(name) || !workerLabel.test(subdomain)) {
    throw new Error('Cloudflare did not return a valid Worker name/subdomain.');
  }
  return `https://${name}.${subdomain}.workers.dev`;
}
export async function resolveWorkerOrigin(env, request = fetch) {
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.CLOUDFLARE_API_TOKEN;
  if (!account || !/^[0-9a-f]{32}$/i.test(account) || !token)
    throw new Error('Workers Builds must provide CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.');
  const configText = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const configName = configText.match(/"name"\s*:\s*"([a-z0-9-]+)"/)?.[1];
  const name = env.WRANGLER_CI_OVERRIDE_NAME || configName;
  const response = await request(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/subdomain`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000)
  });
  if (!response.ok) throw new Error('Unable to read the account workers.dev subdomain. Enable workers.dev in Cloudflare.');
  const data = await response.json();
  if (!data.success) throw new Error('No workers.dev subdomain is registered on the account.');
  return workersDevOrigin(name, data.result?.subdomain);
}
