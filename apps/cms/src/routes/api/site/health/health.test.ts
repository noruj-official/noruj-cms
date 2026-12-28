import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET } from './+server.js';

vi.mock('cloudflare:workers', () => ({
	env: {
		ALLOWED_EMAILS: 'owner@example.test,second@example.test',
		ADMIN_EMAIL: 'owner@example.test',
		OPENROUTER_API_KEY: 'sk-super-secret'
	}
}));

const mockGetSecret = vi.fn<() => Promise<string | undefined>>();
vi.mock('#lib/server/integrations/registry.js', () => ({
	getIntegrationSecret: (...args: unknown[]) => mockGetSecret(...(args as []))
}));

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
			const exec = (values: SQLInputValue[]) => {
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
			};
			return {
				...exec([]),
				bind: (...values: SQLInputValue[]) => exec(values)
			};
		}
	};
	Object.assign(env, { DB: adapter, OPENROUTER_API_KEY: 'sk-super-secret', TURNSTILE_SECRET_KEY: undefined });
	mockGetSecret.mockReset().mockResolvedValue(undefined);
});

afterEach(() => sqlite.close());

describe('GET /api/site/health', () => {
	it('blocks non-owner accounts with 403', async () => {
		const event = {
			locals: { user: { id: 'second', email: 'second@example.test', name: 'Second', emailVerified: true, image: null } }
		} as unknown as Parameters<typeof GET>[0];
		await expect(GET(event)).rejects.toMatchObject({ status: 403 });
	});

	it('returns private no-store diagnostics and never leaks secret values', async () => {
		const event = {
			locals: { user: { id: 'owner', email: 'owner@example.test', name: 'Owner', emailVerified: true, image: null } }
		} as unknown as Parameters<typeof GET>[0];
		const res = await GET(event);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		const text = await res.text();
		expect(text).not.toContain('sk-super-secret');
		const body = JSON.parse(text) as {
			configSource: string;
			credentials: { turnstileSource: string; openrouterSource: string };
			cachePolicy: { publicFeed: string; preview: string };
		};
		expect(body.configSource).toBe('database');
		expect(body.credentials).toEqual({ turnstileSource: 'unset', openrouterSource: 'env' });
		expect(body.cachePolicy).toEqual({ publicFeed: 's-maxage=300', preview: 'private, no-store' });
	});
});
