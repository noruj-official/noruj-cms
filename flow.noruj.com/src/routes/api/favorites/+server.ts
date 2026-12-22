import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { listFavorites } from '#lib/server/navigation.js';
import type { RequestHandler } from './$types';

// GET /api/favorites -> PageSummary[]  the signed-in user's live favorites in their manual order (newly favorited pages last)
export const GET: RequestHandler = async (event) => {
	return json(await listFavorites(requireUser(event).id), { headers: { 'Cache-Control': 'no-store' } });
};
