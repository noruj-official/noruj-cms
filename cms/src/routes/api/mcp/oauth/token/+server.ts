import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	exchangeAuthorizationCode,
	resolveOAuthClient,
	rotateRefreshToken,
	verifyClientAuth
} from '#mcp/oauth.js';

const HEADERS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'POST, OPTIONS',
	'access-control-allow-headers': 'Content-Type, Authorization',
	'cache-control': 'no-store',
	pragma: 'no-cache'
};

export const OPTIONS: RequestHandler = () => new Response(null, { status: 204, headers: HEADERS });

async function parseTokenParams(request: Request): Promise<URLSearchParams> {
	const ct = (request.headers.get('content-type') ?? '').toLowerCase();
	if (ct.includes('application/json')) {
		const obj = (await request.json()) as Record<string, unknown>;
		const params = new URLSearchParams();
		for (const [k, v] of Object.entries(obj)) {
			if (typeof v === 'string') params.set(k, v);
		}
		return params;
	}
	const text = await request.text();
	return new URLSearchParams(text);
}

function extractBasicClientId(request: Request): string | null {
	const auth = request.headers.get('authorization') ?? '';
	if (!auth.toLowerCase().startsWith('basic ')) return null;
	try {
		const decoded = atob(auth.slice(6).trim());
		const colon = decoded.indexOf(':');
		return colon >= 0 ? decoded.slice(0, colon) : decoded;
	} catch {
		return null;
	}
}

export const POST: RequestHandler = async ({ request, url }) => {
	let params: URLSearchParams;
	try {
		params = await parseTokenParams(request);
	} catch {
		return json(
			{ error: 'invalid_request', error_description: 'Could not parse token request body.' },
			{ status: 400, headers: HEADERS }
		);
	}

	const grantType = params.get('grant_type') ?? '';
	const clientId = params.get('client_id') || extractBasicClientId(request) || '';
	const clientSecret = params.get('client_secret');
	const resource = params.get('resource') ?? undefined;

	if (!clientId) {
		return json(
			{ error: 'invalid_client', error_description: 'Missing client_id.' },
			{ status: 401, headers: HEADERS }
		);
	}

	const client = await resolveOAuthClient(clientId);
	if (!client) {
		return json(
			{ error: 'invalid_client', error_description: 'Unknown OAuth client.' },
			{ status: 401, headers: HEADERS }
		);
	}

	const clientOk = await verifyClientAuth(client, request, clientSecret);
	if (!clientOk) {
		return json(
			{ error: 'invalid_client', error_description: 'Invalid client credentials.' },
			{ status: 401, headers: HEADERS }
		);
	}

	if (grantType === 'authorization_code') {
		const code = params.get('code') ?? '';
		const redirectUri = params.get('redirect_uri') ?? '';
		const codeVerifier = params.get('code_verifier') ?? '';
		if (!code || !redirectUri || !codeVerifier) {
			return json(
				{ error: 'invalid_request', error_description: 'Missing code, redirect_uri, or code_verifier.' },
				{ status: 400, headers: HEADERS }
			);
		}
		const res = await exchangeAuthorizationCode({
			code,
			clientId,
			redirectUri,
			codeVerifier,
			resource,
			requestOrigin: url.origin
		});
		if (!res.ok) {
			return json(
				{ error: res.error, error_description: res.error_description },
				{ status: res.error === 'access_denied' ? 403 : 400, headers: HEADERS }
			);
		}
		return json(res.tokens, { status: 200, headers: HEADERS });
	}

	if (grantType === 'refresh_token') {
		const refreshToken = params.get('refresh_token') ?? '';
		if (!refreshToken) {
			return json(
				{ error: 'invalid_request', error_description: 'Missing refresh_token.' },
				{ status: 400, headers: HEADERS }
			);
		}
		const res = await rotateRefreshToken({
			refreshToken,
			clientId,
			resource,
			requestOrigin: url.origin
		});
		if (!res.ok) {
			return json(
				{ error: res.error, error_description: res.error_description },
				{ status: res.error === 'access_denied' ? 403 : 400, headers: HEADERS }
			);
		}
		return json(res.tokens, { status: 200, headers: HEADERS });
	}

	return json(
		{ error: 'unsupported_grant_type', error_description: 'Supported grants: authorization_code, refresh_token.' },
		{ status: 400, headers: HEADERS }
	);
};
