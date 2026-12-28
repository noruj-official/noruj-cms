import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { categoryInputSchema, taxonomyLabelsSchema } from '#lib/lab.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { deleteLabCategory, listLabCategories, upsertLabCategory } from '#lib/server/lab.js';
import { getTaxonomyLabels, saveTaxonomyLabels } from '#lib/server/site-settings.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const [categories, categoryLabels] = await Promise.all([
		listLabCategories(env.DB),
		getTaxonomyLabels(user.id)
	]);
	return json({ categories, categoryLabels });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage categories');
	const input = await parseBody(event, categoryInputSchema);
	const category = await upsertLabCategory(env.DB, input);
	return json({ category });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage categories');
	const input = await parseBody(event, categoryInputSchema);
	const category = await upsertLabCategory(env.DB, input);
	return json({ category });
};

export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const input = await parseBody(event, taxonomyLabelsSchema);
	const categoryLabels = await saveTaxonomyLabels(user.id, input);
	return json({ categoryLabels });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage categories');
	const id = event.url.searchParams.get('id');
	if (!id) throw error(400, 'Missing id');
	await deleteLabCategory(env.DB, id);
	return json({ ok: true });
};
