import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { createSprintSchema, sprintStatusSchema } from '#lib/projects.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { createSprint, listSprints, setSprintStatus } from '#lib/server/projects.js';
import type { RequestHandler } from './$types';

const statusSchema = z.object({
	sprintId: z.string().trim().min(1),
	status: sprintStatusSchema
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = event.url.searchParams.get('pageId');
	if (!pageId) throw error(400, 'Missing pageId');
	const sprints = await listSprints(env.DB, user.id, pageId);
	return json({ sprints });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, createSprintSchema);
	const sprint = await createSprint(env.DB, user.id, body);
	return json({ sprint });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, statusSchema);
	await setSprintStatus(env.DB, user.id, body.sprintId, body.status);
	return json({ ok: true });
};
