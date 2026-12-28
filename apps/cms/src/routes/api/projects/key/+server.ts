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
		`SELECT project_key, next_issue_number FROM pages WHERE id = ? AND user_id = ? AND kind = 'project'`
	)
		.bind(pageId, user.id)
		.first<{ project_key: string | null; next_issue_number: number }>();
	if (!row) throw error(404, 'Project not found');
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
	const target = await env.DB.prepare(
		`SELECT r.issue_key, p.trashed_at,
		        COALESCE(CASE WHEN json_valid(s.settings) THEN json_extract(s.settings, '$.locked') = 1 END, 0) AS locked
		   FROM db_rows r
		   JOIN pages p ON p.id = r.page_id AND p.user_id = r.user_id
		   LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
		  WHERE r.id = ? AND r.page_id = ? AND r.user_id = ?`
	)
		.bind(body.rowId, body.pageId, user.id)
		.first<{ issue_key: string | null; trashed_at: number | null; locked: number }>();
	if (!target) throw error(404, 'Row not found');
	if (target.trashed_at !== null) throw error(409, 'Project is in the trash');
	if (target.locked === 1) throw error(423, 'This project is locked');
	if (target.issue_key) return json({ issueKey: target.issue_key });

	const key = await allocateIssueKey(env.DB, user.id, body.pageId);
	if (!key) throw error(400, 'Project key is not enabled on this project');
	await env.DB.prepare(
		`UPDATE db_rows SET issue_key = ? WHERE id = ? AND page_id = ? AND user_id = ? AND issue_key IS NULL`
	)
		.bind(key, body.rowId, body.pageId, user.id)
		.run();
	return json({ issueKey: key });
};
