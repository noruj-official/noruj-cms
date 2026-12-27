import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { disconnectMcpClient, listMcpClients, recordMcpRequest } from './mcp-usage.js';

// Exercise the actual migrations and SQL with D1-style bound parameters.
function fixture() {
	const sql = new DatabaseSync(':memory:');
	sql.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES ('a'), ('b')");
	for (const name of ['0025_mcp_oauth', '0026_mcp_usage']) {
		sql.exec(readFileSync(`migrations/${name}.sql`, 'utf8'));
	}
	const db = {
		prepare(query: string) {
			const stmt = sql.prepare(query);
			return {
				bind(...values: (string | number)[]) {
					const args = /\?1/.test(query)
						? Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value])) : null;
					return {
						run: () => args ? stmt.run(args) : stmt.run(...values),
						all: () => ({ results: args ? stmt.all(args) : stmt.all(...values) })
					};
				}
			};
		},
		batch: (items: { run(): unknown }[]) => items.map(item => item.run())
	} as unknown as D1Database;
	return { db, sql };
}

it('counts UTC day windows without mixing clients or tenants and reuses old slots', async () => {
	const { db, sql } = fixture();
	const now = Date.now();
	const day = 86_400_000;
	for (const age of [30, 29, 7, 6, 0, 0, 30]) {
		await recordMcpRequest(db, 'a', 'app', age === 7, now - age * day);
	}
	await recordMcpRequest(db, 'b', 'app', true, now);
	await recordMcpRequest(db, 'b', 'other', false, now);
	expect(await listMcpClients(db, 'a', now)).toEqual([{
		name: 'app', clientId: 'app', activeGrants: 0, lastUsed: now,
		today: 2, week: 3, month: 5, failures: 1
	}]);
	expect(await listMcpClients(db, 'a', now + 30 * day)).toEqual([]);
	sql.close();
});

it('groups access and refresh tokens and revokes only the selected user and client', async () => {
	const { db, sql } = fixture();
	const now = Date.now();
	for (const [owner, client] of [['a', 'app'], ['a', 'other'], ['b', 'app']]) {
		for (const kind of ['access', 'refresh']) {
			const id = owner + client + kind;
			sql.prepare('INSERT INTO mcp_oauth_tokens VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL)')
				.run(id, id, kind, client, owner, 'cms:all', 'resource', owner + client, now + 60000, now);
		}
		sql.prepare("INSERT INTO mcp_oauth_codes VALUES (?, ?, ?, '', '', '', '', 'S256', ?, NULL, ?)")
			.run(owner + client, client, owner, now + 60000, now);
	}
	expect((await listMcpClients(db, 'a', now)).map(c => c.activeGrants)).toEqual([1, 1]);
	await disconnectMcpClient(db, 'a', 'app');
	expect((await listMcpClients(db, 'a', now)).map(c => c.clientId)).toEqual(['other']);
	expect((await listMcpClients(db, 'b', now)).map(c => c.clientId)).toEqual(['app']);
	expect(sql.prepare('SELECT client_id FROM mcp_oauth_codes WHERE user_id = ?').all('a')).toEqual([{ client_id: 'other' }]);
	expect(sql.prepare('SELECT client_id FROM mcp_oauth_codes WHERE user_id = ?').all('b')).toEqual([{ client_id: 'app' }]);
	sql.close();
});
