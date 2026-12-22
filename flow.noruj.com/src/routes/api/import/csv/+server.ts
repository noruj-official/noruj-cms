import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { importCsvDatabase, previewCsvImport, readImportRequest } from '#lib/server/import.js';
import type { RequestHandler } from './$types';

// POST /api/import/csv  (multipart: file [+ parent_id]; or a raw text body with ?filename= [&parent_id=]; max 2 MB,
// 5,000 rows, 30 columns) -> 201 { id, title, kind: 'database', url, rows, columns, warnings: string[] }
// A new database page: the first row names the properties, the first column is the title property, and every other
// column becomes number / checkbox / date (ISO) when ALL its values fit, otherwise text.
// Optional `types` (multipart field or ?types=): a JSON array with one entry per column, null (keep the inferred type) or one of
// text | number | checkbox | date | url. ?preview=1 answers 200 { rows, columns: [{ index, name, inferred, samples, match: null }] } and creates nothing.
// 4xx answers are { message } with the real reason (400 unreadable/invalid, 413 too large, 415 not text).
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const req = await readImportRequest(event);
	if (event.url.searchParams.get('preview') === '1') return json(await previewCsvImport(user.id, null, req));
	return json(await importCsvDatabase(user.id, req), { status: 201 });
};
