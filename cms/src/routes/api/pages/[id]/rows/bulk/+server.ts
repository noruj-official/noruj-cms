import { error, json } from '@sveltejs/kit';
import { bulkRowsSchema } from '#lib/schemas.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { bulkRows } from '#lib/server/rows.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'page not found'));

// POST /api/pages/:id/rows/bulk { delete?: uuid[], update?: { id, props }[] }  (at most 200 rows in all)
//   -> { deleted: number, updated: RowSummary[] }
// All or nothing: every edit is checked first and the changes run as one transaction. Ids in `delete` that are not rows of
// this database are ignored (the count says how many rows really went); an unknown id in `update` is a 404 and nothing changes.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = id(event.params.id);
	const input = await parseBody(event, bulkRowsSchema, 2_000_000);
	return json(await bulkRows(user.id, pageId, input));
};
