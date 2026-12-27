import { createHash, randomBytes } from 'node:crypto';
import { test, expect, go } from './fixtures';

// TARGET=build exercises the production form-action CSP against an intercepted external origin.
for (const decision of ['Authorize', 'Deny']) {
	test(`MCP ${decision} returns to the registered external callback`, async ({ app }) => {
		const callback = 'https://client.example.test/oauth/callback';
		await app.route(callback + '**', (route) => route.fulfill({ contentType: 'text/html', body: 'Returned' }));
		const registration = await app.request.post('/api/mcp/oauth/register', {
			data: { client_name: 'Browser client', redirect_uris: [callback] }
		});
		expect(registration.status()).toBe(201);
		const { client_id } = await registration.json();
		const verifier = randomBytes(32).toString('base64url');
		const params = new URLSearchParams({
			client_id, redirect_uri: callback, response_type: 'code', state: 'test+/=',
			code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url')
		});
		await go(app, '/mcp/authorize?' + params);
		await app.getByRole('button', { name: decision, exact: true }).click();
		await app.waitForURL(callback + '**');
		const result = new URL(app.url()).searchParams;
		expect(result.get('state')).toBe(params.get('state'));
		if (decision === 'Deny') {
			expect(result.get('error')).toBe('access_denied');
			expect(result.has('code')).toBe(false);
			return;
		}
		const code = result.get('code');
		expect(code).toBeTruthy();
		const tokens = await app.request.post('/api/mcp/oauth/token', {
			form: { grant_type: 'authorization_code', client_id, redirect_uri: callback, code_verifier: verifier, code: code! }
		});
		expect(tokens.status()).toBe(200);
		const { access_token } = await tokens.json();
		expect(access_token).toBeTruthy();
		const ping = () => app.request.post('/mcp', {
			headers: { Authorization: `Bearer ${access_token}` },
			data: { jsonrpc: '2.0', id: 1, method: 'ping' }
		});
		const response = await ping();
		expect(response.status()).toBe(200);
		expect(await response.json()).toMatchObject({ id: 1, result: {} });

		await go(app, '/settings#mcp');
		const client = app.getByRole('listitem').filter({ hasText: client_id });
		await expect(client).toContainText('1 today');
		await client.getByRole('button', { name: 'Revoke access' }).click();
		await app.getByRole('alertdialog').getByRole('button', { name: 'Revoke access' }).click();
		await expect(client).toContainText('Inactive');
		expect((await ping()).status()).toBe(401);
	});
}

test('consent still rejects cross-origin and origin-less form submissions', async ({ app }) => {
	for (const headers of [{}, { Origin: 'https://other.example.test' }]) {
		const res = await app.request.post('/mcp/authorize', { form: { decision: 'approve' }, headers });
		expect(res.status()).toBe(403);
	}
});
