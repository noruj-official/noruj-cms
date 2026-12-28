import { env } from 'cloudflare:workers';
import { isIntegrationEnabled } from '#lib/server/integrations/registry.js';
import { recordMcpRequest } from '#lib/server/mcp-usage.js';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	buildWwwAuthenticateHeader,
	resolveMcpBearerUser
} from '#mcp/oauth.js';
import {
	DEFAULT_PROTOCOL_VERSION,
	handleJsonRpcMessage
} from '#mcp/protocol.js';

const CORS_HEADERS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
	'access-control-allow-headers': 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Accept',
	'access-control-expose-headers': 'WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version'
};

function unauthorized(request: Request, errorDescription = 'Authentication required') {
	const origin = new URL(request.url).origin;
	return json(
		{
			jsonrpc: '2.0',
			id: null,
			error: {
				code: -32001,
				message: errorDescription
			}
		},
		{
			status: 401,
			headers: {
				...CORS_HEADERS,
				'www-authenticate': buildWwwAuthenticateHeader(origin, {
					error: 'invalid_token',
					errorDescription,
					scope: 'cms:all'
				}),
				'cache-control': 'no-store'
			}
		}
	);
}

export const OPTIONS: RequestHandler = () => {
	return new Response(null, { status: 204, headers: CORS_HEADERS });
};

function isFailure(response: Awaited<ReturnType<typeof handleJsonRpcMessage>>) {
	const result = response?.result;
	return Boolean(response?.error || (result && typeof result === 'object' && 'isError' in result && result.isError));
}

export const POST: RequestHandler = async ({ request }) => {
	const user = await resolveMcpBearerUser(request);
	if (!user) return unauthorized(request, 'Valid OAuth Bearer token required for Noruj CMS MCP.');
	if (!(await isIntegrationEnabled(user.id, 'mcp'))) {
		return json(
			{ jsonrpc: '2.0', id: null, error: { code: -32003, message: 'MCP integration is disabled.' } },
			{ status: 403, headers: { ...CORS_HEADERS, 'cache-control': 'no-store' } }
		);
	}

	let failed = true;
	try {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return json(
				{ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } },
				{ status: 400, headers: { ...CORS_HEADERS, 'cache-control': 'no-store' } }
			);
		}

		const sessionId = request.headers.get('mcp-session-id') || crypto.randomUUID();
		const headers = {
			...CORS_HEADERS,
			'content-type': 'application/json',
			'cache-control': 'no-store',
			'mcp-session-id': sessionId,
			'mcp-protocol-version': request.headers.get('mcp-protocol-version') || DEFAULT_PROTOCOL_VERSION
		};

		if (Array.isArray(body)) {
			const responses = (await Promise.all(body.map((item) => handleJsonRpcMessage(item, user)))).filter(
				(r): r is NonNullable<typeof r> => r !== null
			);
			failed = responses.some(isFailure);
			if (responses.length === 0) {
				return new Response(null, { status: 202, headers: CORS_HEADERS });
			}
			return new Response(JSON.stringify(responses), { status: 200, headers });
		}

		const result = await handleJsonRpcMessage(body, user);
		failed = isFailure(result);
		if (result === null) {
			return new Response(null, { status: 202, headers: CORS_HEADERS });
		}
		return new Response(JSON.stringify(result), { status: 200, headers });
	} finally {
		await recordMcpRequest(env.DB, user.id, user.clientId, failed).catch(() => {
			console.warn('MCP usage counter unavailable');
		});
	}
};

export const GET: RequestHandler = async ({ request }) => {
	const user = await resolveMcpBearerUser(request);
	if (!user) return unauthorized(request);
	// Stateless Streamable HTTP server: server-initiated SSE stream not required.
	return new Response('Method Not Allowed: use POST for MCP Streamable HTTP requests.', {
		status: 405,
		headers: { ...CORS_HEADERS, allow: 'POST, DELETE, OPTIONS' }
	});
};

export const DELETE: RequestHandler = async ({ request }) => {
	const user = await resolveMcpBearerUser(request);
	if (!user) return unauthorized(request);
	return new Response(null, { status: 204, headers: CORS_HEADERS });
};
