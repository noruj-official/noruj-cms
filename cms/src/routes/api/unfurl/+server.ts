import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { unfurlSchema, unfurlUrl } from '#lib/server/unfurl.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	requireUser(event);
	const { url } = await parseBody(event, unfurlSchema, 4096);
	return json(await unfurlUrl(url));
};
