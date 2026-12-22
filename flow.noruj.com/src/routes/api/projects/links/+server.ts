import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { linkDocAndIssue, listLinkedDocsForProject, listLinkedIssuesForDoc, unlinkDocAndIssue } from '#lib/server/projects.js';
import type { RequestHandler } from './$types';

const linkSchema = z.object({
	pageId: z.string().trim().min(1),
	rowId: z.string().trim().min(1)
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const databaseId = event.url.searchParams.get('databaseId');
	if (databaseId) {
		const docs = await listLinkedDocsForProject(env.DB, user.id, databaseId);
		return json({ docs });
	}
	const pageId = event.url.searchParams.get('pageId');
	if (!pageId) throw error(400, 'Missing pageId or databaseId');
	const links = await listLinkedIssuesForDoc(env.DB, user.id, pageId);
	return json({ links });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, linkSchema);
	await linkDocAndIssue(env.DB, user.id, body.pageId, body.rowId);
	return json({ ok: true });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = event.url.searchParams.get('pageId');
	const rowId = event.url.searchParams.get('rowId');
	if (!pageId || !rowId) throw error(400, 'Missing pageId or rowId');
	await unlinkDocAndIssue(env.DB, user.id, pageId, rowId);
	return json({ ok: true });
};
