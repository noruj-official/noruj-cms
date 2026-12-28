import { error } from '@sveltejs/kit';
import {
	getBlockedStatus,
	wouldCreateCycle,
	type BlockedStatus,
	type IssueRelation,
	type IssueRelationKind
} from '../db/relations.js';

export type IssueRelationRecord = IssueRelation & {
	createdAt: number;
};

type IssueRelationRow = {
	source_id: string;
	target_id: string;
	kind: IssueRelationKind;
	created_at: number;
};

function toRecord(row: IssueRelationRow): IssueRelationRecord {
	return {
		sourceId: row.source_id,
		targetId: row.target_id,
		kind: row.kind,
		createdAt: row.created_at
	};
}

/**
 * List typed issue relations owned by `userId`.
 * When `issueId` is provided, only relations where `issueId` is the source or target are returned.
 */
export async function listIssueRelations(
	db: D1Database,
	userId: string,
	issueId?: string
): Promise<IssueRelationRecord[]> {
	const stmt =
		issueId !== undefined
			? db
					.prepare(
						`SELECT source_id, target_id, kind, created_at
						   FROM issue_relations
						  WHERE user_id = ? AND (source_id = ? OR target_id = ?)
						  ORDER BY created_at ASC, source_id ASC, target_id ASC`
					)
					.bind(userId, issueId, issueId)
			: db
					.prepare(
						`SELECT source_id, target_id, kind, created_at
						   FROM issue_relations
						  WHERE user_id = ?
						  ORDER BY created_at ASC, source_id ASC, target_id ASC`
					)
					.bind(userId);

	const { results } = await stmt.all<IssueRelationRow>();
	return results.map(toRecord);
}

/**
 * Add a typed relation between two issues owned by `userId`.
 * - Throws 404 if either issue does not exist for `userId`.
 * - Throws 409 if the relation is a self-loop or would introduce a cycle.
 * - Inserts idempotently when the exact `(userId, sourceId, targetId, kind)` already exists.
 */
export async function addIssueRelation(
	db: D1Database,
	userId: string,
	sourceId: string,
	targetId: string,
	kind: IssueRelationKind
): Promise<IssueRelationRecord> {
	const { results: rows } = await db
		.prepare(`SELECT id FROM db_rows WHERE user_id = ? AND id IN (?, ?)`)
		.bind(userId, sourceId, targetId)
		.all<{ id: string }>();

	const existingIds = new Set(rows.map((row) => row.id));
	if (!existingIds.has(sourceId) || !existingIds.has(targetId)) {
		throw error(404, 'Issue not found');
	}

	if (sourceId === targetId) {
		throw error(409, 'An issue cannot relate to itself');
	}

	const existingRelations = await listIssueRelations(db, userId);
	if (wouldCreateCycle(existingRelations, sourceId, targetId, kind)) {
		throw error(409, 'Relation would create a blocking cycle');
	}

	const createdAt = Date.now();
	const res = await db
		.prepare(
			`INSERT OR IGNORE INTO issue_relations (user_id, source_id, target_id, kind, created_at)
			 VALUES (?, ?, ?, ?, ?)`
		)
		.bind(userId, sourceId, targetId, kind, createdAt)
		.run();

	if ((res.meta?.changes ?? 0) === 0) {
		const current = await db
			.prepare(
				`SELECT source_id, target_id, kind, created_at
				   FROM issue_relations
				  WHERE user_id = ? AND source_id = ? AND target_id = ? AND kind = ?`
			)
			.bind(userId, sourceId, targetId, kind)
			.first<IssueRelationRow>();
		if (current) return toRecord(current);
	}

	return { sourceId, targetId, kind, createdAt };
}

/**
 * Remove a typed relation owned by `userId`. Returns true if a row was deleted.
 */
export async function removeIssueRelation(
	db: D1Database,
	userId: string,
	sourceId: string,
	targetId: string,
	kind: IssueRelationKind
): Promise<boolean> {
	const res = await db
		.prepare(
			`DELETE FROM issue_relations
			  WHERE user_id = ? AND source_id = ? AND target_id = ? AND kind = ?`
		)
		.bind(userId, sourceId, targetId, kind)
		.run();
	return (res.meta?.changes ?? 0) > 0;
}

/**
 * Return the blocked/blocking status for `issueId`, scoped to `userId`.
 */
export async function getIssueBlockedStatus(
	db: D1Database,
	userId: string,
	issueId: string
): Promise<BlockedStatus> {
	const relations = await listIssueRelations(db, userId, issueId);
	return getBlockedStatus(relations, issueId);
}
