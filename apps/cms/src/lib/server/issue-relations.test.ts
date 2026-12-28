import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	addIssueRelation,
	getIssueBlockedStatus,
	listIssueRelations,
	removeIssueRelation
} from './issue-relations.js';

let sqlite: DatabaseSync;
let db: D1Database;

function createD1Adapter(conn: DatabaseSync): D1Database {
	return {
		prepare(query: string) {
			return {
				bind(...values: SQLInputValue[]) {
					const args: SQLInputValue[] = [];
					const stmt = conn.prepare(
						query.replace(/\?(\d+)/g, (_, n) => {
							args.push(values[Number(n) - 1]);
							return '?';
						})
					);
					const params = args.length ? args : values;
					return {
						first: async () => stmt.get(...params) ?? null,
						all: async () => ({ results: stmt.all(...params) }),
						run: async () => ({ meta: stmt.run(...params) })
					};
				}
			};
		}
	} as unknown as D1Database;
}

function seedUserAndProject(userId: string, email: string, pageId: string, rowIds: string[]) {
	const now = Date.now();
	sqlite
		.prepare(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)`)
		.run(userId, userId, email, now, now);
	sqlite
		.prepare(
			`INSERT INTO pages (id, user_id, kind, title, position, created_at, updated_at)
			 VALUES (?, ?, 'project', ?, 0, ?, ?)`
		)
		.run(pageId, userId, `Project ${userId}`, now, now);
	const insertRow = sqlite.prepare(
		`INSERT INTO db_rows (id, user_id, page_id, props, position, created_at, updated_at)
		 VALUES (?, ?, ?, '{}', ?, ?, ?)`
	);
	rowIds.forEach((rowId, index) => {
		insertRow.run(rowId, userId, pageId, index, now, now);
	});
}

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`INSERT INTO "user" VALUES ('owner','Test','owner@example.test',1,NULL,1,1);`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = createD1Adapter(sqlite);

	seedUserAndProject('user-a', 'a@example.test', 'page-a', ['a-1', 'a-2', 'a-3', 'a-4']);
	seedUserAndProject('user-b', 'b@example.test', 'page-b', ['b-1', 'b-2']);
});

afterEach(() => sqlite.close());

describe('issue_relations server persistence', () => {
	it('supports CRUD, idempotent inserts, filtering, and blocked status', async () => {
		const added = await addIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks');
		expect(added).toMatchObject({ sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' });
		expect(added.createdAt).toBeGreaterThan(0);

		// Idempotent re-insert returns the same stored relation without error.
		const duplicate = await addIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks');
		expect(duplicate).toEqual(added);

		// Add inverse-kind edge on a separate pair: a-3 blocked_by a-1 (so a-1 blocks a-3).
		await addIssueRelation(db, 'user-a', 'a-3', 'a-1', 'blocked_by');

		const all = await listIssueRelations(db, 'user-a');
		expect(all).toHaveLength(2);

		const forA2 = await listIssueRelations(db, 'user-a', 'a-2');
		expect(forA2).toHaveLength(1);
		expect(forA2[0]).toMatchObject({ sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' });

		expect(await getIssueBlockedStatus(db, 'user-a', 'a-1')).toEqual({
			blockedBy: [],
			blocking: ['a-2', 'a-3'],
			isBlocked: false
		});
		expect(await getIssueBlockedStatus(db, 'user-a', 'a-2')).toEqual({
			blockedBy: ['a-1'],
			blocking: [],
			isBlocked: true
		});
		expect(await getIssueBlockedStatus(db, 'user-a', 'a-3')).toEqual({
			blockedBy: ['a-1'],
			blocking: [],
			isBlocked: true
		});

		expect(await removeIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks')).toBe(true);
		expect(await removeIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks')).toBe(false);
		expect(await listIssueRelations(db, 'user-a')).toHaveLength(1);
		expect(await getIssueBlockedStatus(db, 'user-a', 'a-2')).toEqual({
			blockedBy: [],
			blocking: [],
			isBlocked: false
		});
	});

	it('rejects self-loops in helper (409) and database CHECK constraint', async () => {
		await expect(addIssueRelation(db, 'user-a', 'a-1', 'a-1', 'blocks')).rejects.toMatchObject({
			status: 409
		});
		await expect(addIssueRelation(db, 'user-a', 'a-1', 'a-1', 'blocked_by')).rejects.toMatchObject({
			status: 409
		});

		expect(() =>
			sqlite
				.prepare(
					`INSERT INTO issue_relations (user_id, source_id, target_id, kind, created_at)
					 VALUES ('user-a', 'a-1', 'a-1', 'blocks', 1)`
				)
				.run()
		).toThrow();
	});

	it('rejects direct and transitive cycles with 409 across blocks and blocked_by', async () => {
		await addIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks');
		await addIssueRelation(db, 'user-a', 'a-2', 'a-3', 'blocks');
		await addIssueRelation(db, 'user-a', 'a-4', 'a-3', 'blocked_by'); // a-3 blocks a-4

		// Direct cycle: a-2 blocks a-1
		await expect(addIssueRelation(db, 'user-a', 'a-2', 'a-1', 'blocks')).rejects.toMatchObject({
			status: 409
		});
		// Transitive cycle: a-3 blocks a-1
		await expect(addIssueRelation(db, 'user-a', 'a-3', 'a-1', 'blocks')).rejects.toMatchObject({
			status: 409
		});
		// Transitive cycle via blocked_by: a-1 blocked_by a-4 (i.e. a-4 -> a-1)
		await expect(addIssueRelation(db, 'user-a', 'a-1', 'a-4', 'blocked_by')).rejects.toMatchObject({
			status: 409
		});
		// Same direction edge that does not create a cycle is allowed (a-1 -> a-4)
		await expect(addIssueRelation(db, 'user-a', 'a-1', 'a-4', 'blocks')).resolves.toMatchObject({
			sourceId: 'a-1',
			targetId: 'a-4',
			kind: 'blocks'
		});
	});

	it('isolates relations strictly by user_id across two accounts', async () => {
		await addIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks');

		// Cross-account links must 404.
		await expect(addIssueRelation(db, 'user-b', 'b-1', 'a-1', 'blocks')).rejects.toMatchObject({
			status: 404
		});
		await expect(addIssueRelation(db, 'user-b', 'a-1', 'b-1', 'blocks')).rejects.toMatchObject({
			status: 404
		});
		await expect(addIssueRelation(db, 'user-b', 'a-1', 'a-2', 'blocks')).rejects.toMatchObject({
			status: 404
		});

		// Missing rows must 404.
		await expect(addIssueRelation(db, 'user-b', 'b-1', 'does-not-exist', 'blocks')).rejects.toMatchObject({
			status: 404
		});

		// Read/delete operations must not leak or touch another user's relations.
		expect(await listIssueRelations(db, 'user-b')).toEqual([]);
		expect(await listIssueRelations(db, 'user-b', 'a-1')).toEqual([]);
		expect(await getIssueBlockedStatus(db, 'user-b', 'a-2')).toEqual({
			blockedBy: [],
			blocking: [],
			isBlocked: false
		});
		expect(await removeIssueRelation(db, 'user-b', 'a-1', 'a-2', 'blocks')).toBe(false);

		expect(await listIssueRelations(db, 'user-a')).toHaveLength(1);
	});

	it('cascades deletes when source row, target row, or user is deleted', async () => {
		await addIssueRelation(db, 'user-a', 'a-1', 'a-2', 'blocks');
		await addIssueRelation(db, 'user-a', 'a-2', 'a-3', 'blocks');
		await addIssueRelation(db, 'user-b', 'b-1', 'b-2', 'blocks');

		// Deleting target/source row a-2 cascades both edges touching a-2.
		sqlite.prepare(`DELETE FROM db_rows WHERE id = 'a-2'`).run();
		expect(await listIssueRelations(db, 'user-a')).toEqual([]);
		expect(await listIssueRelations(db, 'user-b')).toHaveLength(1);

		// Deleting user-b cascades user-b's relations.
		sqlite.prepare(`DELETE FROM "user" WHERE id = 'user-b'`).run();
		const remaining = sqlite
			.prepare(`SELECT COUNT(*) AS n FROM issue_relations`)
			.get() as { n: number };
		expect(remaining.n).toBe(0);
	});
});
