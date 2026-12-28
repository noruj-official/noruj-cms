import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	addIssueRelation,
	getIssueBlockedStatus,
	listIssueRelations,
	removeIssueRelation
} from '#lib/server/issue-relations.js';
import type { RequestHandler } from './$types';

const NO_STORE_HEADERS = { 'cache-control': 'private, no-store' };

const kindSchema = z.enum(['blocks', 'blocked_by']);

const createRelationSchema = z
	.object({
		sourceId: z.string().trim().min(1),
		targetId: z.string().trim().min(1),
		kind: kindSchema
	})
	.strict();

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const issueId = event.url.searchParams.get('issueId')?.trim() || undefined;

	const relations = await listIssueRelations(env.DB, user.id, issueId);
	if (issueId !== undefined) {
		const blockedStatus = await getIssueBlockedStatus(env.DB, user.id, issueId);
		return json({ relations, blockedStatus }, { headers: NO_STORE_HEADERS });
	}
	return json({ relations }, { headers: NO_STORE_HEADERS });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, createRelationSchema);
	const relation = await addIssueRelation(env.DB, user.id, body.sourceId, body.targetId, body.kind);
	return json({ relation }, { status: 201, headers: NO_STORE_HEADERS });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const sourceId = event.url.searchParams.get('sourceId')?.trim();
	const targetId = event.url.searchParams.get('targetId')?.trim();
	const kindRaw = event.url.searchParams.get('kind');
	if (!sourceId || !targetId || !kindRaw) {
		throw error(400, 'Missing sourceId, targetId, or kind');
	}
	const parsedKind = kindSchema.safeParse(kindRaw);
	if (!parsedKind.success) {
		throw error(400, 'Invalid kind');
	}
	const removed = await removeIssueRelation(env.DB, user.id, sourceId, targetId, parsedKind.data);
	return json({ removed }, { headers: NO_STORE_HEADERS });
};
