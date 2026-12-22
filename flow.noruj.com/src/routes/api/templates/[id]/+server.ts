import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { deleteTemplate, getTemplate } from '#lib/server/templates.js';
import type { RequestHandler } from './$types';

// GET    /api/templates/:id -> { ...TemplateSummary, payload }   a built-in template (id "builtin-...") or one of your own
// DELETE /api/templates/:id -> 204   only your own (404 for anyone else's, 400 for a built-in one)
export const GET: RequestHandler = async (event) => {
	const { summary, payload } = await getTemplate(requireUser(event).id, event.params.id);
	return json({ ...summary, payload }, { headers: { 'Cache-Control': 'no-store' } });
};

export const DELETE: RequestHandler = async (event) => {
	await deleteTemplate(requireUser(event).id, event.params.id);
	return new Response(null, { status: 204 });
};
