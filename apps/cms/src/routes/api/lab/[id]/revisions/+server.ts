import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { requireIntegration } from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import {
	compareLabEntryWithLive,
	discardLabEntryDraft,
	listLabEntryRevisions,
	restoreLabEntryRevision
} from '#lib/server/lab.js';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'private, no-store' };

const restoreSchema = z
	.object({
		revision: z.number().int().nonnegative(),
		expectedUpdatedAt: z.number().int().nonnegative()
	})
	.strict();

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
	const [revisions, diff] = await Promise.all([
		listLabEntryRevisions(env.DB, event.params.id),
		compareLabEntryWithLive(env.DB, user.id, event.params.id)
	]);
	return json({ revisions, diff }, { headers });
};

export const POST: RequestHandler = async (event) => {
	const user = requireOwner(event);
	await requireIntegration(user.id, 'lab-publisher', 'Lab Publisher');
	const body = await parseBody(event, restoreSchema, 4096);
	const entry = await restoreLabEntryRevision(
		env.DB,
		user.id,
		event.params.id,
		body.revision,
		body.expectedUpdatedAt
	);
	return json({ entry }, { headers });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireOwner(event);
	await requireIntegration(user.id, 'lab-publisher', 'Lab Publisher');
	const raw = event.url.searchParams.get('expectedUpdatedAt');
	const expectedUpdatedAt = raw !== null ? Number(raw) : NaN;
	if (!Number.isInteger(expectedUpdatedAt) || expectedUpdatedAt < 0) {
		throw error(400, 'Missing or invalid expectedUpdatedAt');
	}
	const entry = await discardLabEntryDraft(env.DB, user.id, event.params.id, expectedUpdatedAt);
	return json({ entry }, { headers });
};
