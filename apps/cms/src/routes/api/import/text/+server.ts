import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { importTextPage, readImportRequest } from '#lib/server/import.js';
import type { RequestHandler } from './$types';

// POST /api/import/text  (multipart: file [+ parent_id]; or a raw text body with ?filename= [&parent_id=]; max 2 MB)
//   -> 201 { id, title, kind: 'doc', url, warnings: string[], paragraphs }
// A new document page from a plain text file: the title is the file name, every block of lines (blocks are separated by
// blank lines) becomes one paragraph, and nothing is read as Markdown. 400 empty file, 413 too large, 415 not text.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const req = await readImportRequest(event);
	return json(await importTextPage(user.id, req), { status: 201 });
};
