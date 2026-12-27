import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthorizationCode } from '#mcp/oauth.js';
import { actions } from './+page.server.js';
import type { RequestEvent } from './$types';

vi.mock('cloudflare:workers', () => ({ env: { ALLOWED_EMAILS: 'owner@example.test' } }));
vi.mock('#mcp/oauth.js', async (original) => ({
	...(await original<typeof import('#mcp/oauth.js')>()),
	resolveOAuthClient: async () => ({
		client_id: 'client',
		redirect_uris: ['https://client.example.test/callback?from=app', 'test.example.app://callback']
	}),
	createAuthorizationCode: vi.fn(async () => 'one-time-code')
}));

const state = 'opaque+/&=state';
const callback = 'https://client.example.test/callback?from=app';

function submit(decision: string, params: Record<string, string> = {}, email = 'owner@example.test') {
	const url = new URL('https://cms.example.test/mcp/authorize');
	url.search = new URLSearchParams({
		client_id: 'client', redirect_uri: callback, response_type: 'code', state,
		code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', ...params
	}).toString();
	const request = new Request(url, { method: 'POST', body: new URLSearchParams({ decision }) });
	return actions.default({ url, request, locals: { user: { id: 'owner', email } } } as RequestEvent);
}

describe('MCP authorization callbacks under form-action self', () => {
	beforeEach(() => vi.clearAllMocks());

	it.each([callback, 'test.example.app://callback'])('completes the POST before navigating to %s', async (redirect_uri) => {
		const result = await submit('approve', { redirect_uri });
		const expected = new URL(redirect_uri);
		expected.searchParams.set('code', 'one-time-code');
		expected.searchParams.set('state', state);
		expect(result.callbackUrl).toBe(expected.toString());
		expect(createAuthorizationCode).toHaveBeenCalledWith(expect.objectContaining({
			userId: 'owner', clientId: 'client', redirectUri: redirect_uri
		}));
	});

	it('preserves state and never issues codes on denial or invalid requests', async () => {
		for (const response of [
			await submit('deny'),
			await submit('approve', {}, 'other@example.test'),
			await submit('approve', { code_challenge_method: 'plain' })
		]) {
			const url = new URL(response.callbackUrl);
			expect(url.searchParams.get('state')).toBe(state);
			expect(url.searchParams.has('error')).toBe(true);
			expect(url.searchParams.has('code')).toBe(false);
		}
		expect(createAuthorizationCode).not.toHaveBeenCalled();
	});

	it('rejects unregistered destinations before constructing a callback', async () => {
		await expect(submit('approve', { redirect_uri: 'https://other.example.test/' })).rejects.toMatchObject({ status: 400 });
		expect(createAuthorizationCode).not.toHaveBeenCalled();
	});
});
