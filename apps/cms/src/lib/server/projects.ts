import { error } from '@sveltejs/kit';
import {
	formatIssueKey,
	projectKeySchema,
	type SprintStatus,
	type SprintView
} from '#lib/projects.js';

type SprintRow = {
	id: string;
	page_id: string;
	name: string;
	goal: string;
	status: SprintStatus;
	starts_at: number | null;
	ends_at: number | null;
	created_at: number;
};

function toSprintView(row: SprintRow): SprintView {
	return {
		id: row.id,
		pageId: row.page_id,
		name: row.name,
		goal: row.goal,
		status: row.status,
		startsAt: row.starts_at,
		endsAt: row.ends_at,
		createdAt: row.created_at
	};
}

export async function enableProjectKey(
	db: D1Database,
	userId: string,
	pageId: string,
	rawKey: string
): Promise<{ projectKey: string; nextIssueNumber: number }> {
	const parsed = projectKeySchema.safeParse(rawKey);
	if (!parsed.success) {
		throw error(400, parsed.error.issues[0]?.message ?? 'Invalid project key');
	}
	const key = parsed.data;

	const conflict = await db
		.prepare(`SELECT id FROM pages WHERE user_id = ? AND project_key = ? AND id != ?`)
		.bind(userId, key, pageId)
		.first<{ id: string }>();
	if (conflict) {
		throw error(409, `Project key "${key}" is already used by another database.`);
	}

	const res = await db
		.prepare(`UPDATE pages SET project_key = ? WHERE id = ? AND user_id = ? AND kind = 'project'`)
		.bind(key, pageId, userId)
		.run();
	if ((res.meta?.changes ?? 0) === 0) {
		throw error(404, 'Project not found');
	}

	const row = await db
		.prepare(`SELECT project_key, next_issue_number FROM pages WHERE id = ? AND user_id = ?`)
		.bind(pageId, userId)
		.first<{ project_key: string; next_issue_number: number }>();
	return {
		projectKey: row?.project_key ?? key,
		nextIssueNumber: row?.next_issue_number ?? 1
	};
}

/** Atomically allocates the next issue key (e.g. NRJ-1) for a project database. Returns null if project keys are not enabled. */
export async function allocateIssueKey(
	db: D1Database,
	userId: string,
	pageId: string
): Promise<string | null> {
	const row = await db
		.prepare(
			`UPDATE pages
			    SET next_issue_number = next_issue_number + 1
			  WHERE id = ? AND user_id = ? AND project_key IS NOT NULL
			RETURNING project_key, next_issue_number - 1 AS num`
		)
		.bind(pageId, userId)
		.first<{ project_key: string; num: number }>();
	if (!row) return null;
	return formatIssueKey(row.project_key, row.num);
}

export async function listSprints(
	db: D1Database,
	userId: string,
	pageId: string
): Promise<SprintView[]> {
	const { results } = await db
		.prepare(
			`SELECT id, page_id, name, goal, status, starts_at, ends_at, created_at
			   FROM sprints
			  WHERE user_id = ? AND page_id = ?
			  ORDER BY created_at DESC`
		)
		.bind(userId, pageId)
		.all<SprintRow>();
	return results.map(toSprintView);
}

export async function createSprint(
	db: D1Database,
	userId: string,
	input: { pageId: string; name: string; goal: string; startsAt: number | null; endsAt: number | null }
): Promise<SprintView> {
	const project = await db
		.prepare(`SELECT id FROM pages WHERE id = ? AND user_id = ? AND kind = 'project' AND trashed_at IS NULL LIMIT 1`)
		.bind(input.pageId, userId)
		.first<{ id: string }>();
	if (!project) throw error(404, 'Project not found');
	const id = crypto.randomUUID();
	const now = Date.now();
	await db
		.prepare(
			`INSERT INTO sprints (id, user_id, page_id, name, goal, status, starts_at, ends_at, created_at)
			 VALUES (?, ?, ?, ?, ?, 'planned', ?, ?, ?)`
		)
		.bind(id, userId, input.pageId, input.name, input.goal, input.startsAt, input.endsAt, now)
		.run();
	return {
		id,
		pageId: input.pageId,
		name: input.name,
		goal: input.goal,
		status: 'planned',
		startsAt: input.startsAt,
		endsAt: input.endsAt,
		createdAt: now
	};
}

export async function setSprintStatus(
	db: D1Database,
	userId: string,
	sprintId: string,
	status: SprintStatus
): Promise<void> {
	const res = await db
		.prepare(`UPDATE sprints SET status = ? WHERE id = ? AND user_id = ?`)
		.bind(status, sprintId, userId)
		.run();
	if ((res.meta?.changes ?? 0) === 0) throw error(404, 'Sprint not found');
}

export async function linkDocAndIssue(
	db: D1Database,
	userId: string,
	pageId: string,
	rowId: string
): Promise<void> {
	const [page, row] = await Promise.all([
		db.prepare(`SELECT id FROM pages WHERE id = ? AND user_id = ? LIMIT 1`).bind(pageId, userId).first<{ id: string }>(),
		db.prepare(`SELECT id FROM db_rows WHERE id = ? AND user_id = ? LIMIT 1`).bind(rowId, userId).first<{ id: string }>()
	]);
	if (!page || !row) throw error(404, 'Page or issue not found');
	await db
		.prepare(
			`INSERT OR IGNORE INTO doc_issue_links (user_id, page_id, row_id, created_at)
			 VALUES (?, ?, ?, ?)`
		)
		.bind(userId, pageId, rowId, Date.now())
		.run();
}

export async function unlinkDocAndIssue(
	db: D1Database,
	userId: string,
	pageId: string,
	rowId: string
): Promise<void> {
	await db
		.prepare(`DELETE FROM doc_issue_links WHERE user_id = ? AND page_id = ? AND row_id = ?`)
		.bind(userId, pageId, rowId)
		.run();
}

export async function listLinkedIssuesForDoc(
	db: D1Database,
	userId: string,
	pageId: string
): Promise<{ rowId: string; databaseId: string; issueKey: string | null }[]> {
	const { results } = await db
		.prepare(
			`SELECT r.id AS row_id, r.page_id AS database_id, r.issue_key
			   FROM doc_issue_links l
			   JOIN db_rows r ON r.id = l.row_id AND r.user_id = l.user_id
			  WHERE l.user_id = ? AND l.page_id = ?
			  ORDER BY l.created_at DESC`
		)
		.bind(userId, pageId)
		.all<{ row_id: string; database_id: string; issue_key: string | null }>();
	return results.map((r) => ({
		rowId: r.row_id,
		databaseId: r.database_id,
		issueKey: r.issue_key
	}));
}

export interface ProjectLinkedDoc {
	pageId: string;
	title: string;
	icon: string | null;
	rowId: string;
	issueKey: string | null;
	createdAt: number;
}

export async function listLinkedDocsForProject(
	db: D1Database,
	userId: string,
	databaseId: string
): Promise<ProjectLinkedDoc[]> {
	const { results } = await db
		.prepare(
			`SELECT p.id AS page_id, p.title, p.icon, r.id AS row_id, r.issue_key, l.created_at
			   FROM doc_issue_links l
			   JOIN db_rows r ON r.id = l.row_id AND r.user_id = l.user_id
			   JOIN pages p ON p.id = l.page_id AND p.user_id = l.user_id
			  WHERE l.user_id = ? AND r.page_id = ? AND p.trashed_at IS NULL
			  ORDER BY l.created_at DESC`
		)
		.bind(userId, databaseId)
		.all<{ page_id: string; title: string; icon: string | null; row_id: string; issue_key: string | null; created_at: number }>();
	return results.map((r) => ({
		pageId: r.page_id,
		title: r.title,
		icon: r.icon,
		rowId: r.row_id,
		issueKey: r.issue_key,
		createdAt: r.created_at
	}));
}
