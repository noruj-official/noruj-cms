import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { favoritesOrderSchema, setFavoritesOrder } from '#lib/server/navigation.js';
import type { RequestHandler } from './$types';

// PUT { ids: uuid[] } -> 200 PageSummary[]  the new order. `ids` are live favorites of the caller in the wanted order
// (unique); favorites left out follow in their old order. 400 for a malformed body, 404 for an id that is not one of the
// caller's live favorites (someone else's page included).
export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const { ids } = await parseBody(event, favoritesOrderSchema, 100_000);
	return json(await setFavoritesOrder(user.id, ids), { headers: { 'Cache-Control': 'no-store' } });
};
