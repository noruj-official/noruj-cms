import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { listWebhookEvents } from '#lib/server/integrations/registry.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const id = event.params.id;
	if (!id || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) error(400, 'invalid integration id');
	const limitParam = Number(event.url.searchParams.get('limit') ?? 20);
	const limit = Number.isFinite(limitParam) ? limitParam : 20;
	const events = await listWebhookEvents(user.id, id, limit);
	return json({ events });
};
