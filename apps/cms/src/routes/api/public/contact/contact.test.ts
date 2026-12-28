import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { POST } from './+server.js';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test', ADMIN_EMAIL: 'owner@example.test' }
}));

const mockGetSecret = vi.fn<() => Promise<string>>();
vi.mock('#lib/server/integrations/registry.js', () => ({
	getIntegrationSecret: (...args: unknown[]) => mockGetSecret(...(args as []))
}));

let sqlite: DatabaseSync;

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`INSERT INTO "user" VALUES ('owner','Owner','owner@example.test',1,NULL,1,1);`);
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
	Object.assign(env, { DB: adapter, TURNSTILE_SECRET_KEY: undefined });
	mockGetSecret.mockReset().mockResolvedValue('');
});

afterEach(() => {
	sqlite.close();
	vi.unstubAllGlobals();
});

function makeEvent(payload: Record<string, unknown>) {
	return {
		request: new Request('https://example.test/api/public/contact', {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.10' },
			body: JSON.stringify(payload)
		})
	} as Parameters<typeof POST>[0];
}

const validPayload = {
	name: 'Ada Lovelace',
	email: 'ada@example.test',
	topic: 'general',
	message: 'Hello, this is a test contact message.'
};

describe('POST /api/public/contact Turnstile verification', () => {
	it('accepts submissions when no Turnstile secret is configured', async () => {
		const res = await POST(makeEvent(validPayload));
		expect(res.status).toBe(201);
		const body = (await res.json()) as { ok: boolean; id?: string };
		expect(body.ok).toBe(true);
		expect(body.id).toBeTruthy();
	});

	it('silently drops honeypot submissions without storing a row', async () => {
		const res = await POST(makeEvent({ ...validPayload, website: 'https://spam.example' }));
		expect(res.status).toBe(201);
		const row = sqlite.prepare('SELECT COUNT(*) AS n FROM contact_messages').get() as { n: number };
		expect(row.n).toBe(0);
	});

	it('rejects missing token with 403 when secret is configured', async () => {
		mockGetSecret.mockResolvedValue('secret-key');
		await expect(POST(makeEvent(validPayload))).rejects.toMatchObject({ status: 403 });
	});

	it('accepts valid Turnstile token', async () => {
		mockGetSecret.mockResolvedValue('secret-key');
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }))
		);
		const res = await POST(makeEvent({ ...validPayload, turnstileToken: 'valid-tok' }));
		expect(res.status).toBe(201);
	});

	it('rejects invalid token with 403', async () => {
		mockGetSecret.mockResolvedValue('secret-key');
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
						status: 200
					})
			)
		);
		await expect(POST(makeEvent({ ...validPayload, turnstileToken: 'bad-tok' }))).rejects.toMatchObject({
			status: 403
		});
	});

	it('rejects expired token (timeout-or-duplicate) with 403', async () => {
		mockGetSecret.mockResolvedValue('secret-key');
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }), {
						status: 200
					})
			)
		);
		await expect(POST(makeEvent({ ...validPayload, turnstileToken: 'expired-tok' }))).rejects.toMatchObject({
			status: 403
		});
	});

	it('fails closed when Turnstile verification endpoint returns 500 or fails', async () => {
		mockGetSecret.mockResolvedValue('secret-key');
		vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })));
		await expect(POST(makeEvent({ ...validPayload, turnstileToken: 'tok' }))).rejects.toMatchObject({
			status: 403
		});

		vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network unavailable'); }));
		await expect(POST(makeEvent({ ...validPayload, turnstileToken: 'tok' }))).rejects.toThrow(/network unavailable/);
	});

	it('fails closed when secret vault lookup throws', async () => {
		mockGetSecret.mockRejectedValue(new Error('vault down'));
		await expect(POST(makeEvent({ ...validPayload, turnstileToken: 'tok' }))).rejects.toThrow(/vault down/);
	});
});
