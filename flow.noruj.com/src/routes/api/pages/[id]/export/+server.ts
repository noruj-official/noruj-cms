import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { requireUser } from '#lib/server/http.js';
import { exportPage } from '#lib/server/export.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const formatSchema = z.enum(['md', 'html', 'txt', 'csv']).optional();

// GET /api/pages/:id/export?format=md    -> a document as Markdown (the title becomes the first heading)
// GET /api/pages/:id/export?format=html  -> a document as one self-contained HTML file (escaped, no scripts, images as
//                                           relative /api/files/<key> references)
// GET /api/pages/:id/export?format=txt   -> a document as plain text
// GET /api/pages/:id/export?format=csv   -> a database as CSV (header = property names, one record per row)
// GET /api/pages/:id/export?format=csv&view=<viewId> -> only what that view shows: its filter, sorts, hidden / ordered properties
// `format` may be left out (documents -> md, databases -> csv). Always `Content-Disposition: attachment` with
// `Content-Security-Policy: default-src 'none'; sandbox`. 404: not yours / trashed / unknown. 400: wrong format for the
// kind of page, or an unknown format.
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id)) error(404, 'page not found');
	const format = formatSchema.safeParse(event.url.searchParams.get('format') ?? undefined);
	if (!format.success) error(400, 'format must be md, html, txt or csv');
	const view = event.url.searchParams.get('view');
	if (view !== null && !/^[a-zA-Z0-9_-]{1,40}$/.test(view)) error(400, 'view must be a view id');
	return exportPage(user.id, event.params.id, format.data, view ?? undefined);
};
