import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { createTemplateFromPage, createTemplateSchema, listBuiltinTemplates, listUserTemplates } from '#lib/server/templates.js';
import type { RequestHandler } from './$types';

// GET  /api/templates -> { builtin: TemplateSummary[], mine: TemplateSummary[] }   (no content; mine = newest first)
// POST /api/templates { page_id, name?, description? } -> 201 TemplateSummary
//   Saves a snapshot of one of the user's own live pages (a document, or a database with up to 500 rows) as a template.
//   404 not yours / trashed / unknown, 409 more than 50 templates, 413 too large (1.5 MB) or more than 500 rows.
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json({ builtin: listBuiltinTemplates(), mine: await listUserTemplates(user.id) }, { headers: { 'Cache-Control': 'no-store' } });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const input = await parseBody(event, createTemplateSchema, 10_000);
	return json(await createTemplateFromPage(user.id, input), { status: 201 });
};
