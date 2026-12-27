import { error, json } from '@sveltejs/kit';
import { createRowSchema } from '#lib/schemas.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { createRow, listRows } from '#lib/server/rows.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'page not found'));

// GET /api/pages/:id/rows -> RowSummary[]  (position order, at most 5,000; NO bodies: `has_content` says whether a row has one)
export const GET: RequestHandler = async (event) => json(await listRows(requireUser(event).id, id(event.params.id)));

// POST /api/pages/:id/rows { id?, props?, content?, icon?, cover?, before_id?, after_id? } -> 201 RowFull
// With `id` the call is idempotent: the same id in the same database answers 200 with the existing row (409 when the id
// belongs to a row anywhere else). The 5,000-row limit answers 409 "row limit reached". The values (props) take up to
// 200 KB and the body (content) up to 1.5 MB.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = id(event.params.id);
	const input = await parseBody(event, createRowSchema, 1_800_000);
	const { row, created } = await createRow(user.id, pageId, input);
	return json(row, { status: created ? 201 : 200 });
};
