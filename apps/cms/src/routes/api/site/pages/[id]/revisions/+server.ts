import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { listPageRevisions, restorePageRevision } from '#lib/server/site-pages.js';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'private, no-store' };
const restore = z.object({
	revision: z.number().int().nonnegative(),
	expectedUpdatedAt: z.number().int().nonnegative()
}).strict();

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const revisions = await listPageRevisions(user.id, event.params.id);
	return json({ revisions }, { headers });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, restore, 4096);
	const result = await restorePageRevision(user.id, event.params.id, body.revision, body.expectedUpdatedAt);
	if (!result.ok) error(result.status, result.error);
	return json({ page: result.page }, { headers });
};
