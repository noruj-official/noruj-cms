import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireUser } from '#lib/server/http.js';
import { deleteContactMessage, listContactMessages } from '#lib/server/lab.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

function requireOwner(event: Parameters<RequestHandler>[0]) {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can access the contact inbox');
	}
	return user;
}

export const GET: RequestHandler = async (event) => {
	requireOwner(event);
	const messages = await listContactMessages(env.DB);
	return json({ messages });
};

export const DELETE: RequestHandler = async (event) => {
	requireOwner(event);
	const id = event.url.searchParams.get('id');
	if (!id) throw error(400, 'Missing id');
	await deleteContactMessage(env.DB, id);
	return json({ ok: true });
};
