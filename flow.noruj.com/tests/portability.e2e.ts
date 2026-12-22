import type { APIRequestContext, Browser, Page as BrowserPage } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectReadable, unreadableText } from './contrast';
import { expect, go, test } from './fixtures';
import { anonymous, BASE, ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';

// Export, import, backup and storage clean-up. API tests first, then the Settings and Trash screens (further down).

let me: APIRequestContext;
let other: APIRequestContext;

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});
test.afterAll(async () => {
	await me.dispose();
	await other.dispose();
});

// ---------------------------------------------------------------------------------------------- helpers

type Page = { id: string; title: string; kind: 'doc' | 'database'; parent_id: string | null; content: any; schema: any; cover_key: string | null; trashed_at: number | null };

async function create(ctx: APIRequestContext, data: object): Promise<Page> {
	const r = await ctx.post('/api/pages', { data });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
async function patch(ctx: APIRequestContext, id: string, data: object): Promise<Page> {
	const r = await ctx.patch(`/api/pages/${id}`, { data });
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
}
const get = async (ctx: APIRequestContext, id: string): Promise<Page> => (await ctx.get(`/api/pages/${id}`)).json();
const rowsOf = async (ctx: APIRequestContext, id: string): Promise<{ id: string; props: Record<string, unknown> }[]> => {
	const r = await ctx.get(`/api/pages/${id}/rows`);
	expect(r.status()).toBe(200);
	return r.json();
};
async function addRow(ctx: APIRequestContext, dbId: string, props: object) {
	const r = await ctx.post(`/api/pages/${dbId}/rows`, { data: { props } });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
async function upload(ctx: APIRequestContext): Promise<{ key: string; url: string }> {
	const r = await ctx.post('/api/files', { multipart: { file: { name: 'pic.png', mimeType: 'image/png', buffer: PNG_1PX } } });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
const trashAndDelete = async (ctx: APIRequestContext, id: string) => {
	await ctx.delete(`/api/pages/${id}`);
	await ctx.delete(`/api/pages/${id}?permanent=1`);
};

const text = (t: string, ...marks: object[]) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) });
const para = (...c: object[]) => ({ type: 'paragraph', content: c });
const doc = (...c: object[]) => ({ type: 'doc', content: c });

const importMd = (ctx: APIRequestContext, md: string | Buffer, filename = 'note.md', parent?: string) =>
	ctx.post('/api/import/markdown', { multipart: { file: { name: filename, mimeType: 'text/markdown', buffer: Buffer.from(md) }, ...(parent ? { parent_id: parent } : {}) } });
const importCsv = (ctx: APIRequestContext, csv: string | Buffer, filename = 'table.csv', parent?: string) =>
	ctx.post('/api/import/csv', { multipart: { file: { name: filename, mimeType: 'text/csv', buffer: Buffer.from(csv) }, ...(parent ? { parent_id: parent } : {}) } });

/** Runs SQL against the LOCAL simulated D1 (the same files the dev server uses). Never touches anything remote. */
function d1(sql: string): { results?: Record<string, unknown>[] }[] {
	const dir = mkdtempSync(join(tmpdir(), 'flow-sql-'));
	const file = join(dir, 'q.sql');
	writeFileSync(file, sql);
	try {
		const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', '--local', '--persist-to', '.cloudflare/state', '--json', '--file', file], {
			encoding: 'utf8',
			cwd: process.cwd()
		});
		if (r.status !== 0) throw new Error(`wrangler failed: ${r.stderr || r.stdout}`);
		return JSON.parse(r.stdout.slice(r.stdout.indexOf('[')));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
/** True when the object is still in the LOCAL simulated R2 bucket. */
function r2Has(key: string): boolean {
	const dir = mkdtempSync(join(tmpdir(), 'flow-r2-'));
	try {
		const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'get', `flow-files-local/${key}`, '--local', '--persist-to', '.cloudflare/state', '--file', join(dir, 'o')], {
			encoding: 'utf8',
			cwd: process.cwd()
		});
		return r.status === 0;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
const DAY = 24 * 3600 * 1000;
const backdate = (keys: string[], days = 3) => d1(`UPDATE files SET created_at = ${Date.now() - days * DAY} WHERE key IN (${keys.map((k) => `'${k}'`).join(',')});`);

const sweep = async (ctx: APIRequestContext, body?: object) => {
	const r = await ctx.post('/api/maintenance/sweep', body === undefined ? {} : { data: body });
	expect(r.status(), await r.text()).toBe(200);
	return r.json() as Promise<{ dry_run: boolean; files: Tally; in_use: Tally; unused: Tally; recent_unused: Tally; deleted: Tally; remaining: number }>;
};
type Tally = { count: number; bytes: number };
/** Removes an object from the LOCAL simulated bucket (test clean-up only). */
function r2Delete(key: string) {
	spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'delete', `flow-files-local/${key}`, '--local', '--persist-to', '.cloudflare/state'], { encoding: 'utf8', cwd: process.cwd() });
}
const fileStatus = async (ctx: APIRequestContext, url: string) => (await ctx.get(url)).status();

// ---------------------------------------------------------------------------------------------- export: one page

test.describe('export: documents as Markdown', () => {
	test('writes the title and content as Markdown, with a safe download name and headers', async () => {
		const img = await upload(me);
		const u = uniq('q4');
		const title = `Plan: "launch" / v2 ${u}`;
		const page = await create(me, { kind: 'doc', title });
		await patch(me, page.id, {
			content: doc(
				{ type: 'heading', attrs: { level: 2 }, content: [text('Goals')] },
				para(text('Ship '), text('fast', { type: 'bold' }), text(' and read '), text('docs', { type: 'link', attrs: { href: 'https://example.com/docs' } }), text(' (not '), text('this', { type: 'link', attrs: { href: 'javascript:alert(1)' } }), text(').')),
				{ type: 'bulletList', content: [{ type: 'listItem', content: [para(text('one'))] }, { type: 'listItem', content: [para(text('two'))] }] },
				{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [para(text('done'))] }] },
				{ type: 'image', attrs: { src: img.url, alt: 'diagram' } },
				{ type: 'mysteryBlock', content: [para(text('kept text'))] }
			)
		});
		const r = await me.get(`/api/pages/${page.id}/export?format=md`);
		expect(r.status(), await r.text()).toBe(200);
		expect(r.headers()['content-type']).toBe('text/markdown; charset=utf-8');
		expect(r.headers()['x-content-type-options']).toBe('nosniff');
		expect(r.headers()['cache-control']).toBe('no-store');
		const disposition = r.headers()['content-disposition']!;
		expect(disposition).toMatch(/^attachment; filename\*=UTF-8''[A-Za-z0-9%._~!$&+^`|#-]+\.md$/);
		expect(decodeURIComponent(disposition.split("UTF-8''")[1]!)).toBe(`Plan launch v2 ${u}.md`);
		expect(await r.text()).toBe(
			[
				`# ${title}`,
				'',
				'## Goals',
				'',
				'Ship **fast** and read [docs](https://example.com/docs) (not this).',
				'',
				'- one',
				'- two',
				'',
				'* [x] done',
				'',
				`![diagram](${img.url})`,
				'',
				'kept text',
				''
			].join('\n')
		);
		await trashAndDelete(me, page.id);
	});

	test('picks the format from the kind of page when none is given, and refuses the wrong or an unknown one', async () => {
		const d = await create(me, { kind: 'doc', title: uniq('d') });
		const db = await create(me, { kind: 'database', title: uniq('db') });
		expect((await me.get(`/api/pages/${d.id}/export`)).headers()['content-type']).toContain('text/markdown');
		expect((await me.get(`/api/pages/${db.id}/export`)).headers()['content-type']).toContain('text/csv');
		expect((await me.get(`/api/pages/${d.id}/export?format=csv`)).status()).toBe(400);
		expect((await me.get(`/api/pages/${db.id}/export?format=md`)).status()).toBe(400);
		for (const bad of ['pdf', 'MD', '', 'md,csv', '../x']) expect((await me.get(`/api/pages/${d.id}/export?format=${encodeURIComponent(bad)}`)).status(), bad).toBe(400);
		await trashAndDelete(me, d.id);
		await trashAndDelete(me, db.id);
	});

	test('is private: 404 for another user, for a trashed page and for ids that do not exist; 401 when signed out', async () => {
		const d = await create(me, { kind: 'doc', title: uniq('private') });
		const db = await create(me, { kind: 'database', title: uniq('privatedb') });
		for (const [id, format] of [[d.id, 'md'], [db.id, 'csv']] as const) {
			expect((await other.get(`/api/pages/${id}/export?format=${format}`)).status(), `other ${format}`).toBe(404);
			expect((await other.get(`/api/pages/${id}/export`)).status()).toBe(404);
			expect((await (await anonymous()).get(`/api/pages/${id}/export?format=${format}`)).status()).toBe(401);
			expect((await me.get(`/api/pages/${id}/export?format=${format}`)).status()).toBe(200);
		}
		expect((await me.get('/api/pages/not-a-uuid/export')).status()).toBe(404);
		expect((await me.get('/api/pages/00000000-0000-4000-8000-000000000000/export')).status()).toBe(404);

		await me.delete(`/api/pages/${d.id}`);
		await me.delete(`/api/pages/${db.id}`);
		expect((await me.get(`/api/pages/${d.id}/export?format=md`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${db.id}/export?format=csv`)).status()).toBe(404);
		await me.post(`/api/pages/${d.id}/restore`);
		expect((await me.get(`/api/pages/${d.id}/export?format=md`)).status()).toBe(200);
		await trashAndDelete(me, d.id);
		await me.delete(`/api/pages/${db.id}?permanent=1`);
	});
});

test.describe('export: databases as CSV', () => {
	const schema = {
		properties: [
			{ id: 'title', name: 'Name', type: 'title' },
			{ id: 'status', name: 'Status', type: 'select', options: [{ id: 'todo', name: 'To do', color: 'gray' }, { id: 'doing', name: 'In progress', color: 'blue' }] },
			{ id: 'due', name: 'Due', type: 'date' },
			{ id: 'tags', name: 'Tags', type: 'multi_select', options: [{ id: 'a', name: 'Alpha', color: 'red' }, { id: 'b', name: 'Beta', color: 'green' }] },
			{ id: 'n', name: '=Count', type: 'number' },
			{ id: 'done', name: 'Done', type: 'checkbox' },
			{ id: 'note', name: 'Note', type: 'text' }
		],
		views: [{ id: 'table', type: 'table', name: 'Table' }]
	};

	test('writes one record per row with RFC 4180 quoting and formula protection', async () => {
		const u = uniq('tasks');
		const db = await create(me, { kind: 'database', title: `Tasks ${u}` });
		await patch(me, db.id, { schema });
		await addRow(me, db.id, { title: 'Write, "tests"', status: 'doing', due: '2026-12-31', tags: ['a', 'b'], n: -3.5, done: true, note: '=HYPERLINK("http://evil.test","x")' });
		await addRow(me, db.id, { title: '+cmd', n: 7, note: 'line1\nline2' });
		await addRow(me, db.id, { title: '@x' });

		const r = await me.get(`/api/pages/${db.id}/export?format=csv`);
		expect(r.status(), await r.text()).toBe(200);
		expect(r.headers()['content-type']).toBe('text/csv; charset=utf-8');
		expect(r.headers()['x-content-type-options']).toBe('nosniff');
		expect(r.headers()['cache-control']).toBe('no-store');
		expect(decodeURIComponent(r.headers()['content-disposition']!.split("UTF-8''")[1]!)).toBe(`Tasks ${u}.csv`);
		expect(await r.text()).toBe(
			[
				"Name,Status,Due,Tags,'=Count,Done,Note",
				`"Write, ""tests""",In progress,2026-12-31,Alpha; Beta,-3.5,true,"'=HYPERLINK(""http://evil.test"",""x"")"`,
				`'+cmd,,,,7,false,"line1\nline2"`,
				"'@x,,,,,false,",
				''
			].join('\r\n')
		);
		await trashAndDelete(me, db.id);
	});

	test('an empty database is just the header, and a large one is complete and in order', async () => {
		const empty = await create(me, { kind: 'database', title: uniq('empty') });
		expect(await (await me.get(`/api/pages/${empty.id}/export?format=csv`)).text()).toBe('Name,Status,Due\r\n');
		const lines = ['name,qty'];
		for (let i = 1; i <= 1234; i++) lines.push(`item ${String(i).padStart(4, '0')},${i}`);
		const imported = await (await importCsv(me, lines.join('\n'), 'big.csv')).json();
		const out = (await (await me.get(`/api/pages/${imported.id}/export?format=csv`)).text()).split('\r\n');
		expect(out).toHaveLength(1236); // header + 1234 rows + the empty piece after the final CRLF
		expect(out[0]).toBe('name,qty');
		expect(out[1]).toBe('item 0001,1');
		expect(out[1234]).toBe('item 1234,1234');
		await trashAndDelete(me, empty.id);
		await trashAndDelete(me, imported.id);
	});
});

// ---------------------------------------------------------------------------------------------- backup

test.describe('full backup', () => {
	test('contains the user\u2019s pages (trashed too), rows and image records, and nothing of anyone else', async () => {
		const img = await upload(me);
		const secret = uniq('other-secret');
		const theirDoc = await create(other, { kind: 'doc', title: secret });
		const theirImg = await upload(other);
		const theirDb = await create(other, { kind: 'database', title: `${secret}-db` });
		await addRow(other, theirDb.id, { title: `${secret}-row` });

		const u = uniq('bk');
		const d = await create(me, { kind: 'doc', title: `Doc ${u}` });
		const content = doc({ type: 'heading', attrs: { level: 1 }, content: [text('Hello')] }, { type: 'image', attrs: { src: img.url, alt: 'x' } });
		await patch(me, d.id, { content, icon: '📝', favorite: true });
		const db = await create(me, { kind: 'database', title: `Db ${u}` });
		const row = await addRow(me, db.id, { title: `row ${u}`, status: 'todo' });
		const gone = await create(me, { kind: 'doc', title: `Trashed ${u}` });
		await me.delete(`/api/pages/${gone.id}`);

		const r = await me.get('/api/export/backup');
		expect(r.status()).toBe(200);
		expect(r.headers()['content-type']).toBe('application/json; charset=utf-8');
		expect(r.headers()['cache-control']).toBe('no-store');
		expect(r.headers()['x-content-type-options']).toBe('nosniff');
		expect(r.headers()['content-disposition']).toMatch(/^attachment; filename\*=UTF-8''Flow-backup-\d{4}-\d{2}-\d{2}\.json$/);
		const body = await r.text();
		const backup = JSON.parse(body);

		expect(backup.version).toBe(1);
		expect(new Date(backup.exported_at).toISOString()).toBe(backup.exported_at);
		expect(Object.keys(backup).sort()).toEqual(['exported_at', 'files', 'pages', 'rows', 'version']);

		const page = (id: string) => backup.pages.find((p: { id: string }) => p.id === id);
		expect(page(d.id)).toMatchObject({ title: `Doc ${u}`, kind: 'doc', icon: '📝', favorite: true, content, parent_id: null, trashed_at: null });
		expect(page(d.id)).not.toHaveProperty('user_id');
		expect(page(db.id)).toMatchObject({ title: `Db ${u}`, kind: 'database' });
		expect(page(db.id).schema.properties.map((p: { id: string }) => p.id)).toEqual(['title', 'status', 'due']);
		expect(page(gone.id).trashed_at).toEqual(expect.any(Number));
		expect(backup.rows.find((x: { id: string }) => x.id === row.id)).toMatchObject({ page_id: db.id, props: { title: `row ${u}`, status: 'todo' } });
		expect(backup.rows[0]).not.toHaveProperty('user_id');
		const file = backup.files.find((f: { key: string }) => f.key === img.key);
		expect(file).toEqual({ key: img.key, filename: 'pic.png', content_type: 'image/png', size: PNG_1PX.length });

		// nothing of the other user, anywhere in the file
		for (const needle of [secret, theirDoc.id, theirDb.id, theirImg.key, other ? 'other@example.test' : '']) expect(body.includes(needle), needle).toBe(false);
		expect(backup.files.every((f: { key: string }) => !f.key.startsWith(theirImg.key.split('/')[0]!))).toBe(true);

		// and the other way round: their own backup has theirs and none of mine
		const theirs = await (await other.get('/api/export/backup')).text();
		expect(theirs.includes(secret)).toBe(true);
		expect(theirs.includes(`Doc ${u}`)).toBe(false);
		expect(theirs.includes(img.key)).toBe(false);

		await trashAndDelete(me, d.id);
		await trashAndDelete(me, db.id);
		await trashAndDelete(me, gone.id);
		await trashAndDelete(other, theirDoc.id);
		await trashAndDelete(other, theirDb.id);
	});

	test('streams a large workspace completely (many pages and rows span several reads)', async () => {
		const u = uniq('many');
		const ids: string[] = [];
		for (let i = 0; i < 23; i++) ids.push((await create(me, { kind: 'doc', title: `${u} doc ${i}` })).id);
		const csv = ['name,n', ...Array.from({ length: 450 }, (_, i) => `${u} row ${i},${i}`)].join('\n');
		const db = await (await importCsv(me, csv, `${u}.csv`)).json();

		const backup = await (await me.get('/api/export/backup')).json();
		const pageIds = new Set<string>(backup.pages.map((p: { id: string }) => p.id));
		expect(pageIds.size).toBe(backup.pages.length); // no page twice
		for (const id of [...ids, db.id]) expect(pageIds.has(id), id).toBe(true);
		const mine = backup.rows.filter((r: { page_id: string }) => r.page_id === db.id);
		expect(mine).toHaveLength(450);
		expect(new Set(backup.rows.map((r: { id: string }) => r.id)).size).toBe(backup.rows.length);
		// every row belongs to a page that is in the file
		expect(backup.rows.every((r: { page_id: string }) => pageIds.has(r.page_id))).toBe(true);

		for (const id of [...ids, db.id]) await trashAndDelete(me, id);
	});

	test('is refused when signed out', async () => {
		expect((await (await anonymous()).get('/api/export/backup')).status()).toBe(401);
	});
});

// ---------------------------------------------------------------------------------------------- import: Markdown

test.describe('import: Markdown', () => {
	test('creates a document: title from the first heading, formatting kept, unsafe links and foreign images dropped', async () => {
		const img = await upload(me);
		const u = uniq('imp');
		const md = [
			`# Imported ${u}`,
			'',
			`Hello **world** and *you*, see [ok](https://example.com/a) and [bad](javascript:alert(1)) and [data](data:text/html,x).`,
			'',
			`![mine](${img.url}) ![remote](https://evil.test/track.png) ![inline](data:image/png;base64,AAAA)`,
			'',
			'- a',
			'  - b',
			'',
			'```ts',
			'let x = 1;',
			'```',
			''
		].join('\n');
		const r = await importMd(me, md, 'whatever.md');
		expect(r.status(), await r.text()).toBe(201);
		const out = await r.json();
		expect(out).toMatchObject({ title: `Imported ${u}`, kind: 'doc', url: `/p/${out.id}`, dropped_images: 2 });
		expect(out.warnings).toHaveLength(1);
		expect(out.warnings[0]).toMatch(/2 images were skipped/);

		const page = await get(me, out.id);
		expect(page.title).toBe(`Imported ${u}`);
		expect(page.parent_id).toBeNull();
		expect(page.content.content[0]).toEqual(para(text('Hello '), text('world', { type: 'bold' }), text(' and '), text('you', { type: 'italic' }), text(', see '), text('ok', { type: 'link', attrs: { href: 'https://example.com/a' } }), text(' and bad and data.')));
		expect(page.content.content[1]).toEqual({ type: 'image', attrs: { src: img.url, alt: 'mine' } });
		const json = JSON.stringify(page.content);
		for (const forbidden of ['evil.test', 'javascript', 'data:', 'base64']) expect(json.includes(forbidden), forbidden).toBe(false);
		expect(page.content.content.map((n: { type: string }) => n.type)).toEqual(['paragraph', 'image', 'bulletList', 'codeBlock']);
		await trashAndDelete(me, out.id);
	});

	test('takes the title from the file name when there is no heading; accepts a raw body as well as multipart', async () => {
		const a = await (await importMd(me, 'No heading here, just text.', 'Weekly notes.md')).json();
		expect(a.title).toBe('Weekly notes');
		const rawR = await me.post('/api/import/markdown?filename=' + encodeURIComponent('..\\..\\Raw upload.markdown'), { headers: { 'Content-Type': 'text/markdown' }, data: '## Not a title\n\nbody' });
		expect(rawR.status(), await rawR.text()).toBe(201);
		const b = await rawR.json();
		expect(b.title).toBe('Raw upload');
		expect((await get(me, b.id)).content.content[0].type).toBe('heading');
		const c = await (await me.post('/api/import/markdown', { headers: { 'Content-Type': 'text/markdown' }, data: 'text' })).json();
		expect(c.title).toBe('Imported document');
		for (const x of [a, b, c]) await trashAndDelete(me, x.id);
	});

	test('puts the page under a parent only when it is one of the user\u2019s own live documents', async () => {
		const parent = await create(me, { kind: 'doc', title: uniq('parent') });
		const ok = await importMd(me, '# Child', 'c.md', parent.id);
		expect(ok.status(), await ok.text()).toBe(201);
		expect((await get(me, (await ok.json()).id)).parent_id).toBe(parent.id);

		const theirs = await create(other, { kind: 'doc', title: uniq('theirs') });
		const db = await create(me, { kind: 'database', title: uniq('db') });
		const trashed = await create(me, { kind: 'doc', title: uniq('trashed') });
		await me.delete(`/api/pages/${trashed.id}`);
		for (const [name, id] of [['another user\u2019s page', theirs.id], ['a database', db.id], ['a trashed page', trashed.id], ['a made-up id', '00000000-0000-4000-8000-000000000000'], ['not an id', 'nope']] as const) {
			const r = await importMd(me, '# Nope', 'n.md', id);
			expect(r.status(), name).toBe(400);
		}
		const raw = await me.post(`/api/import/markdown?filename=a.md&parent_id=${theirs.id}`, { headers: { 'Content-Type': 'text/plain' }, data: 'x' });
		expect(raw.status()).toBe(400);
		await trashAndDelete(other, theirs.id);
		await trashAndDelete(me, parent.id);
		await trashAndDelete(me, db.id);
		await me.delete(`/api/pages/${trashed.id}?permanent=1`);
	});

	test('is searchable straight away (the search index is filled)', async () => {
		const word = uniq('zorblax').replace(/-/g, '');
		const r = await (await importMd(me, `# Findable\n\nThe secret word is ${word}.`)).json();
		const hits = await (await me.get(`/api/search?q=${word}`)).json();
		expect(hits.map((h: { id: string }) => h.id)).toContain(r.id);
		const titleHits = await (await me.get('/api/search?q=findable')).json();
		expect(titleHits.map((h: { id: string }) => h.id)).toContain(r.id);
		await trashAndDelete(me, r.id);
	});

	test('limits: 2 MB, binary files, wrong content types, missing file, signed out, cross-site', async () => {
		const tooBig = await importMd(me, 'a'.repeat(2_000_001));
		expect(tooBig.status()).toBe(413);
		expect((await tooBig.json()).message).toBe('file too large (max 2 MB)');
		expect((await me.post('/api/import/markdown?filename=big.md', { headers: { 'Content-Type': 'text/markdown' }, data: Buffer.alloc(2_100_000, 97) })).status()).toBe(413);
		// under 2 MB as text, but the converted document would not fit in a page (1.5 MB)
		const longLines = Array.from({ length: 40_000 }, (_, i) => `paragraph number ${i} with some words`).join('\n\n');
		expect(longLines.length).toBeLessThan(2_000_000);
		const tooLong = await importMd(me, longLines);
		expect(tooLong.status()).toBe(413);
		expect((await tooLong.json()).message).toMatch(/larger than a page can hold/);
		expect((await importMd(me, Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 1, 2, 3]))).status()).toBe(415); // a zip
		expect((await me.post('/api/import/markdown', { data: { markdown: '# x' } })).status()).toBe(415); // JSON
		expect((await me.post('/api/import/markdown', { multipart: { other: 'x' } })).status()).toBe(400);
		expect((await (await anonymous()).post('/api/import/markdown', { multipart: { file: { name: 'a.md', mimeType: 'text/markdown', buffer: Buffer.from('# x') } } })).status()).toBe(401);
		expect((await me.post('/api/import/markdown?filename=a.md', { headers: { Origin: 'https://evil.test', 'Content-Type': 'text/markdown' }, data: '# x' })).status()).toBe(403);
	});

	test('hostile 2 MB files are answered quickly', async () => {
		test.setTimeout(120_000);
		for (const unit of ['*a ', '[a](', '> ', '- ', '`', '<!--', '| a | b |\n| - | - |\n', '![x](/api/files/a/b) ', '_a*b ', '\\*']) {
			const body = unit.repeat(Math.floor(1_900_000 / unit.length));
			const t0 = Date.now();
			const r = await me.post('/api/import/markdown?filename=hostile.md', { headers: { 'Content-Type': 'text/markdown' }, data: body, timeout: 60_000 });
			const ms = Date.now() - t0;
			expect([201, 413], `${JSON.stringify(unit)} -> ${r.status()}`).toContain(r.status());
			expect(ms, `${JSON.stringify(unit)} took ${ms} ms`).toBeLessThan(15_000);
			if (r.status() === 201) await trashAndDelete(me, (await r.json()).id);
		}
	});

	test('an import lands in the importing user\u2019s account only', async () => {
		const r = await (await importMd(other, '# Theirs only', 'theirs.md')).json();
		expect((await me.get(`/api/pages/${r.id}`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${r.id}/export?format=md`)).status()).toBe(404);
		expect((await get(other, r.id)).title).toBe('Theirs only');
		await trashAndDelete(other, r.id);
	});
});

// ---------------------------------------------------------------------------------------------- import: CSV

test.describe('import: CSV', () => {
	test('creates a database: first column is the title, types are inferred conservatively', async () => {
		const csv =
			'\uFEFFName,Qty,Done,Due,Code,Notes,Mixed,Empty\r\n' +
			'Alpha,3,true,2026-01-15,007,"multi\nline, ""quoted""",1,\r\n' +
			'Beta,-2.5,FALSE,2026-02-30x,010,plain,two,\r\n' +
			"'=1+1,10,,2026-03-01,5,'=cmd,3,\r\n" +
			',,,,,,,\r\n' + // all-empty: not a row
			'Gamma\r\n';
		const r = await importCsv(me, csv, 'My table.csv');
		expect(r.status(), await r.text()).toBe(201);
		const out = await r.json();
		expect(out).toMatchObject({ title: 'My table', kind: 'database', rows: 4, columns: 8, url: `/p/${out.id}` });

		const page = await get(me, out.id);
		expect(page.kind).toBe('database');
		expect(page.schema.properties.map((p: { name: string; type: string }) => [p.name, p.type])).toEqual([
			['Name', 'title'],
			['Qty', 'number'],
			['Done', 'checkbox'],
			['Due', 'text'], // one value is not a date
			['Code', 'text'], // leading zeros: an identifier, not a number
			['Notes', 'text'],
			['Mixed', 'text'],
			['Empty', 'text']
		]);
		expect(page.schema.views).toEqual([{ id: 'table', type: 'table', name: 'Table' }]);
		const ids = page.schema.properties.map((p: { id: string }) => p.id);
		expect(ids[0]).toBe('title');
		const rows = (await rowsOf(me, out.id)).map((x) => x.props);
		expect(rows).toEqual([
			{ title: 'Alpha', [ids[1]]: 3, [ids[2]]: true, [ids[3]]: '2026-01-15', [ids[4]]: '007', [ids[5]]: 'multi\nline, "quoted"', [ids[6]]: '1' },
			{ title: 'Beta', [ids[1]]: -2.5, [ids[3]]: '2026-02-30x', [ids[4]]: '010', [ids[5]]: 'plain', [ids[6]]: 'two' },
			{ title: '=1+1', [ids[1]]: 10, [ids[4]]: '5', [ids[3]]: '2026-03-01', [ids[5]]: '=cmd', [ids[6]]: '3' },
			{ title: 'Gamma' }
		]);
		await trashAndDelete(me, out.id);
	});

	test('detects dates, checkboxes and numbers when every value fits', async () => {
		const out = await (await importCsv(me, 'Task,Due,Done,Cost\nA,2026-01-01,true,1.5\nB,2024-02-29,false,2\nC,,,\n')).json();
		const page = await get(me, out.id);
		expect(page.schema.properties.map((p: { type: string }) => p.type)).toEqual(['title', 'date', 'checkbox', 'number']);
		expect((await rowsOf(me, out.id)).map((x) => x.props)).toEqual([
			{ title: 'A', c1: '2026-01-01', c2: true, c3: 1.5 },
			{ title: 'B', c1: '2024-02-29', c3: 2 }, // "false" is stored as no value
			{ title: 'C' }
		]);
		await trashAndDelete(me, out.id);
	});

	test('handles semicolon separated files, blank and duplicate column names, and header-only files', async () => {
		const a = await (await importCsv(me, 'Name;Score\nx;1\ny;2\n')).json();
		expect((await get(me, a.id)).schema.properties.map((p: { type: string }) => p.type)).toEqual(['title', 'number']);
		const b = await (await importCsv(me, 'A,A,,\n1,2,3,4\n', 'dups.csv')).json();
		expect((await get(me, b.id)).schema.properties.map((p: { name: string }) => p.name)).toEqual(['A', 'A 2', 'Column 3', 'Column 4']);
		const c = await importCsv(me, 'Only,A,Header\n', 'h.csv');
		expect(c.status()).toBe(201);
		expect((await c.json()).rows).toBe(0);
		for (const x of [a, b, await c.json()]) await trashAndDelete(me, x.id);
	});

	test('rows are searchable and keep their order', async () => {
		const word = uniq('quuxcsv').replace(/-/g, '');
		const out = await (await importCsv(me, `Name,Note\nfirst,${word}\nsecond,beta\nthird,gamma\n`)).json();
		const hits = await (await me.get(`/api/search?q=${word}`)).json();
		expect(hits.some((h: { type: string; page_id: string }) => h.type === 'row' && h.page_id === out.id)).toBe(true);
		expect((await rowsOf(me, out.id)).map((r) => r.props.title)).toEqual(['first', 'second', 'third']);
		await trashAndDelete(me, out.id);
	});

	test('limits: 5,000 rows and 30 columns are allowed, one more of either is refused', async () => {
		test.setTimeout(120_000);
		const rows = (n: number) => ['name,n', ...Array.from({ length: n }, (_, i) => `row ${i},${i}`)].join('\n');
		const ok = await importCsv(me, rows(5000), 'max.csv');
		expect(ok.status(), await ok.text()).toBe(201);
		const out = await ok.json();
		expect(out.rows).toBe(5000);
		expect(await rowsOf(me, out.id)).toHaveLength(5000);
		await trashAndDelete(me, out.id);

		const tooManyRows = await importCsv(me, rows(5001));
		expect(tooManyRows.status()).toBe(413);
		expect((await tooManyRows.json()).message).toBe('The file has more than 5000 rows (the limit is 5000).');
		const cols = (n: number) => `${Array.from({ length: n }, (_, i) => `c${i}`).join(',')}\n${Array.from({ length: n }, (_, i) => i).join(',')}\n`;
		const thirty = await importCsv(me, cols(30));
		expect(thirty.status(), await thirty.text()).toBe(201);
		await trashAndDelete(me, (await thirty.json()).id);
		const tooManyCols = await importCsv(me, cols(31));
		expect(tooManyCols.status()).toBe(413);
		expect((await tooManyCols.json()).message).toMatch(/more than 30 columns/);
		expect((await importCsv(me, 'a\n' + 'x'.repeat(10_001))).status()).toBe(413); // a cell over 10,000 characters
		expect((await importCsv(me, 'a,b\n' + 'x,y\n'.repeat(600_000))).status()).toBe(413); // over 2 MB
	});

	test('refuses what it cannot read: empty, unterminated quote, extra values, binary, wrong type', async () => {
		for (const [name, body, status, message] of [
			['empty', '', 400, /empty|no (rows|data|columns)|header/i],
			['blank lines only', '\n\n\n', 400, /empty|no (rows|data|columns)|header/i],
			['unterminated quote', 'a,b\n1,"oops\n2,3', 400, /never closed/],
			['more values than columns', 'a,b\n1,2,3\n', 400, /more values|columns/i],
			['binary', Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0]), 415, /binary/]
		] as const) {
			const r = await importCsv(me, body);
			expect(r.status(), name).toBe(status);
			// the reason itself reaches the caller (the app-wide handler would otherwise reduce it to "Request rejected")
			const answer = await r.json();
			expect(answer.status, name).toBe(status);
			expect(answer.message, name).toMatch(message);
		}
		expect((await importCsv(me, 'a,b\n1,2,\n,,\n')).status()).toBe(201); // trailing empty cells are fine
		expect((await me.post('/api/import/csv', { data: { csv: 'a' } })).status()).toBe(415);
		expect((await (await anonymous()).post('/api/import/csv', { multipart: { file: { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('a') } } })).status()).toBe(401);
	});

	test('a failed import leaves no half-built database behind', async () => {
		const u = uniq('failed');
		expect((await importCsv(me, 'a,b\n1,2,3\n', `${u}-wide.csv`)).status()).toBe(400);
		expect((await importCsv(me, 'a\n"unterminated', `${u}-quote.csv`)).status()).toBe(400);
		expect((await importMd(me, Buffer.from([0x50, 0x4b, 0, 1]), `${u}-bin.md`)).status()).toBe(415);
		const titles = [...(await (await me.get('/api/pages')).json()), ...(await (await me.get('/api/pages?trash=1')).json())].map((p: { title: string }) => p.title);
		expect(titles.filter((t) => t.includes(u))).toEqual([]);
	});

	test('hostile 2 MB files are answered quickly', async () => {
		test.setTimeout(120_000);
		for (const unit of [',', '"', '",', '\n', '\r', 'a,"b\n', '""', ';\t,']) {
			const body = unit.repeat(Math.floor(1_900_000 / unit.length));
			const t0 = Date.now();
			const r = await me.post('/api/import/csv?filename=hostile.csv', { headers: { 'Content-Type': 'text/csv' }, data: body, timeout: 60_000 });
			expect(Date.now() - t0, JSON.stringify(unit)).toBeLessThan(10_000);
			expect([201, 400, 413, 415], `${JSON.stringify(unit)} -> ${r.status()}`).toContain(r.status());
			if (r.status() === 201) await trashAndDelete(me, (await r.json()).id);
		}
	});

	test('put under a parent document like Markdown imports; another user\u2019s page is refused', async () => {
		const parent = await create(me, { kind: 'doc', title: uniq('p') });
		const ok = await importCsv(me, 'a,b\n1,2', 't.csv', parent.id);
		expect(ok.status(), await ok.text()).toBe(201);
		expect((await get(me, (await ok.json()).id)).parent_id).toBe(parent.id);
		const theirs = await create(other, { kind: 'doc', title: uniq('t') });
		expect((await importCsv(me, 'a\n1', 't.csv', theirs.id)).status()).toBe(400);
		await trashAndDelete(other, theirs.id);
		await trashAndDelete(me, parent.id);
	});
});

// ---------------------------------------------------------------------------------------------- round trips

test.describe('round trips: export -> import', () => {
	test('a document comes back with the same title and the same content', async () => {
		const img = await upload(me);
		const u = uniq('rt');
		const title = `Round trip *${u}* [1]`;
		const content = doc(
			{ type: 'heading', attrs: { level: 2 }, content: [text('Heading with '), text('code', { type: 'code' })] },
			para(text('Plain, '), text('bold', { type: 'bold' }), text(', '), text('italic', { type: 'italic' }), text(', '), text('struck', { type: 'strike' }), text(', and a '), text('link', { type: 'link', attrs: { href: 'https://example.com/a_(b)?x=1&y=2' } }), text('.')),
			para(text('1. not a list # not a heading * not italic _ [brackets] <tags> ~ \\ `ticks`'), { type: 'hardBreak' }, text('after the break')),
			{ type: 'bulletList', content: [{ type: 'listItem', content: [para(text('a')), { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [para(text('three'))] }] }] }, { type: 'listItem', content: [para(text('b'))] }] },
			{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [para(text('done'))] }, { type: 'taskItem', attrs: { checked: false }, content: [para(text('todo'))] }] },
			{ type: 'blockquote', content: [para(text('quoted')), { type: 'blockquote', content: [para(text('nested'))] }] },
			{ type: 'codeBlock', attrs: { language: 'ts' }, content: [text('const a = `x`;\n\nif (a) {\n  b();\n}')] },
			{ type: 'horizontalRule' },
			{ type: 'image', attrs: { src: img.url, alt: 'a cat' } },
			para(text('Ünïcödé 日本語 🚀 text'))
		);
		const page = await create(me, { kind: 'doc', title });
		await patch(me, page.id, { content });

		const md = await (await me.get(`/api/pages/${page.id}/export?format=md`)).text();
		const back = await (await importMd(me, md, 'ignored.md')).json();
		const copy = await get(me, back.id);
		expect(copy.title).toBe(title);
		expect(copy.content).toEqual(content);
		expect(back.warnings).toEqual([]);

		// and once more: the copy exports to exactly the same Markdown
		expect(await (await me.get(`/api/pages/${copy.id}/export?format=md`)).text()).toBe(md);
		await trashAndDelete(me, page.id);
		await trashAndDelete(me, copy.id);
	});

	test('editor-only nodes degrade to readable Markdown and import as ordinary blocks', async () => {
		const page = await create(me, { kind: 'doc', title: uniq('rich') });
		await patch(me, page.id, {
			content: doc(
				{ type: 'callout', attrs: { icon: '💡' }, content: [para(text('Remember this'))] },
				{ type: 'details', content: [{ type: 'detailsSummary', content: [text('More')] }, { type: 'detailsContent', content: [para(text('Hidden body'))] }] },
				{
					type: 'table',
					content: [
						{ type: 'tableRow', content: [{ type: 'tableHeader', content: [para(text('A'))] }, { type: 'tableHeader', content: [para(text('B'))] }] },
						{ type: 'tableRow', content: [{ type: 'tableCell', content: [para(text('x', { type: 'bold' }))] }, { type: 'tableCell', content: [para(text('y'))] }] }
					]
				},
				para(text('u', { type: 'underline' }), text(' '), text('h', { type: 'highlight', attrs: { color: 'yellow' } }), text(' '), text('c', { type: 'textColor', attrs: { color: 'red' } }))
			)
		});
		const md = await (await me.get(`/api/pages/${page.id}/export?format=md`)).text();
		expect(md).toContain('> 💡 Remember this');
		expect(md).toContain('- More\n\n  Hidden body');
		expect(md).toContain('| A | B |\n| --- | --- |\n| **x** | y |');
		expect(md).toContain('u h c');
		const back = await (await importMd(me, md)).json();
		const copy = await get(me, back.id);
		expect(copy.content.content.map((n: { type: string }) => n.type)).toEqual(['blockquote', 'bulletList', 'table', 'paragraph']);
		expect(JSON.stringify(copy.content)).toContain('Hidden body');
		await trashAndDelete(me, page.id);
		await trashAndDelete(me, copy.id);
	});

	test('a database comes back with the same rows, values and column types', async () => {
		const db = await create(me, { kind: 'database', title: uniq('rtdb') });
		await patch(me, db.id, {
			schema: {
				properties: [
					{ id: 'title', name: 'Task', type: 'title' },
					{ id: 'qty', name: 'Qty', type: 'number' },
					{ id: 'done', name: 'Done', type: 'checkbox' },
					{ id: 'due', name: 'Due', type: 'date' },
					{ id: 'note', name: 'Note', type: 'text' }
				],
				views: [{ id: 'table', type: 'table', name: 'Table' }]
			}
		});
		const originals = [
			{ title: 'Write, "tests"', qty: 3, done: true, due: '2026-12-31', note: 'line1\nline2' },
			{ title: '=SUM(A1)', qty: -2.5, done: false, due: '2024-02-29', note: "'=already quoted" },
			{ title: '+1 and @mention', qty: 0, note: '-5' },
			{ title: 'ünï 日本 🚀', note: 'a;b' }
		];
		for (const o of originals) await addRow(me, db.id, o);

		const csv = await (await me.get(`/api/pages/${db.id}/export?format=csv`)).text();
		expect(csv).toContain("'=SUM(A1)"); // protected on the way out
		const back = await (await importCsv(me, csv, 'again.csv')).json();
		const copy = await get(me, back.id);
		expect(copy.schema.properties.map((p: { name: string; type: string }) => [p.name, p.type])).toEqual([
			['Task', 'title'],
			['Qty', 'number'],
			['Done', 'checkbox'],
			['Due', 'date'],
			['Note', 'text']
		]);
		const names = ['title', 'qty', 'done', 'due', 'note'];
		const ids = copy.schema.properties.map((p: { id: string }) => p.id);
		const got = (await rowsOf(me, copy.id)).map((r) => Object.fromEntries(names.filter((_, i) => ids[i] in r.props).map((n) => [n, r.props[ids[names.indexOf(n)]]])));
		// an unticked checkbox is stored as "no value" (false is never stored), so only ticked ones come back
		expect(got).toEqual(originals.map(({ done, ...rest }) => (done === true ? { ...rest, done } : rest)));
		await trashAndDelete(me, db.id);
		await trashAndDelete(me, copy.id);
	});
});

// ---------------------------------------------------------------------------------------------- storage clean-up

test.describe('storage clean-up (images nothing refers to)', () => {
	test.describe.configure({ mode: 'serial' });
	test.setTimeout(240_000);

	// `other` does the destructive work and `me` is the bystander whose old unused image must survive.
	const s: Record<string, { key: string; url: string }> = {};
	let docId = '';
	let coverId = '';
	let trashedId = '';
	let rowDbId = '';
	let versionPageId = '';
	let iconPageId = '';
	let myOld: { key: string; url: string };
	// `other` also holds images from the tests above that are younger than a day and so cannot be removed yet: every
	// count below is relative to what was there before this block added its own.
	let base: Awaited<ReturnType<typeof sweep>>;

	test('setup: images in every kind of place, all older than a day except one', async () => {
		await sweep(other, { dry_run: false }); // start from a clean slate: this account only exists for tests
		base = await sweep(other, { dry_run: true });
		for (const n of ['inDoc', 'cover', 'inTrashedDoc', 'inRow', 'inVersion', 'icon', 'orphan', 'fresh']) s[n] = await upload(other);
		const d = await create(other, { kind: 'doc', title: uniq('uses image') });
		docId = d.id;
		await patch(other, d.id, { content: doc(para(text('x')), { type: 'image', attrs: { src: s.inDoc!.url, alt: '' } }) });
		const c = await create(other, { kind: 'doc', title: uniq('cover') });
		coverId = c.id;
		await patch(other, c.id, { cover_key: s.cover!.key });
		const ic = await create(other, { kind: 'doc', title: uniq('icon') });
		iconPageId = ic.id;
		await patch(other, ic.id, { icon: `file:${s.icon!.key}` }); // an uploaded page icon is an image reference too
		const t = await create(other, { kind: 'doc', title: uniq('trashed with image') });
		trashedId = t.id;
		await patch(other, t.id, { content: doc({ type: 'image', attrs: { src: s.inTrashedDoc!.url, alt: '' } }) });
		await other.delete(`/api/pages/${t.id}`);
		const db = await create(other, { kind: 'database', title: uniq('db with image') });
		rowDbId = db.id;
		await addRow(other, db.id, { title: `see ${s.inRow!.url}` });
		const v = await create(other, { kind: 'doc', title: uniq('has history') });
		versionPageId = v.id;
		// the migrations run before the tests, so version history exists in this database
		expect(d1(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'page_versions';`)[0]!.results).toHaveLength(1);

		myOld = await upload(me);
		backdate([...Object.values(s).filter((f) => f !== s.fresh).map((f) => f.key), myOld.key]);
	});

	test('a dry run reports what a clean-up would remove and deletes nothing; no body means a dry run', async () => {
		const first = await sweep(other, { dry_run: true });
		expect(first.dry_run).toBe(true);
		expect(first.files.count).toBe(base.files.count + 8);
		expect(first.unused.count).toBe(base.unused.count + 2); // the orphan, and the one that only a saved version will use (set up below)
		expect(first.recent_unused.count).toBe(base.recent_unused.count + 1);
		expect(first.in_use.count).toBe(base.in_use.count + 5); // doc, cover, trashed doc, row, page icon
		expect(first.deleted).toEqual({ count: 0, bytes: 0 });
		const bare = await sweep(other); // no body at all
		expect(bare.dry_run).toBe(true);
		expect(bare.deleted.count).toBe(0);
		for (const f of Object.values(s)) expect(await fileStatus(other, f.url), f.key).toBe(200);
	});

	test('rejects malformed bodies', async () => {
		for (const body of [{ dry_run: 'no' }, { dry_run: false, force: true }, { dry_run: 1 }, []]) {
			const r = await other.post('/api/maintenance/sweep', { data: body });
			expect(r.status(), JSON.stringify(body)).toBe(400);
			expect((await r.json()).message, JSON.stringify(body)).not.toBe('Request rejected'); // says what is wrong
		}
		expect((await other.post('/api/maintenance/sweep', { headers: { 'Content-Type': 'application/json' }, data: '{not json' })).status()).toBe(400);
		expect((await (await anonymous()).post('/api/maintenance/sweep', { data: {} })).status()).toBe(401);
		expect((await other.post('/api/maintenance/sweep', { headers: { Origin: 'https://evil.test' }, data: {} })).status()).toBe(403);
	});

	test('a saved version keeps an image alive even when the page no longer shows it', async () => {
		const marker = `ver-${Date.now().toString(36)}`;
		const content = JSON.stringify(doc({ type: 'image', attrs: { src: s.inVersion!.url, alt: '' } }));
		d1(
			`INSERT INTO page_versions (id, user_id, page_id, title, content, created_at, size, reason, preview)
			 SELECT '${marker}', user_id, id, title, '${content}', ${Date.now()}, ${content.length}, 'manual', '' FROM pages WHERE id = '${versionPageId}';`
		);
		const r = await sweep(other, { dry_run: true });
		expect(r.unused.count).toBe(base.unused.count + 1); // only the orphan
		expect(r.in_use.count).toBe(base.in_use.count + 6); // doc, cover, trashed doc, row, the version + a page icon
	});

	test('the real clean-up deletes only unused images older than 24 hours', async () => {
		const r = await sweep(other, { dry_run: false });
		expect(r.dry_run).toBe(false);
		expect(r.deleted).toEqual({ count: base.unused.count + 1, bytes: (base.unused.count + 1) * PNG_1PX.length });
		expect(r.remaining).toBe(0);
		expect(await fileStatus(other, s.orphan!.url)).toBe(404);
		for (const name of ['inDoc', 'cover', 'inTrashedDoc', 'inRow', 'fresh', 'inVersion', 'icon']) expect(await fileStatus(other, s[name]!.url), name).toBe(200);
		// the object is gone from the bucket too, not just hidden by the database row
		expect(r2Has(s.orphan!.key)).toBe(false);
		expect(r2Has(s.inDoc!.key)).toBe(true);
		expect(r2Has(s.fresh!.key)).toBe(true);
	});

	test('it never touches another user\u2019s images', async () => {
		expect(await fileStatus(me, myOld.url)).toBe(200);
		const mine = await sweep(me, { dry_run: true });
		expect(mine.unused.count).toBeGreaterThanOrEqual(1); // the old, unused image of the bystander is still waiting
		expect(mine.files.count).not.toBe(0);
		// nothing in `other`'s results includes mine
		const theirs = await sweep(other, { dry_run: true });
		expect(theirs.files.count).toBe(base.files.count + 7);
		expect(await fileStatus(other, myOld.url)).toBe(404); // and it is still not theirs to read
		expect(r2Has(myOld.key)).toBe(true);
	});

	test('is repeatable, and freeing a page frees its images on the next clean-up', async () => {
		expect((await sweep(other, { dry_run: false })).deleted.count).toBe(0);
		// delete the document that used `inDoc` forever
		await trashAndDelete(other, docId);
		const r = await sweep(other, { dry_run: false });
		expect(r.deleted.count).toBe(1);
		expect(await fileStatus(other, s.inDoc!.url)).toBe(404);
		expect(await fileStatus(other, s.cover!.url)).toBe(200); // still the cover of another page

		// an image that only a saved version used is released when that version goes away
		d1(`DELETE FROM page_versions WHERE page_id = '${versionPageId}';`);
		expect((await sweep(other, { dry_run: false })).deleted.count).toBe(1);
		expect(await fileStatus(other, s.inVersion!.url)).toBe(404);
	});

	test('teardown', async () => {
		// the bystander's leftover test image: remove it by hand, a real clean-up of that account is not something a test may run
		d1(`DELETE FROM files WHERE key = '${myOld.key}';`);
		r2Delete(myOld.key);
		for (const id of [coverId, trashedId, rowDbId, versionPageId, iconPageId]) await trashAndDelete(other, id).catch(() => {});
		await sweep(other, { dry_run: false });
		expect(await fileStatus(me, myOld.url)).toBe(404); // its database row is gone
	});
});

// ---------------------------------------------------------------------------------------------- browser: helpers

/** A second signed-in browser context (for tests that must act as another user). Same console-error watch as the `app` fixture. */
async function openAs(browser: Browser, email: string, colorScheme: 'light' | 'dark') {
	const jar = await signedIn(email);
	const ctx = await browser.newContext({ baseURL: BASE, colorScheme, storageState: await jar.storageState() });
	await jar.dispose();
	const page = await ctx.newPage();
	const problems: string[] = [];
	page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
	page.on('console', (m) => {
		if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`);
	});
	return { page, problems, close: () => ctx.close() };
}

async function expectAllReadable(page: BrowserPage, scheme: 'dark' | 'light') {
	await expectReadable(page, scheme);
	const { checked, bad } = await unreadableText(page, scheme);
	expect(checked, 'the text check looked at something').toBeGreaterThan(5);
	expect(bad, 'unreadable text').toEqual([]);
}
const sizeText = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);
/** The id of the page the browser has navigated to (waits for the navigation to finish). */
async function openedPageId(page: BrowserPage): Promise<string> {
	await page.waitForURL(/\/p\/[0-9a-f-]{36}$/);
	return /\/p\/([0-9a-f-]{36})/.exec(page.url())![1]!;
}

// ---------------------------------------------------------------------------------------------- browser: Settings

test.describe('settings screen', () => {
	test('the sidebar links to it, and it has export, import and storage sections', async ({ app }) => {
		await go(app, '/');
		await app.getByTestId('settings-link').click();
		await expect(app).toHaveURL(/\/settings$/);
		await expect(app.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
		for (const id of ['export-section', 'import-section', 'storage-section']) await expect(app.getByTestId(id)).toBeVisible();
		await expect(app.getByTestId('export-section')).toContainText('images themselves are not inside the file');
		await expect(app.getByTestId('storage-images')).toContainText(/\d+ images?/);
		await expect(app.getByTestId('storage-unused')).not.toContainText('checking');
		await expect(app.getByTestId('storage-error')).toHaveCount(0);
	});

	test('"Download full backup" downloads a JSON file with my pages and none of anyone else\u2019s', async ({ app }) => {
		const mine = await create(me, { kind: 'doc', title: uniq('settings backup') });
		const theirs = await create(other, { kind: 'doc', title: uniq('not mine') });
		await go(app, '/settings');
		const [download] = await Promise.all([app.waitForEvent('download'), app.getByTestId('download-backup').click()]);
		expect(download.suggestedFilename()).toMatch(/^Flow-backup-\d{4}-\d{2}-\d{2}\.json$/);
		const text = readFileSync((await download.path())!, 'utf8');
		const backup = JSON.parse(text);
		expect(backup.version).toBe(1);
		expect(backup.pages.some((p: { id: string }) => p.id === mine.id)).toBe(true);
		expect(text.includes(theirs.id) || text.includes(theirs.title)).toBe(false);
		await expect(app).toHaveURL(/\/settings$/); // a download, not a navigation
		await trashAndDelete(me, mine.id);
		await trashAndDelete(other, theirs.id);
	});

	test('importing a Markdown file creates a document that opens in the editor', async ({ app }) => {
		const t = uniq('Picked');
		await go(app, '/settings');
		await app.getByTestId('import-markdown').setInputFiles({
			name: 'ignored-name.md',
			mimeType: 'text/markdown',
			buffer: Buffer.from(`# ${t}\n\nHello **picked** world.\n\n![tracker](https://evil.test/a.png)\n`)
		});
		await expect(app.getByTestId('import-markdown-result')).toContainText(t);
		await expect(app.getByTestId('import-markdown-warning')).toContainText('1 image was skipped');
		await expect(app.getByTestId('import-markdown-error')).toHaveCount(0);
		await expect(app.getByTestId('tree-item').filter({ hasText: t })).toHaveCount(1); // the sidebar knows about it
		await app.getByTestId('import-markdown-link').click();
		await expect(app).toHaveURL(/\/p\/[0-9a-f-]{36}$/);
		await expect(app.getByTestId('title')).toHaveValue(t);
		await expect(app.locator('.tiptap')).toContainText('Hello picked world.');
		await expect(app.locator('.tiptap img')).toHaveCount(0);
		await trashAndDelete(me, await openedPageId(app));
	});

	test('importing a CSV file creates a database whose rows are in the table', async ({ app }) => {
		const t = uniq('Sheet');
		await go(app, '/settings');
		await app.getByTestId('import-csv').setInputFiles({ name: `${t}.csv`, mimeType: 'text/csv', buffer: Buffer.from('Name,Qty,Done\r\nApples,3,true\r\nPears,5,false\r\n') });
		await expect(app.getByTestId('import-csv-result')).toContainText(`Imported \u201c${t}\u201d (2 rows, 3 columns)`);
		await app.getByTestId('import-csv-link').click();
		await expect(app.getByTestId('table-view')).toBeVisible();
		await expect(app.getByTestId('row')).toHaveCount(2);
		await expect(app.getByTestId('title')).toHaveValue(t);
		await trashAndDelete(me, await openedPageId(app));
	});

	test('problems with a file are explained in plain words, and the next file still works', async ({ app }) => {
		const posts: string[] = [];
		app.on('request', (r) => r.method() === 'POST' && r.url().includes('/api/import/') && posts.push(r.url()));
		await go(app, '/settings');

		await app.getByTestId('import-markdown').setInputFiles({ name: 'photo.md', mimeType: 'text/markdown', buffer: Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 1, 2, 3]) });
		await expect(app.getByTestId('import-markdown-error')).toContainText('binary');
		await expect(app.getByTestId('import-markdown-result')).toHaveCount(0);

		await app.getByTestId('import-csv').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,"never closed\n') });
		await expect(app.getByTestId('import-csv-error')).toBeVisible();
		expect(await app.getByTestId('import-csv-error').innerText()).toMatch(/quote/i);

		const before = posts.length;
		await app.getByTestId('import-markdown').setInputFiles({ name: 'huge.md', mimeType: 'text/markdown', buffer: Buffer.alloc(2_000_001, 97) });
		await expect(app.getByTestId('import-markdown-error')).toContainText('the limit is 2 MB');
		expect(posts.length, 'too big: refused before anything was sent').toBe(before);

		const t = uniq('after errors');
		await app.getByTestId('import-markdown').setInputFiles({ name: 'ok.md', mimeType: 'text/markdown', buffer: Buffer.from(`# ${t}\n`) });
		await expect(app.getByTestId('import-markdown-result')).toContainText(t);
		await expect(app.getByTestId('import-markdown-error')).toHaveCount(0);
		await expect(app.getByTestId('import-csv-error')).toBeVisible(); // each picker keeps its own message
		await app.getByTestId('import-markdown-link').click();
		await trashAndDelete(me, await openedPageId(app));
	});

	test('a document and a database can be exported from the page menu', async ({ app }) => {
		const t = uniq('menu export');
		const d = await create(me, { kind: 'doc', title: t });
		await patch(me, d.id, { content: doc(para(text('From the menu.'))) });
		await go(app, `/p/${d.id}`);
		await app.getByTestId('page-options-button').click();
		const [md] = await Promise.all([app.waitForEvent('download'), app.getByTestId('export-md').click()]);
		expect(md.suggestedFilename()).toBe(`${t}.md`);
		expect(readFileSync((await md.path())!, 'utf8')).toBe(`# ${t}\n\nFrom the menu.\n`);

		const db = await create(me, { kind: 'database', title: `${t} db` });
		await addRow(me, db.id, { title: 'Row one', status: 'todo' });
		await go(app, `/p/${db.id}`);
		await app.getByTestId('page-options-button').click();
		const [csv] = await Promise.all([app.waitForEvent('download'), app.getByTestId('export-csv').click()]);
		expect(csv.suggestedFilename()).toBe(`${t} db.csv`);
		expect(readFileSync((await csv.path())!, 'utf8')).toBe('Name,Status,Due\r\nRow one,To do,\r\n');
		await trashAndDelete(me, d.id);
		await trashAndDelete(me, db.id);
	});

	for (const scheme of ['dark', 'light'] as const) {
		test.describe(`${scheme} mode`, () => {
			test.use({ colorScheme: scheme });

			test('everything on the screen is readable, with import results and errors showing', async ({ app }) => {
				await go(app, '/settings');
				await expectAllReadable(app, scheme);
				const t = uniq('contrast');
				await app.getByTestId('import-markdown').setInputFiles({ name: 'c.md', mimeType: 'text/markdown', buffer: Buffer.from(`# ${t}\n\n![x](https://evil.test/x.png)\n`) });
				await expect(app.getByTestId('import-markdown-warning')).toBeVisible();
				await app.getByTestId('import-csv').setInputFiles({ name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('') });
				await expect(app.getByTestId('import-csv-error')).toBeVisible();
				await expectAllReadable(app, scheme);
				const body = await app.evaluate(() => getComputedStyle(document.body).backgroundColor);
				expect(body === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme); // the scheme under test is the one shown
				await app.getByTestId('import-markdown-link').click();
				await trashAndDelete(me, await openedPageId(app));
			});

			test('clean-up: shows how many and how big, asks first, and deletes only what is unused', async ({ browser }) => {
				test.setTimeout(120_000);
				// A separate test account: the clean-up is real here, and must never run against the developer\u2019s own images.
				await sweep(other, { dry_run: false }); // start with nothing old and unused
				const [a, b, inUse] = [await upload(other), await upload(other), await upload(other)];
				const holder = await create(other, { kind: 'doc', title: uniq('holds an image') });
				await patch(other, holder.id, { content: doc({ type: 'image', attrs: { src: inUse.url, alt: '' } }) });
				backdate([a.key, b.key, inUse.key]);
				const total = (await sweep(other, { dry_run: true })).files;

				const o = await openAs(browser, OTHER, scheme);
				try {
					const s = o.page;
					await go(s, '/settings');
					await expect(s.getByTestId('storage-images')).toHaveText(`${total.count} ${total.count === 1 ? 'image' : 'images'} \u00b7 ${sizeText(total.bytes)}`);
					await expect(s.getByTestId('storage-unused')).toHaveText(`2 images \u00b7 ${sizeText(2 * PNG_1PX.length)}`);

					// the question first: how many, how big
					await s.getByTestId('cleanup-images').click();
					const dialog = s.getByTestId('cleanup-dialog');
					await expect(dialog).toBeVisible();
					await expect(dialog).toContainText(`2 unused images (${sizeText(2 * PNG_1PX.length)}) will be deleted permanently`);
					await expect(s.getByTestId('cleanup-dialog-confirm')).toHaveText('Delete 2 images');
					await expectAllReadable(s, scheme);

					// cancelling deletes nothing
					await s.getByTestId('cleanup-dialog-cancel').click();
					await expect(dialog).toBeHidden();
					expect(await fileStatus(other, a.url)).toBe(200);
					expect(await fileStatus(other, b.url)).toBe(200);
					await s.getByTestId('cleanup-images').click();
					await expect(dialog).toBeVisible();
					await s.keyboard.press('Escape');
					await expect(dialog).toBeHidden();
					expect(await fileStatus(other, a.url)).toBe(200);

					// confirming deletes the two unused images and nothing else
					await s.getByTestId('cleanup-images').click();
					await s.getByTestId('cleanup-dialog-confirm').click();
					await expect(s.getByTestId('cleanup-result')).toHaveText(`Deleted 2 images and freed ${sizeText(2 * PNG_1PX.length)}.`);
					await expect(s.getByTestId('storage-unused')).toHaveText('0 images \u00b7 0 B');
					expect(await fileStatus(other, a.url)).toBe(404);
					expect(await fileStatus(other, b.url)).toBe(404);
					expect(await fileStatus(other, inUse.url)).toBe(200);
					await expect(s.getByTestId('storage-images')).toHaveText(`${total.count - 2} ${total.count - 2 === 1 ? 'image' : 'images'} \u00b7 ${sizeText(total.bytes - 2 * PNG_1PX.length)}`);
					await expectAllReadable(s, scheme);

					// nothing left: it says so instead of asking
					await s.getByTestId('cleanup-images').click();
					await expect(s.getByTestId('cleanup-result')).toContainText('Nothing to clean up');
					await expect(dialog).toBeHidden();
				} finally {
					await trashAndDelete(other, holder.id);
					expect(o.problems, 'browser errors').toEqual([]);
					await o.close();
				}
			});
		});
	}
});

// ---------------------------------------------------------------------------------------------- browser: Trash

test.describe('trash screen asks in the app, not with the browser\u2019s own prompt', () => {
	const trashed = async (title: string) => {
		const p = await create(me, { kind: 'doc', title });
		await me.delete(`/api/pages/${p.id}`);
		return p;
	};
	const inTrash = async (id: string) => ((await (await me.get('/api/pages?trash=1')).json()) as { id: string }[]).some((p) => p.id === id);

	test('"Delete forever" opens a dialog first; Cancel and Escape keep the page, Confirm removes it', async ({ app }) => {
		const title = uniq('trash me');
		const p = await trashed(title);
		const native: string[] = [];
		app.on('dialog', (d) => native.push(d.message()));
		await go(app, '/trash');
		const row = app.getByTestId('trash-list').locator('li').filter({ hasText: title });
		await expect(row).toHaveCount(1);

		await row.getByTestId('delete-forever').click();
		const dialog = app.getByTestId('trash-dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText(title);
		await expect(dialog).toContainText('cannot be undone');
		await expect(app.getByTestId('trash-dialog-cancel')).toBeFocused(); // the safe choice has the focus
		expect(await inTrash(p.id)).toBe(true); // asking changes nothing

		await app.getByTestId('trash-dialog-cancel').click();
		await expect(dialog).toBeHidden();
		await expect(row).toHaveCount(1);

		await row.getByTestId('delete-forever').click();
		await expect(dialog).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		expect(await inTrash(p.id)).toBe(true);

		await row.getByTestId('delete-forever').click();
		await app.getByTestId('trash-dialog-confirm').click();
		await expect(dialog).toBeHidden();
		await expect(row).toHaveCount(0);
		expect(await inTrash(p.id)).toBe(false);
		expect((await me.get(`/api/pages/${p.id}`)).status()).toBe(404);
		expect(native, 'the browser\u2019s own confirm() was never used').toEqual([]);
	});

	test('"Empty trash" asks first; cancelling changes nothing, and confirming sends exactly one DELETE /api/trash', async ({ app }) => {
		const title = uniq('keep me');
		const p = await trashed(title);
		const native: string[] = [];
		app.on('dialog', (d) => native.push(d.message()));
		// Emptying the trash for real would also remove the developer\u2019s own trashed pages (and other tests\u2019), so the
		// confirm step is answered by a stand-in: the test proves the request is made, not that it is carried out.
		const deletes: string[] = [];
		await app.route('**/api/trash', async (route) => {
			deletes.push(route.request().method());
			await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deleted: 0 }) });
		});
		await go(app, '/trash');
		await expect(app.getByTestId('trash-list').locator('li').filter({ hasText: title })).toHaveCount(1);

		await app.getByTestId('empty-trash').click();
		const dialog = app.getByTestId('trash-dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('Empty the trash?');
		await app.getByTestId('trash-dialog-cancel').click();
		await expect(dialog).toBeHidden();
		expect(deletes).toEqual([]);

		await app.getByTestId('empty-trash').click();
		await app.getByTestId('trash-dialog-confirm').click();
		await expect(dialog).toBeHidden();
		await expect.poll(() => deletes).toEqual(['DELETE']);
		expect(await inTrash(p.id), 'the stand-in did not delete anything').toBe(true);
		expect(native).toEqual([]);
		await me.delete(`/api/pages/${p.id}?permanent=1`);
	});

	test('restoring still works without a dialog', async ({ app }) => {
		const title = uniq('restore me');
		const p = await trashed(title);
		await go(app, '/trash');
		const row = app.getByTestId('trash-list').locator('li').filter({ hasText: title });
		await row.getByTestId('restore').click();
		await expect(row).toHaveCount(0);
		await expect(app.getByTestId('trash-dialog')).toBeHidden();
		expect((await get(me, p.id)).trashed_at).toBeNull();
		await trashAndDelete(me, p.id);
	});

	for (const scheme of ['dark', 'light'] as const) {
		test.describe(`${scheme} mode`, () => {
			test.use({ colorScheme: scheme });

			test('the list and both dialogs are readable', async ({ app }) => {
				const title = uniq('readable');
				const p = await trashed(title);
				await go(app, '/trash');
				await expect(app.getByTestId('trash-list').locator('li').filter({ hasText: title })).toHaveCount(1);
				await expectAllReadable(app, scheme);

				await app.getByTestId('trash-list').locator('li').filter({ hasText: title }).getByTestId('delete-forever').click();
				await expect(app.getByTestId('trash-dialog')).toBeVisible();
				await expectAllReadable(app, scheme);
				await app.getByTestId('trash-dialog-cancel').click();

				await app.getByTestId('empty-trash').click();
				await expect(app.getByTestId('trash-dialog')).toBeVisible();
				await expectAllReadable(app, scheme);
				await app.getByTestId('trash-dialog-cancel').click();
				await expect(app.getByTestId('trash-dialog')).toBeHidden();
				await me.delete(`/api/pages/${p.id}?permanent=1`);
			});
		});
	}
});
