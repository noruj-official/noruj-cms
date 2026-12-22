import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { searchWorkspace } from '#lib/server/search.js';
import type { RequestHandler } from './$types';

// GET /api/search?q=words&limit=20 -> SearchHit[]  (pages and database rows of the signed-in user)
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const q = event.url.searchParams.get('q');
	if (q === null) error(400, 'missing q');
	const limit = event.url.searchParams.get('limit');
	return json(await searchWorkspace(user.id, q, limit === null ? 20 : Number(limit)), { headers: { 'Cache-Control': 'no-store' } });
};
