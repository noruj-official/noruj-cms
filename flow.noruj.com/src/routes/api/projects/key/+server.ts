import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { allocateIssueKey, enableProjectKey } from '#lib/server/projects.js';
import type { RequestHandler } from './$types';

const enableSchema = z.object({
	pageId: z.string().trim().min(1),
	projectKey: z.string().trim().min(2).max(8)
});

const allocateSchema = z.object({
	pageId: z.string().trim().min(1),
	rowId: z.string().trim().min(1)
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = event.url.searchParams.get('pageId');
	if (!pageId) throw error(400, 'Missing pageId');
	const row = await env.DB.prepare(
		`SELECT project_key, next_issue_number FROM pages WHERE id = ? AND user_id = ? AND kind = 'database'`
	)
		.bind(pageId, user.id)
		.first<{ project_key: string | null; next_issue_number: number }>();
	if (!row) throw error(404, 'Database not found');
	return json({
		projectKey: row.project_key,
		nextIssueNumber: row.next_issue_number ?? 1
	});
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, enableSchema);
	const result = await enableProjectKey(env.DB, user.id, body.pageId, body.projectKey);
	return json(result);
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, allocateSchema);
	const key = await allocateIssueKey(env.DB, user.id, body.pageId);
	if (!key) throw error(400, 'Project key is not enabled on this database');
	await env.DB.prepare(`UPDATE db_rows SET issue_key = ? WHERE id = ? AND page_id = ? AND user_id = ?`)
		.bind(key, body.rowId, body.pageId, user.id)
		.run();
	return json({ issueKey: key });
};
