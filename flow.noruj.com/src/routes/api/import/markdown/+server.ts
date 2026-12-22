import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { importMarkdownPage, readImportRequest } from '#lib/server/import.js';
import type { RequestHandler } from './$types';

// POST /api/import/markdown  (multipart: file [+ parent_id]; or a raw text body with ?filename= [&parent_id=]; max 2 MB)
//   -> 201 { id, title, kind: 'doc', url, warnings: string[], dropped_images }
// A new document page: title from the first level-1 heading (else the file name). `parent_id` must be one of the user's own
// (live) documents. Only images stored in this workspace (/api/files/...) are kept; links are limited to http(s)/mailto.
// 4xx answers are { message } with the real reason (400 unreadable/invalid, 413 too large, 415 not text).
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const req = await readImportRequest(event);
	return json(await importMarkdownPage(user.id, req), { status: 201 });
};
