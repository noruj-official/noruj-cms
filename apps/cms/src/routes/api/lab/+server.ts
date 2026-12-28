import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { labPublishInputSchema, labStatusSchema } from '#lib/lab.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { requireIntegration } from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import {
	deleteLabEntry,
	getEditorialLabEntry,
	listLabEntries,
	publishLabEntry,
	setLabEntryStatus
} from '#lib/server/lab.js';
import type { RequestHandler } from './$types';

const statusPatchSchema = z.object({
	id: z.string().trim().min(1),
	expectedUpdatedAt: z.number().int().nonnegative().optional(),
	status: labStatusSchema
});

function requireOwner(event: Parameters<RequestHandler>[0]) {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can manage Lab posts');
	}
	return user;
}

export const GET: RequestHandler = async (event) => {
	const user = requireOwner(event);
	await requireIntegration(user.id, 'lab-publisher', 'Lab Publisher');
	const sourceRowId = event.url.searchParams.get('sourceRowId');
	if (sourceRowId) {
		const entry = await getEditorialLabEntry(env.DB, user.id, 'source_row_id', sourceRowId);
		return json({ entry });
	}
	const sourcePageId = event.url.searchParams.get('sourcePageId');
	if (sourcePageId) {
		const entry = await getEditorialLabEntry(env.DB, user.id, 'source_page_id', sourcePageId);
		return json({ entry });
	}
	const entries = await listLabEntries(env.DB, user.id);
	return json({ entries });
};

export const POST: RequestHandler = async (event) => {
	const user = requireOwner(event);
	await requireIntegration(user.id, 'lab-publisher', 'Lab Publisher');
	const input = await parseBody(event, labPublishInputSchema);
	const entry = await publishLabEntry(env.DB, user.id, input);
	return json({ entry });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireOwner(event);
	await requireIntegration(user.id, 'lab-publisher', 'Lab Publisher');
	const input = await parseBody(event, statusPatchSchema);
	const entry = await setLabEntryStatus(env.DB, input.id, input.status, user.id, input.expectedUpdatedAt);
	return json({ ok: true, entry });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireOwner(event);
	await requireIntegration(user.id, 'lab-publisher', 'Lab Publisher');
	const id = event.url.searchParams.get('id');
	if (!id) throw error(400, 'Missing id');
	await deleteLabEntry(env.DB, id);
	return json({ ok: true });
};
