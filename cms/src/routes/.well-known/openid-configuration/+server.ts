import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getAuthorizationServerMetadata } from '#mcp/oauth.js';

const HEADERS = {
	'access-control-allow-origin': '*',
	'cache-control': 'public, max-age=300'
};

export const GET: RequestHandler = ({ url }) => {
	return json(getAuthorizationServerMetadata(url.origin), { headers: HEADERS });
};

export const OPTIONS: RequestHandler = () => {
	return new Response(null, {
		status: 204,
		headers: { ...HEADERS, 'access-control-allow-methods': 'GET, OPTIONS' }
	});
};
