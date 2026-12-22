import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { duplicateRow } from '#lib/server/rows.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'row not found'));

// POST /api/rows/:id/duplicate -> 201 RowFull: a copy (values, body, icon, cover) placed right after the original.
export const POST: RequestHandler = async (event) => json(await duplicateRow(requireUser(event).id, id(event.params.id)), { status: 201 });
