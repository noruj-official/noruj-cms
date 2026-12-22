import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { DEFAULT_RECENTS, listRecents, recentsLimitSchema } from '#lib/server/navigation.js';
import type { RequestHandler } from './$types';

// GET /api/recents?limit=10 -> (PageSummary & { opened_at })[]  pages the user OPENED, newest first, live pages only (1..50)
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const raw = event.url.searchParams.get('limit');
	let limit = DEFAULT_RECENTS;
	if (raw !== null) {
		const parsed = recentsLimitSchema.safeParse(raw);
		if (!parsed.success) error(400, 'limit must be a whole number from 1 to 50');
		limit = parsed.data;
	}
	return json(await listRecents(user.id, limit), { headers: { 'Cache-Control': 'no-store' } });
};
