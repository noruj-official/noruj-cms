import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { useTemplate, useTemplateSchema } from '#lib/server/templates.js';
import type { RequestHandler } from './$types';

// POST /api/templates/:id/use { parent_id?: uuid | null } (the body may be empty) -> 201 { id, kind, title, url }
// Creates a NEW page from a built-in template or one of your own (a database gets its schema and sample rows) and never
// changes the template. `parent_id` must be one of your live documents (400 otherwise).
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const text = (await event.request.clone().text()).trim();
	const body = text === '' ? {} : await parseBody(event, useTemplateSchema, 1_000);
	return json(await useTemplate(user.id, event.params.id, body.parent_id ?? null), { status: 201 });
};
