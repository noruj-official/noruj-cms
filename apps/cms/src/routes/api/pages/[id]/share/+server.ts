import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { enableShareForPage, getShareForPage, revokeShareForPage } from '#lib/server/sharing.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json({ share: await getShareForPage(user.id, event.params.id) });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json({ share: await enableShareForPage(user.id, event.params.id) }, { status: 201 });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	await revokeShareForPage(user.id, event.params.id);
	return new Response(null, { status: 204 });
};
