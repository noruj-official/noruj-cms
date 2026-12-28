import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { DELETE, GET, POST } from './+server.js';

vi.mock('cloudflare:workers', () => ({
	env: {}
}));

let sqlite: DatabaseSync;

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

function makeEvent<T extends typeof GET | typeof POST | typeof DELETE>(
	method: 'GET' | 'POST' | 'DELETE',
	path: string,
	options: { userId?: string | null; body?: unknown } = {}
): Parameters<T>[0] {
	const url = new URL(`https://example.test${path}`);
	const init: RequestInit = { method };
	if (options.body !== undefined) {
		init.headers = { 'content-type': 'application/json' };
		init.body = JSON.stringify(options.body);
	}
	return {
		url,
		request: new Request(url, init),
		locals: {
			user: options.userId ? { id: options.userId, email: `${options.userId}@example.test` } : null
		}
	} as unknown as Parameters<T>[0];
}

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`INSERT INTO "user" VALUES ('owner','Owner','owner@example.test',1,NULL,1,1);`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}
	sqlite.exec('PRAGMA foreign_keys = ON;');
	Object.assign(env, { DB: createD1Adapter(sqlite) });

	seedUserAndProject('user-a', 'a@example.test', 'page-a', ['a-1', 'a-2', 'a-3']);
	seedUserAndProject('user-b', 'b@example.test', 'page-b', ['b-1', 'b-2']);
});

afterEach(() => sqlite.close());

describe('/api/projects/relations', () => {
	it('rejects unauthenticated requests with 401 across GET, POST, and DELETE', async () => {
		await expect(GET(makeEvent<typeof GET>('GET', '/api/projects/relations'))).rejects.toMatchObject({
			status: 401
		});
		await expect(
			POST(
				makeEvent<typeof POST>('POST', '/api/projects/relations', {
					body: { sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' }
				})
			)
		).rejects.toMatchObject({ status: 401 });
		await expect(
			DELETE(
				makeEvent<typeof DELETE>(
					'DELETE',
					'/api/projects/relations?sourceId=a-1&targetId=a-2&kind=blocks'
				)
			)
		).rejects.toMatchObject({ status: 401 });
	});

	it('creates relations, returns 201 with no-store, rejects unknown fields, and rejects cycles with 409', async () => {
		const res = await POST(
			makeEvent<typeof POST>('POST', '/api/projects/relations', {
				userId: 'user-a',
				body: { sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' }
			})
		);
		expect(res.status).toBe(201);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		const created = (await res.json()) as {
			relation: { sourceId: string; targetId: string; kind: string; createdAt: number };
		};
		expect(created.relation).toMatchObject({ sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' });
		expect(created.relation.createdAt).toBeGreaterThan(0);

		// Strict Zod schema rejects extra properties
		await expect(
			POST(
				makeEvent<typeof POST>('POST', '/api/projects/relations', {
					userId: 'user-a',
					body: { sourceId: 'a-2', targetId: 'a-3', kind: 'blocks', extra: true }
				})
			)
		).rejects.toMatchObject({ status: 400 });

		// Chain a-2 -> a-3, then reject transitive cycle a-3 -> a-1
		const res2 = await POST(
			makeEvent<typeof POST>('POST', '/api/projects/relations', {
				userId: 'user-a',
				body: { sourceId: 'a-2', targetId: 'a-3', kind: 'blocks' }
			})
		);
		expect(res2.status).toBe(201);

		await expect(
			POST(
				makeEvent<typeof POST>('POST', '/api/projects/relations', {
					userId: 'user-a',
					body: { sourceId: 'a-3', targetId: 'a-1', kind: 'blocks' }
				})
			)
		).rejects.toMatchObject({ status: 409 });

		// Self-loop rejected with 409
		await expect(
			POST(
				makeEvent<typeof POST>('POST', '/api/projects/relations', {
					userId: 'user-a',
					body: { sourceId: 'a-1', targetId: 'a-1', kind: 'blocks' }
				})
			)
		).rejects.toMatchObject({ status: 409 });
	});

	it('GET returns all relations or filtered relations with blockedStatus and private no-store header', async () => {
		await POST(
			makeEvent<typeof POST>('POST', '/api/projects/relations', {
				userId: 'user-a',
				body: { sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' }
			})
		);
		await POST(
			makeEvent<typeof POST>('POST', '/api/projects/relations', {
				userId: 'user-a',
				body: { sourceId: 'a-3', targetId: 'a-2', kind: 'blocked_by' }
			})
		);

		const allRes = await GET(
			makeEvent<typeof GET>('GET', '/api/projects/relations', { userId: 'user-a' })
		);
		expect(allRes.status).toBe(200);
		expect(allRes.headers.get('cache-control')).toBe('private, no-store');
		const allBody = (await allRes.json()) as {
			relations: Array<{ sourceId: string; targetId: string; kind: string }>;
			blockedStatus?: unknown;
		};
		expect(allBody.relations).toHaveLength(2);
		expect(allBody.blockedStatus).toBeUndefined();

		const filteredRes = await GET(
			makeEvent<typeof GET>('GET', '/api/projects/relations?issueId=a-2', { userId: 'user-a' })
		);
		expect(filteredRes.status).toBe(200);
		expect(filteredRes.headers.get('cache-control')).toBe('private, no-store');
		const filteredBody = (await filteredRes.json()) as {
			relations: Array<{ sourceId: string; targetId: string; kind: string }>;
			blockedStatus: { blockedBy: string[]; blocking: string[]; isBlocked: boolean };
		};
		expect(filteredBody.relations).toHaveLength(2);
		expect(filteredBody.blockedStatus).toEqual({
			blockedBy: ['a-1'],
			blocking: ['a-3'],
			isBlocked: true
		});
	});

	it('DELETE validates query params, removes relation, and sets private no-store header', async () => {
		await POST(
			makeEvent<typeof POST>('POST', '/api/projects/relations', {
				userId: 'user-a',
				body: { sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' }
			})
		);

		await expect(
			DELETE(
				makeEvent<typeof DELETE>('DELETE', '/api/projects/relations?sourceId=a-1&targetId=a-2', {
					userId: 'user-a'
				})
			)
		).rejects.toMatchObject({ status: 400 });

		await expect(
			DELETE(
				makeEvent<typeof DELETE>(
					'DELETE',
					'/api/projects/relations?sourceId=a-1&targetId=a-2&kind=invalid',
					{ userId: 'user-a' }
				)
			)
		).rejects.toMatchObject({ status: 400 });

		const delRes = await DELETE(
			makeEvent<typeof DELETE>(
				'DELETE',
				'/api/projects/relations?sourceId=a-1&targetId=a-2&kind=blocks',
				{ userId: 'user-a' }
			)
		);
		expect(delRes.status).toBe(200);
		expect(delRes.headers.get('cache-control')).toBe('private, no-store');
		expect(await delRes.json()).toEqual({ removed: true });

		const delAgain = await DELETE(
			makeEvent<typeof DELETE>(
				'DELETE',
				'/api/projects/relations?sourceId=a-1&targetId=a-2&kind=blocks',
				{ userId: 'user-a' }
			)
		);
		expect(delAgain.status).toBe(200);
		expect(await delAgain.json()).toEqual({ removed: false });
	});

	it('enforces second-account isolation across GET, POST, and DELETE', async () => {
		await POST(
			makeEvent<typeof POST>('POST', '/api/projects/relations', {
				userId: 'user-a',
				body: { sourceId: 'a-1', targetId: 'a-2', kind: 'blocks' }
			})
		);

		// User B cannot read User A's relations or blockedStatus
		const listB = await GET(
			makeEvent<typeof GET>('GET', '/api/projects/relations', { userId: 'user-b' })
		);
		expect(await listB.json()).toEqual({ relations: [] });

		const statusB = await GET(
			makeEvent<typeof GET>('GET', '/api/projects/relations?issueId=a-2', { userId: 'user-b' })
		);
		expect(await statusB.json()).toEqual({
			relations: [],
			blockedStatus: { blockedBy: [], blocking: [], isBlocked: false }
		});

		// User B cannot link to User A's issues
		await expect(
			POST(
				makeEvent<typeof POST>('POST', '/api/projects/relations', {
					userId: 'user-b',
					body: { sourceId: 'b-1', targetId: 'a-1', kind: 'blocks' }
				})
			)
		).rejects.toMatchObject({ status: 404 });

		// User B cannot delete User A's relation
		const delB = await DELETE(
			makeEvent<typeof DELETE>(
				'DELETE',
				'/api/projects/relations?sourceId=a-1&targetId=a-2&kind=blocks',
				{ userId: 'user-b' }
			)
		);
		expect(await delB.json()).toEqual({ removed: false });

		// User A's relation remains intact
		const listA = await GET(
			makeEvent<typeof GET>('GET', '/api/projects/relations', { userId: 'user-a' })
		);
		expect(((await listA.json()) as { relations: unknown[] }).relations).toHaveLength(1);
	});
});
