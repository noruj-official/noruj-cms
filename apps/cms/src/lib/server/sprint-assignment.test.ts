import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { createRow } from './rows.js';

vi.mock('cloudflare:workers', () => ({ env: {} }));

it('persists sprint assignment only for the same owner and project', async () => {
	const db = new DatabaseSync(':memory:');
	try {
		db.exec(`
			CREATE TABLE pages(id, user_id, kind, trashed_at, system_key, schema, project_key, next_issue_number);
			CREATE TABLE page_settings(page_id, user_id, settings);
			CREATE TABLE sprints(id, page_id, user_id);
			CREATE TABLE db_rows(id, user_id, page_id, props, content, search_text, icon, cover, issue_key, position, created_at, updated_at, sprint_id);
			INSERT INTO pages VALUES ('p', 'a', 'project', NULL, NULL, NULL, 'PRO', 1);
			INSERT INTO sprints VALUES ('ok','p','a'), ('other-project','q','a'), ('other-owner','p','b');
		`);
		// D1 uses numbered parameters with positional bind values.
		const adapter = {
			prepare(sql: string) {
				return { bind(...values: SQLInputValue[]) {
					const args: SQLInputValue[] = [];
					const query = sql.replace(/\?(\d+)/g, (_, n) => { args.push(values[Number(n) - 1]); return '?'; });
					const stmt = db.prepare(query);
					const params = args.length ? args : values;
					return {
						first: async () => stmt.get(...params),
						run: () => ({ meta: stmt.run(...params) })
					};
				} };
			},
			batch: async (items: Array<{ run: () => unknown }>) => items.map(item => item.run())
		};
		Object.assign(env, { DB: adapter });
		for (const sprint_id of ['other-owner', 'other-project', 'missing']) {
			await expect(createRow('a', 'p', { sprint_id })).rejects.toMatchObject({ status: 400 });
		}
		const created = await createRow('a', 'p', { sprint_id: 'ok' });
		expect(created.row).toMatchObject({ sprint_id: 'ok', issue_key: 'PRO-1' });
		expect((await createRow('a', 'p', {})).row.sprint_id).toBeNull();
	} finally {
		db.close();
	}
});
