import type { RequestHandler } from './$types';
import { revokeToken } from '#mcp/oauth.js';

const HEADERS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'POST, OPTIONS',
	'access-control-allow-headers': 'Content-Type, Authorization',
	'cache-control': 'no-store'
};

export const OPTIONS: RequestHandler = () => new Response(null, { status: 204, headers: HEADERS });

export const POST: RequestHandler = async ({ request }) => {
	try {
		const text = await request.text();
		const params = new URLSearchParams(text);
		const token = params.get('token') ?? '';
		if (token) await revokeToken(token);
	} catch {
		// RFC 7009: always return 200 OK even for unknown/invalid tokens
	}
	return new Response(null, { status: 200, headers: HEADERS });
};
