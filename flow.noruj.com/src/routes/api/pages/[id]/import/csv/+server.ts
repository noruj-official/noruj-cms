import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { importCsvIntoDatabase, previewCsvImport, readImportRequest } from '#lib/server/import.js';
import type { RequestHandler } from './$types';

// POST /api/pages/:id/import/csv  (multipart: file [+ mapping]; or a raw text body with ?filename= [&mapping=]; max 2 MB, 5,000 rows, 30 columns)
//   -> 201 { id, title, rows, columns, added_properties, skipped, warnings }
// Adds the file's rows to an EXISTING database. Without `mapping` columns are matched to properties by name and the rest become
// new properties. `mapping` is a JSON array with one entry per column: { target: "skip" | "new" | <property id>, type?: text |
// number | checkbox | date | url | select | multi_select } (type only for "new"). 413 when the rows would not fit in the database.
// POST ...?preview=1 -> 200 { rows, existing_rows, row_limit, columns: [{ index, name, inferred, samples, match }] } and writes nothing.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const req = await readImportRequest(event);
	if (event.url.searchParams.get('preview') === '1') return json(await previewCsvImport(user.id, event.params.id, req));
	return json(await importCsvIntoDatabase(user.id, event.params.id, req), { status: 201 });
};
