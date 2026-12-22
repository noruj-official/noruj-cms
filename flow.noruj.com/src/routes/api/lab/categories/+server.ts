import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { categoryInputSchema } from '#lib/noruj-lab.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { deleteLabCategory, listLabCategories, upsertLabCategory } from '#lib/server/noruj-lab.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	requireUser(event);
	const categories = await listLabCategories(env.DB);
	return json({ categories });
};

export const POST: RequestHandler = async (event) => {
	requireUser(event);
	const input = await parseBody(event, categoryInputSchema);
	const category = await upsertLabCategory(env.DB, input);
	return json({ category });
};

export const PATCH: RequestHandler = async (event) => {
	requireUser(event);
	const input = await parseBody(event, categoryInputSchema);
	const category = await upsertLabCategory(env.DB, input);
	return json({ category });
};

export const DELETE: RequestHandler = async (event) => {
	requireUser(event);
	const id = event.url.searchParams.get('id');
	if (!id) throw error(400, 'Missing id');
	await deleteLabCategory(env.DB, id);
	return json({ ok: true });
};
