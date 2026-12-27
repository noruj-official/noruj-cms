import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { registerOAuthClient, type RegisterClientInput } from '#mcp/oauth.js';

const HEADERS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'POST, OPTIONS',
	'access-control-allow-headers': 'Content-Type',
	'cache-control': 'no-store'
};

export const OPTIONS: RequestHandler = () => new Response(null, { status: 204, headers: HEADERS });

export const POST: RequestHandler = async ({ request }) => {
	let body: RegisterClientInput;
	try {
		body = (await request.json()) as RegisterClientInput;
	} catch {
		return json(
			{ error: 'invalid_request', error_description: 'Invalid JSON request body.' },
			{ status: 400, headers: HEADERS }
		);
	}

	const res = await registerOAuthClient(body);
	if (!res.ok) {
		return json(
			{ error: res.error, error_description: res.error_description },
			{ status: 400, headers: HEADERS }
		);
	}
	return json(res.client, { status: 201, headers: HEADERS });
};
