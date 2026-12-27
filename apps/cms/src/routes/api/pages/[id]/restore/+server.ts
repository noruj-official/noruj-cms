import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { restorePage } from '#lib/server/workspace.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id)) error(404, 'page not found');
	return json(await restorePage(user.id, event.params.id));
};
