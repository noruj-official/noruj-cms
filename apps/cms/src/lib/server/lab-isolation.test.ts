import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET as getLabApi, DELETE as deleteLabApi } from '../../routes/api/studio/+server.js';
import { GET as getInboxApi, DELETE as deleteInboxApi } from '../../routes/api/studio/inbox/+server.js';
import {
	GET as getLabRevisionsApi,
	POST as postLabRevisionsApi,
	DELETE as deleteLabRevisionsApi
} from '../../routes/api/studio/[id]/revisions/+server.js';
import { load as loadInboxPage } from '../../routes/web/inbox/+page.server.js';
import { MCP_TOOLS } from '../../../../../packages/mcp/src/tools.js';
import { publishLabEntry } from './lab.js';
import { labPublishInputSchema } from '../lab.js';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test,second@example.test', ADMIN_EMAIL: 'owner@example.test' }
}));

const ownerUser = {
	id: 'owner',
	name: 'Owner',
	email: 'owner@example.test',
	emailVerified: true,
	image: null,
	scope: 'mcp:read mcp:write',
	clientId: 'test-client',
	resource: 'https://example.test/mcp'
};
const secondUser = {
	id: 'second',
	name: 'Second',
	email: 'second@example.test',
	emailVerified: true,
	image: null,
	scope: 'mcp:read mcp:write',
	clientId: 'test-client',
	resource: 'https://example.test/mcp'
};

let sqlite: DatabaseSync;

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`
				INSERT INTO "user" VALUES ('owner','Owner','owner@example.test',1,NULL,1,1);
				INSERT INTO "user" VALUES ('second','Second','second@example.test',1,NULL,1,1);
			`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}
	const adapter = {
		prepare(query: string) {
			return {
				bind(...values: SQLInputValue[]) {
					const args: SQLInputValue[] = [];
					const stmt = sqlite.prepare(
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
	};
	Object.assign(env, { DB: adapter });
});

afterEach(() => sqlite.close());

function mockEvent(user: typeof ownerUser, url = 'https://example.test/api/studio', params: Record<string, string> = {}) {
	return {
		locals: { user },
		url: new URL(url),
		params
	};
}

describe('Two-account isolation for Lab, routes, categories, and contact inbox', () => {
	it('blocks a second allow-listed account on REST APIs and /web/inbox', async () => {
		const call = async (fn: (e: never) => unknown, e: unknown) => {
			await expect(Promise.resolve().then(() => fn(e as never))).rejects.toMatchObject({ status: 403 });
		};

		await call(getLabApi, mockEvent(secondUser));
		await call(deleteLabApi, mockEvent(secondUser, 'https://example.test/api/studio?id=x'));
		await call(getInboxApi, mockEvent(secondUser, 'https://example.test/api/studio/inbox'));
		await call(deleteInboxApi, mockEvent(secondUser, 'https://example.test/api/studio/inbox?id=x'));
		await call(getLabRevisionsApi, mockEvent(secondUser, 'https://example.test/api/studio/x/revisions', { id: 'x' }));
		await call(postLabRevisionsApi, mockEvent(secondUser, 'https://example.test/api/studio/x/revisions', { id: 'x' }));
		await call(deleteLabRevisionsApi, mockEvent(secondUser, 'https://example.test/api/studio/x/revisions?expectedUpdatedAt=1', { id: 'x' }));
		await call(loadInboxPage, mockEvent(secondUser, 'https://example.test/web/inbox'));
	});

	it('blocks a second allow-listed account on Studio, route, category, and inbox MCP tools', async () => {
		const toolByName = new Map(MCP_TOOLS.map((t) => [t.name, t]));
		const gated = [
			['site_routes_list', {}],
			['site_routes_upsert', { slug: 'evil', label: 'Evil' }],
			['site_routes_delete', { id: 'custom', confirm: true }],
			['studio_entries_list', {}],
			['studio_entries_history', { id: 'x' }],
			['studio_entries_diff', { id: 'x' }],
			['studio_entries_restore_draft', { id: 'x', revision: 1, expectedUpdatedAt: 1, confirm: true }],
			['studio_entries_discard_draft', { id: 'x', expectedUpdatedAt: 1, confirm: true }],
			['studio_entries_delete', { id: 'x', confirm: true }],
			['studio_categories_list', {}],
			['studio_categories_upsert', { id: 'evil', label: 'Evil', short: 'Evil' }],
			['studio_categories_delete', { id: 'ai', confirm: true }],
			['studio_inbox_list', {}],
			['studio_inbox_delete', { id: 'm1', confirm: true }]
		] as const;

		for (const [name, args] of gated) {
			const tool = toolByName.get(name);
			expect(tool, `missing tool ${name}`).toBeDefined();
			await expect(tool!.handler(args as Record<string, unknown>, secondUser)).rejects.toThrow(/site owner/i);
		}
	});

	it('keeps studio_entry_drafts isolated by user_id even at the SQL layer', async () => {
		const live = await publishLabEntry(
			env.DB,
			'owner',
			labPublishInputSchema.parse({
				category: 'ai',
				title: 'Owner Post',
				slug: 'owner-post',
				bodyMd: 'Live body',
				status: 'published'
			})
		);
		await publishLabEntry(
			env.DB,
			'owner',
			labPublishInputSchema.parse({
				id: live.id,
				expectedUpdatedAt: live.updatedAt,
				category: 'ai',
				title: 'Owner Secret Draft',
				slug: 'owner-post',
				bodyMd: 'Secret draft',
				status: 'draft'
			})
		);

		const ownerList = await toolList('owner', ownerUser);
		const secondRow = sqlite
			.prepare(`SELECT COUNT(*) AS n FROM studio_entry_drafts WHERE user_id = 'second' AND entry_id = ?`)
			.get(live.id) as { n: number };
		expect(ownerList).toContainEqual(expect.objectContaining({ title: 'Owner Secret Draft', liveSlug: 'owner-post' }));
		expect(secondRow.n).toBe(0);
	});
});

async function toolList(_id: string, user: typeof ownerUser) {
	const tool = MCP_TOOLS.find((t) => t.name === 'studio_entries_list')!;
	const res = (await tool.handler({}, user)) as { entries: unknown[] };
	return res.entries;
}
