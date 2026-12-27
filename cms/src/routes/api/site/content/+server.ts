import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { getSiteContent, saveSiteContent } from '#lib/server/site-content.js';
import type { RequestHandler } from './$types';

const MAX_BODY_BYTES = 256_000;

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const content = await getSiteContent(user.id);
	return json({ content });
};

export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const declared = Number(event.request.headers.get('content-length') ?? 0);
	if (declared > MAX_BODY_BYTES) error(413, 'Payload too large');

	const text = await event.request.text();
	if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
		error(413, 'Payload too large');
	}

	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		error(400, 'Invalid JSON body');
	}

	const content = await saveSiteContent(user.id, raw);
	return json({ content });
};
