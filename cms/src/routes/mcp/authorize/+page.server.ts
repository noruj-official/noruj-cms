import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { env } from 'cloudflare:workers';
import {
	createAuthorizationCode,
	getMcpResourceUrl,
	isAuthorizedMcpOwner,
	isValidRedirectUri,
	normalizeResourceUri,
	resolveOAuthClient,
	sanitizeRequestedScope
} from '#mcp/oauth.js';

interface AuthRequestParams {
	clientId: string;
	redirectUri: string;
	responseType: string;
	state: string;
	scope: string;
	resource: string;
	codeChallenge: string;
	codeChallengeMethod: string;
}

function parseParams(sp: URLSearchParams, origin: string): AuthRequestParams {
	const defaultResource = getMcpResourceUrl(origin);
	return {
		clientId: (sp.get('client_id') ?? '').trim(),
		redirectUri: (sp.get('redirect_uri') ?? '').trim(),
		responseType: (sp.get('response_type') ?? '').trim(),
		state: sp.get('state') ?? '',
		scope: sanitizeRequestedScope(sp.get('scope')),
		resource: normalizeResourceUri(sp.get('resource'), defaultResource),
		codeChallenge: (sp.get('code_challenge') ?? '').trim(),
		codeChallengeMethod: (sp.get('code_challenge_method') ?? '').trim()
	};
}

function buildErrorRedirect(redirectUri: string, err: string, desc: string, state: string): string {
	const u = new URL(redirectUri);
	u.searchParams.set('error', err);
	u.searchParams.set('error_description', desc);
	if (state) u.searchParams.set('state', state);
	return u.toString();
}

export const load: PageServerLoad = async ({ url, locals }) => {
	const user = locals.user;
	if (!user) redirect(303, '/login');

	const p = parseParams(url.searchParams, url.origin);
	if (!p.clientId || !p.redirectUri || !isValidRedirectUri(p.redirectUri)) {
		error(400, 'Invalid OAuth request: missing or disallowed client_id / redirect_uri.');
	}
	if (p.responseType !== 'code') {
		error(400, 'Unsupported response_type. Only "code" is supported.');
	}
	if (!p.codeChallenge || p.codeChallengeMethod !== 'S256') {
		error(400, 'PKCE with code_challenge_method=S256 is required.');
	}

	const client = await resolveOAuthClient(p.clientId);
	if (!client) {
		error(400, 'Unknown OAuth client.');
	}
	if (!client.redirect_uris.includes(p.redirectUri)) {
		error(400, 'redirect_uri does not match registered client.');
	}

	const isOwner = isAuthorizedMcpOwner(user.email);
	return {
		appName: env.APP_NAME || 'Noruj CMS',
		client: {
			id: client.client_id,
			name: client.client_name
		},
		user: {
			email: user.email,
			name: user.name
		},
		isOwner,
		scope: p.scope,
		resource: p.resource,
		redirectUri: p.redirectUri,
		state: p.state,
		codeChallenge: p.codeChallenge,
		codeChallengeMethod: p.codeChallengeMethod
	};
};

export const actions: Actions = {
	default: async ({ request, url, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/login');

		const form = await request.formData();
		const decision = String(form.get('decision') ?? 'deny');
		const p = parseParams(url.searchParams, url.origin);

		if (!p.clientId || !p.redirectUri || !isValidRedirectUri(p.redirectUri)) {
			error(400, 'Invalid OAuth authorization request.');
		}
		const client = await resolveOAuthClient(p.clientId);
		if (!client || !client.redirect_uris.includes(p.redirectUri)) {
			error(400, 'Invalid OAuth client or redirect_uri.');
		}

		if (decision !== 'approve') {
			redirect(303, buildErrorRedirect(p.redirectUri, 'access_denied', 'Owner denied access.', p.state), {
				external: true
			});
		}
		if (!isAuthorizedMcpOwner(user.email)) {
			redirect(
				303,
				buildErrorRedirect(
					p.redirectUri,
					'access_denied',
					'Only the configured ADMIN_EMAIL owner may authorize MCP access.',
					p.state
				),
				{ external: true }
			);
		}
		if (!p.codeChallenge || p.codeChallengeMethod !== 'S256') {
			redirect(
				303,
				buildErrorRedirect(p.redirectUri, 'invalid_request', 'PKCE S256 is required.', p.state),
				{ external: true }
			);
		}

		const code = await createAuthorizationCode({
			clientId: client.client_id,
			userId: user.id,
			redirectUri: p.redirectUri,
			scope: p.scope,
			resource: p.resource,
			codeChallenge: p.codeChallenge
		});

		const target = new URL(p.redirectUri);
		target.searchParams.set('code', code);
		if (p.state) target.searchParams.set('state', p.state);
		redirect(303, target.toString(), { external: true });
	}
};
