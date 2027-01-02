import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workersDevOrigin, resolveWorkerOrigin } from './workers-dev-origin.mjs';

test('canonical workers.dev host is generated only from valid DNS labels', () => {
  assert.equal(workersDevOrigin('my-cms', 'my-account'), 'https://my-cms.my-account.workers.dev');
  for (const invalid of ['', 'a.attacker.com', 'https://example.com', 'a/path', '-bad', undefined, null]) {
    assert.throws(() => workersDevOrigin(invalid, 'account'));
    assert.throws(() => workersDevOrigin('cms', invalid));
  }
});
test('names use Cloudflare-managed override and authenticated subdomain metadata', async () => {
  const request = async (url, options) => {
    assert.equal(url, 'https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/workers/subdomain');
    assert.equal(options.headers.Authorization, 'Bearer test-only-token');
    return Response.json({ success: true, result: { subdomain: 'example-account' } });
  };
  const env = { CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', CLOUDFLARE_API_TOKEN: 'test-only-token', WRANGLER_CI_OVERRIDE_NAME: 'custom-cms' };
  assert.equal(await resolveWorkerOrigin(env, request), 'https://custom-cms.example-account.workers.dev');
  await assert.rejects(resolveWorkerOrigin({}, request));
  await assert.rejects(resolveWorkerOrigin(env, async () => new Response(null, { status: 403 })));
});
