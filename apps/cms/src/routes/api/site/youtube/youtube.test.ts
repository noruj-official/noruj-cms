import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { env } from 'cloudflare:workers';
import { GET, POST, PUT } from './+server.js';
import type { RequestEvent } from './$types';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test,other@example.test', YOUTUBE_API_KEY: 'deployment-test-key' }
}));

let sql: DatabaseSync;

beforeEach(() => {
	sql = new DatabaseSync(':memory:');
	for (const name of ['0017_site_settings', '0019_youtube_settings', '0022_youtube_controls']) {
		sql.exec(readFileSync(`migrations/${name}.sql`, 'utf8'));
	}
	sql.exec(`
		CREATE TABLE user (id TEXT PRIMARY KEY, email TEXT);
		INSERT INTO user VALUES ('owner', 'owner@example.test');
		CREATE TABLE site_pages (user_id TEXT, slug TEXT);
		INSERT INTO site_pages VALUES ('owner', 'portfolio');
		CREATE TABLE site_routes (id TEXT, slug TEXT UNIQUE, visible_in_nav INTEGER, updated_at INTEGER);
		INSERT INTO site_routes VALUES ('videos','videos',1,0), ('articles','articles',1,0);
	`);
	env.DB = {
		prepare(query: string) {
			const stmt = sql.prepare(query);
			return {
				bind(...params: (string | number)[]) {
					const args = Object.fromEntries(params.map((value, i) => [`?${i + 1}`, value]));
					return { first: () => stmt.get(args), run: () => stmt.run(args) };
				}
			};
		},
		batch(statements: { run(): unknown }[]) {
			sql.exec('BEGIN');
			try {
				statements.forEach((stmt) => stmt.run());
				sql.exec('COMMIT');
			} catch (cause) {
				sql.exec('ROLLBACK');
				throw cause;
			}
		}
	} as unknown as D1Database;
});

afterEach(() => {
	sql.close();
	vi.unstubAllGlobals();
});

function event(method: string, input = {}, id = 'owner') {
	const request = new Request('https://cms.example.test/api/site/youtube', {
		method, body: method === 'GET' ? undefined : JSON.stringify(input)
	});
	return { request, locals: { user: { id, email: id + '@example.test' } } } as RequestEvent;
}

const channel = { channelHandle: '@sample', routeSlug: 'watch', enabled: true };

it('checks credentials without writing and limits management to the publisher', async () => {
	const fetch = vi.fn().mockResolvedValue(Response.json({ items: [{ id: 'UCabc' }] }));
	vi.stubGlobal('fetch', fetch);
	await expect(POST(event('POST', channel, 'other'))).rejects.toMatchObject({ status: 403 });
	await expect(PUT(event('PUT', channel, 'other'))).rejects.toMatchObject({ status: 403 });
	await POST(event('POST', channel));
	expect(fetch).toHaveBeenCalledTimes(1);
	expect(fetch.mock.calls[0][1].headers['X-Goog-Api-Key']).toBe('deployment-test-key');
	expect(await (await GET(event('GET'))).json()).toMatchObject({ channelHandle: '', hasDeploymentKey: true });
});

it('preserves the stored key on disable, rolls back route conflicts and supports explicit removal', async () => {
	const saved = await PUT(event('PUT', { ...channel, apiKey: 'cms-test-key' }));
	expect(await saved.text()).not.toContain('cms-test-key');
	await PUT(event('PUT', { ...channel, enabled: false }));
	expect(sql.prepare("SELECT slug, visible_in_nav FROM site_routes WHERE id='videos'").get())
		.toEqual({ slug: 'watch', visible_in_nav: 0 });
	for (const routeSlug of ['articles', 'portfolio']) {
		await expect(PUT(event('PUT', { ...channel, routeSlug }))).rejects.toMatchObject({ status: 409 });
	}
	expect(await (await GET(event('GET'))).json()).toMatchObject({ enabled: false, routeSlug: 'watch', hasApiKey: true });
	const removed = await PUT(event('PUT', { ...channel, clearApiKey: true }));
	expect(await removed.json()).toMatchObject({ hasApiKey: false, hasDeploymentKey: true });
});
