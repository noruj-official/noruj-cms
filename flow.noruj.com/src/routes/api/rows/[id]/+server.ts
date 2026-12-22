import { error, json } from '@sveltejs/kit';
import { updateRowSchema } from '#lib/schemas.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { deleteRow, getRow, updateRow } from '#lib/server/rows.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'row not found'));

// GET /api/rows/:id -> RowFull (with the body)
export const GET: RequestHandler = async (event) => json(await getRow(requireUser(event).id, id(event.params.id)));

// PATCH /api/rows/:id { props?, content?, position?, icon?, cover? } -> RowFull
// props merge cell by cell (null clears a cell); a position-only change does not touch `updated_at`.
export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const rowId = id(event.params.id);
	const patch = await parseBody(event, updateRowSchema, 2_000_000);
	return json(await updateRow(user.id, rowId, patch));
};

// DELETE /api/rows/:id            -> 204
// DELETE /api/rows/:id?return=1   -> 200 with the deleted row (RowFull), so the client can put it back (undo)
export const DELETE: RequestHandler = async (event) => {
	const wantRow = event.url.searchParams.get('return') === '1';
	const row = await deleteRow(requireUser(event).id, id(event.params.id), wantRow);
	return row ? json(row) : new Response(null, { status: 204 });
};
