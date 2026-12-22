import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { requireUser } from '#lib/server/http.js';
import { reindexRows } from '#lib/server/rows.js';
import { UUID_RE } from '#lib/schemas.js';
import type { RequestHandler } from './$types';

const bodySchema = z
	.object({ cursor: z.string().regex(UUID_RE).nullable().optional(), limit: z.number().int().min(1).max(5000).optional() })
	.strict();

// POST /api/maintenance/reindex-rows   { "cursor"?: string | null, "limit"?: 1..5000 }   (no body = start from the beginning)
// Rebuilds the search text of the signed-in user's database rows (select/multi-select option names, checklist text and row
// bodies are indexed since schema v2; older rows lack them). Idempotent and user-scoped: running it again changes nothing.
// Processes up to `limit` rows (default 1000) per call, in id order.
// -> { reindexed: number, next: string | null }  call again with { cursor: next } until next is null
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const declared = Number(event.request.headers.get('content-length') ?? 0);
	if (declared > 1000) error(413, 'payload too large');
	const text = (await event.request.text()).trim();
	if (text.length > 1000) error(413, 'payload too large');
	let raw: unknown = {};
	if (text) {
		try {
			raw = JSON.parse(text);
		} catch {
			error(400, 'invalid JSON');
		}
	}
	const body = bodySchema.safeParse(raw);
	if (!body.success) error(400, body.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
	return json(await reindexRows(user.id, body.data.cursor ?? null, body.data.limit), { headers: { 'Cache-Control': 'no-store' } });
};
