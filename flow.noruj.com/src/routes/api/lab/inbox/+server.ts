import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireUser } from '#lib/server/http.js';
import { deleteContactMessage, listContactMessages } from '#lib/server/noruj-lab.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	requireUser(event);
	const messages = await listContactMessages(env.DB);
	return json({ messages });
};

export const DELETE: RequestHandler = async (event) => {
	requireUser(event);
	const id = event.url.searchParams.get('id');
	if (!id) throw error(400, 'Missing id');
	await deleteContactMessage(env.DB, id);
	return json({ ok: true });
};
