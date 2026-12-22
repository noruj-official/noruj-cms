import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';

// The database data contract and server: schema v2, the row API v2 (light list, get, create, patch, delete, duplicate, bulk),
// value validation per property type, limits, locked / trashed databases, search over rows, and tenant isolation.
// API level only (no browser): every assertion reads the server state back through the API.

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

// ------------------------------------------------------------------------------------------------------- helpers
type Json = Record<string, any>;
const ok = async (r: APIResponse, status = 200): Promise<Json> => {
	expect(r.status(), await r.text()).toBe(status);
	return status === 204 ? {} : r.json();
};
const message = async (r: APIResponse, status: number): Promise<string> => {
	expect(r.status(), await r.text().catch(() => '')).toBe(status);
	return ((await r.json()) as { message?: string }).message ?? '';
};
const wait = (ms = 12) => new Promise((r) => setTimeout(r, ms));
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...blocks: object[]) => ({ type: 'doc', content: blocks });
const word = (p: string) => uniq(p).replace(/-/g, '');

/** A schema with one property of every type. The relation points at the database itself (set after the page exists). */
function fullSchema(dbId: string) {
	return {
		properties: [
			{ id: 'title', name: 'Name', type: 'title' },
			{ id: 'notes', name: 'Notes', type: 'text' },
			{ id: 'cost', name: 'Cost', type: 'number', config: { format: 'currency', currency: 'EUR', decimals: 2 } },
			{
				id: 'status',
				name: 'Status',
				type: 'select',
				options: [
					{ id: 'todo', name: 'To do', color: 'gray' },
					{ id: 'doing', name: 'Doing', color: 'blue' },
					{ id: 'done', name: 'Done', color: 'green' }
				]
			},
			{
				id: 'tags',
				name: 'Tags',
				type: 'multi_select',
				options: [
					{ id: 'a', name: 'Alpha', color: 'red' },
					{ id: 'b', name: 'Beta', color: 'purple' }
				]
			},
			{ id: 'due', name: 'Due', type: 'date', config: { dateFormat: 'iso' } },
			{ id: 'ok', name: 'Reviewed', type: 'checkbox' },
			{ id: 'link', name: 'Link', type: 'url' },
			{ id: 'todos', name: 'Todos', type: 'checklist' },
			{ id: 'made', name: 'Created', type: 'created_time' },
			{ id: 'edited', name: 'Edited', type: 'last_edited_time' },
			{ id: 'rel', name: 'Related', type: 'relation', config: { databaseId: dbId } },
			{ id: 'pics', name: 'Pictures', type: 'media' }
		],
		views: [
			{ id: 'table', type: 'table', name: 'Table' },
			{ id: 'board', type: 'board', name: 'Board', groupBy: 'status' }
		]
	};
}

type Db = { id: string; title: string; schema: ReturnType<typeof fullSchema> };
async function newDb(ctx: APIRequestContext = me, prefix = 'db', mutate?: (s: ReturnType<typeof fullSchema>) => void): Promise<Db> {
	const page = await ok(await ctx.post('/api/pages', { data: { kind: 'database', title: uniq(prefix) } }), 201);
	const schema = fullSchema(page.id);
	mutate?.(schema);
	const r = await ok(await ctx.patch(`/api/pages/${page.id}`, { data: { schema } }));
	return { id: page.id, title: page.title, schema: r.schema };
}
const rowsOf = async (ctx: APIRequestContext, db: { id: string }): Promise<Json[]> => ok(await ctx.get(`/api/pages/${db.id}/rows`));
const addRow = async (db: { id: string }, data: object = {}, ctx: APIRequestContext = me): Promise<Json> => ok(await ctx.post(`/api/pages/${db.id}/rows`, { data }), 201);
const upload = async (ctx: APIRequestContext): Promise<string> => {
	const r = await ok(await ctx.post('/api/files', { multipart: { file: { name: 'pic.png', mimeType: 'image/png', buffer: PNG_1PX } } }), 201);
	return r.key as string;
};
const searchRows = async (ctx: APIRequestContext, q: string): Promise<Json[]> => {
	const r = await ctx.get(`/api/search?q=${encodeURIComponent(q)}&limit=50`);
	expect(r.status(), await r.text()).toBe(200);
	return ((await r.json()) as Json[]).filter((h) => h.type === 'row');
};
const trash = (db: { id: string }) => me.delete(`/api/pages/${db.id}`);

// ======================================================================================================= reads
test.describe('rows: light list, full get', () => {
	test('the list has no bodies but says which rows have one; GET one returns the body, icon and cover', async () => {
		const db = await newDb();
		const bare = await addRow(db, { props: { title: 'No body' } });
		const full = await addRow(db, { props: { title: 'With body' }, content: doc(para('Hello body')), icon: '🚀', cover: 'ocean' });
		expect(full).toMatchObject({ icon: '🚀', cover: 'ocean', has_content: true, content: doc(para('Hello body')) });
		expect(bare).toMatchObject({ icon: null, cover: null, has_content: false, content: null });

		const list = await rowsOf(me, db);
		expect(list.map((r) => r.id)).toEqual([bare.id, full.id]); // position order
		for (const r of list) expect(r).not.toHaveProperty('content');
		expect(list[1]).toMatchObject({ id: full.id, page_id: db.id, props: { title: 'With body' }, icon: '🚀', cover: 'ocean', has_content: true });
		expect(list[0]).toMatchObject({ icon: null, cover: null, has_content: false });
		expect(Object.keys(list[0]!).sort()).toEqual(['cover', 'created_at', 'has_content', 'icon', 'id', 'page_id', 'position', 'props', 'updated_at']);

		expect(await ok(await me.get(`/api/rows/${full.id}`))).toEqual(full);
		expect((await ok(await me.get(`/api/rows/${bare.id}`))).content).toBeNull();
	});

	test('a blank body is stored as no body', async () => {
		const db = await newDb();
		const row = await addRow(db, { content: doc({ type: 'paragraph' }) });
		expect(row).toMatchObject({ has_content: false, content: null });
		const withBody = await ok(await me.patch(`/api/rows/${row.id}`, { data: { content: doc(para('x')) } }));
		expect(withBody.has_content).toBe(true);
		const cleared = await ok(await me.patch(`/api/rows/${row.id}`, { data: { content: doc({ type: 'paragraph' }) } }));
		expect(cleared).toMatchObject({ has_content: false, content: null });
	});

	test('malformed ids are 404, unknown rows are 404', async () => {
		expect((await me.get('/api/rows/not-a-uuid')).status()).toBe(404);
		expect((await me.get('/api/rows/00000000-0000-4000-8000-000000000000')).status()).toBe(404);
		expect((await me.get('/api/pages/not-a-uuid/rows')).status()).toBe(404);
		const doc_ = await ok(await me.post('/api/pages', { data: { kind: 'doc' } }), 201);
		expect((await me.get(`/api/pages/${doc_.id}/rows`)).status()).toBe(400); // not a database
	});
});

// ============================================================================================ values per property
test.describe('row values: every property type, valid and invalid', () => {
	test('text, url and title: strings only, limits, the message names the property', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'T', notes: 'line one\nline two', link: 'https://example.com/a?b=c' } });
		expect(row.props).toEqual({ title: 'T', notes: 'line one\nline two', link: 'https://example.com/a?b=c' });

		const tooLong = await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { notes: 'x'.repeat(10_001) } } }), 400);
		expect(tooLong).toMatch(/notes/i);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { link: `https://x.test/${'a'.repeat(2000)}` } } }), 400)).toMatch(/link/i);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { notes: 5 } } }), 400)).toMatch(/notes/i);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { title: ['x'] } } }), 400)).toMatch(/name/i);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { notes: { a: 1 } } } })).status()).toBe(400); // objects would be deep-merged
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props.notes).toBe('line one\nline two'); // nothing was applied

		const cleared = await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { notes: null, link: '' } } }));
		expect(cleared.props).toEqual({ title: 'T' });
	});

	test('number: finite numbers only', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { cost: 12.5 } });
		expect(row.props.cost).toBe(12.5);
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { cost: 0 } } }))).props.cost).toBe(0);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { cost: '5' } } }), 400)).toMatch(/cost/i);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: { cost: true } } })).status()).toBe(400);
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { cost: null } } }))).props).not.toHaveProperty('cost');
	});

	test('select and multi-select: only the property’s own option ids; lists are replaced whole', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { status: 'doing', tags: ['a', 'b', 'a'] } });
		expect(row.props).toEqual({ status: 'doing', tags: ['a', 'b'] }); // de-duplicated
		expect(await message(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { status: 'ghost' } } }), 400)).toMatch(/status/i);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: ['a', 'ghost'] } } }), 400)).toMatch(/tags/i);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: 'a' } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { status: ['todo'] } } })).status()).toBe(400);
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: ['b'] } } }))).props.tags).toEqual(['b']);
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: [] } } }))).props).not.toHaveProperty('tags'); // [] = empty
	});

	test('date: a day, a day with a time, or a range; real calendar values only', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { due: '2026-02-28' } });
		for (const good of ['2026-12-31T09:30', '2024-02-29', '2026-01-01/2026-01-05', '2026-01-01T08:00/2026-01-01T17:30']) {
			expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { due: good } } }))).props.due, good).toBe(good);
		}
		for (const bad of ['2026-02-30', '2026-13-01', '26-01-01', 'tomorrow', '2026-01-05/2026-01-01', '2026-01-01/2026-01-05T10:00', '2026-01-01T24:00', 20260101]) {
			expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { due: bad } } }), 400), String(bad)).toMatch(/due/i);
		}
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props.due).toBe('2026-01-01T08:00/2026-01-01T17:30'); // the last good value stayed
	});

	test('checkbox: true is stored, false clears the cell', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { ok: true } });
		expect(row.props.ok).toBe(true);
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { ok: false } } }))).props).not.toHaveProperty('ok');
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { ok: true } } }))).props.ok).toBe(true);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { ok: 'yes' } } }), 400)).toMatch(/reviewed/i);
		expect((await ok(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { ok: false } } }), 201)).props).toEqual({}); // create stores no `false`
	});

	test('checklist: items {id?, text, done}; ids are made when missing; at most 100 items of 200 characters', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { todos: [{ text: 'milk', done: true }, { id: 'keep1', text: 'eggs', done: false }] } });
		const items = row.props.todos as { id: string; text: string; done: boolean }[];
		expect(items.map((i) => [i.text, i.done])).toEqual([['milk', true], ['eggs', false]]);
		expect(items[1]!.id).toBe('keep1');
		expect(items[0]!.id).toMatch(/^[a-zA-Z0-9_-]{1,40}$/);
		expect(new Set(items.map((i) => i.id)).size).toBe(2);

		const again = await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: [{ ...items[0]!, done: false }] } } }));
		expect(again.props.todos).toEqual([{ ...items[0]!, done: false }]); // replaced whole, not merged
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: [{ text: 'x'.repeat(201), done: false }] } } }), 400)).toMatch(/todos/i);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: Array.from({ length: 101 }, (_, i) => ({ text: `t${i}`, done: false })) } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: 'milk' } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: [{ id: 'd', text: 'a', done: false }, { id: 'd', text: 'b', done: false }] } } })).status()).toBe(400);
		const hundred = await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: Array.from({ length: 100 }, (_, i) => ({ text: `t${i}`, done: i % 2 === 0 })) } } }));
		expect(hundred.props.todos).toHaveLength(100);
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { todos: [] } } }))).props).not.toHaveProperty('todos');
	});

	test('created / last edited time are computed: they can never be written', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'x' } });
		for (const key of ['made', 'edited']) {
			expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { [key]: 12345 } } }), 400)).toMatch(/computed/i);
			expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { [key]: null } } })).status()).toBe(400);
			expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: { [key]: '2026-01-01' } } })).status()).toBe(400);
		}
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props).toEqual({ title: 'x' });
	});

	test('unknown properties are refused; so is a value for a property that is not in this database', async () => {
		const db = await newDb();
		expect(await message(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { bogus: 1 } } }), 400)).toContain('bogus');
		const row = await addRow(db);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { bogus: 'x' } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { surprise: 1 } })).status()).toBe(400); // unknown field of the body
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: 'x' } })).status()).toBe(400);
	});

	test('relation: only rows of the target database, found in one query; media: only your own uploaded images', async () => {
		const db = await newDb();
		const target = await addRow(db, { props: { title: 'target' } });
		const row = await addRow(db, { props: { rel: [target.id] } });
		expect(row.props.rel).toEqual([target.id]);

		// another database of mine: its rows are not rows of this relation's target
		const elsewhere = await newDb();
		const stray = await addRow(elsewhere);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: [stray.id] } } }), 400)).toMatch(/related/i);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: ['00000000-0000-4000-8000-000000000000'] } } }), 400)).toMatch(/related/i);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: ['nope'] } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: target.id } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: Array.from({ length: 101 }, () => target.id) } } })).status()).toBe(400); // at most 100 rows
		const upper = await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: [target.id.toUpperCase()] } } }));
		expect(upper.props.rel).toEqual([target.id]);

		// somebody else's row, even in a database of theirs, never links
		const theirs = await newDb(other);
		const theirRow = await addRow(theirs, {}, other);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: [theirRow.id] } } })).status()).toBe(400);
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props.rel).toEqual([target.id]);

		// media
		const key = await upload(me);
		const pic = await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { pics: [`file:${key}`] } } }));
		expect(pic.props.pics).toEqual([`file:${key}`]);
		const theirKey = await upload(other);
		expect(await message(await me.patch(`/api/rows/${row.id}`, { data: { props: { pics: [`file:${theirKey}`] } } }), 400)).toMatch(/pictures/i);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { pics: [`file:${'a'.repeat(30)}/00000000-0000-4000-8000-000000000000`] } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { pics: ['https://example.com/x.png'] } } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { pics: [key] } } })).status()).toBe(400); // missing the file: prefix
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props.pics).toEqual([`file:${key}`]);
	});
});

// ==================================================================================== icon, cover, id, position
test.describe('rows: icon and cover, idempotent create, placement, edits', () => {
	test('icon: emoji or your own uploaded image; cover: a preset or your own uploaded image; null clears', async () => {
		const db = await newDb();
		const key = await upload(me);
		const row = await addRow(db, { icon: '🔥', cover: 'forest' });
		expect(row).toMatchObject({ icon: '🔥', cover: 'forest' });
		const withFiles = await ok(await me.patch(`/api/rows/${row.id}`, { data: { icon: `file:${key}`, cover: `file:${key}` } }));
		expect(withFiles).toMatchObject({ icon: `file:${key}`, cover: `file:${key}` });
		expect(await ok(await me.get(`/api/rows/${row.id}`))).toMatchObject({ icon: `file:${key}`, cover: `file:${key}` });

		const theirKey = await upload(other);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { icon: `file:${theirKey}` } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { cover: `file:${theirKey}` } })).status()).toBe(400);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { cover: `file:${theirKey}` } })).status()).toBe(400);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { icon: `file:${theirKey}` } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { cover: 'not-a-preset' } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { cover: 'file:../../etc/passwd' } })).status()).toBe(400);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { icon: 'x'.repeat(30) } })).status()).toBe(400);
		expect(await ok(await me.get(`/api/rows/${row.id}`))).toMatchObject({ icon: `file:${key}`, cover: `file:${key}` });

		const cleared = await ok(await me.patch(`/api/rows/${row.id}`, { data: { icon: null, cover: '' } }));
		expect(cleared).toMatchObject({ icon: null, cover: null });
	});

	test('POST with an id is idempotent; the same id in another database (or another account) is a 409', async () => {
		const db = await newDb();
		const id = crypto.randomUUID();
		const first = await ok(await me.post(`/api/pages/${db.id}/rows`, { data: { id, props: { title: 'once' } } }), 201);
		expect(first.id).toBe(id);
		const second = await ok(await me.post(`/api/pages/${db.id}/rows`, { data: { id, props: { title: 'different, ignored' } } }), 200);
		expect(second).toEqual(first);
		expect((await rowsOf(me, db)).filter((r) => r.id === id)).toHaveLength(1);

		const elsewhere = await newDb();
		expect(await message(await me.post(`/api/pages/${elsewhere.id}/rows`, { data: { id } }), 409)).toMatch(/already exists/);
		const theirs = await newDb(other);
		expect((await other.post(`/api/pages/${theirs.id}/rows`, { data: { id } })).status()).toBe(409);
		expect((await ok(await me.get(`/api/rows/${id}`))).props).toEqual({ title: 'once' }); // nothing of theirs leaked in

		// undo of a delete: the same row comes back with the same id, values, body, icon and cover
		const rich = await addRow(db, { props: { title: 'bring me back', status: 'done' }, content: doc(para('body')), icon: '🧩', cover: 'rose' });
		const deleted = await ok(await me.delete(`/api/rows/${rich.id}?return=1`));
		expect(deleted).toEqual(rich);
		expect((await me.get(`/api/rows/${rich.id}`)).status()).toBe(404);
		const back = await ok(await me.post(`/api/pages/${db.id}/rows`, { data: { id: deleted.id, props: deleted.props, content: deleted.content, icon: deleted.icon, cover: deleted.cover } }), 201);
		expect(back).toMatchObject({ id: rich.id, props: rich.props, content: rich.content, icon: '🧩', cover: 'rose' });
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { id: 'not-a-uuid' } })).status()).toBe(400);
	});

	test('before_id / after_id place the new row; the gaps are renumbered when they run out', async () => {
		const db = await newDb();
		const a = await addRow(db, { props: { title: 'A' } });
		const b = await addRow(db, { props: { title: 'B' } });
		const c = await addRow(db, { props: { title: 'C' } });
		const d = await addRow(db, { props: { title: 'D' }, before_id: b.id });
		const e = await addRow(db, { props: { title: 'E' }, after_id: c.id });
		const f = await addRow(db, { props: { title: 'F' }, before_id: a.id });
		expect((await rowsOf(me, db)).map((r) => r.props.title)).toEqual(['F', 'A', 'D', 'B', 'C', 'E']);
		expect([a, b, c, d, e, f].every((r) => r.position !== undefined)).toBe(true);

		// 30 rows squeezed in front of the same row: the gap halves each time, so the server must renumber
		const squeezed: string[] = [];
		for (let i = 0; i < 30; i++) squeezed.push((await addRow(db, { props: { title: `S${i}` }, before_id: c.id })).props.title);
		const order = (await rowsOf(me, db)).map((r) => r.props.title);
		expect(order).toEqual(['F', 'A', 'D', 'B', ...squeezed, 'C', 'E']);

		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { before_id: crypto.randomUUID() } })).status()).toBe(400);
		const other_ = await newDb();
		const foreign = await addRow(other_);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { after_id: foreign.id } })).status()).toBe(400); // a row of another database
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { before_id: a.id, after_id: b.id } })).status()).toBe(400);
		expect((await rowsOf(me, db)).length).toBe(6 + 30);
	});

	test('PATCH: values merge cell by cell, the body and look are set and cleared; a position-only move does NOT bump updated_at', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'x', notes: 'keep' } });
		await wait();
		const edited = await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'y' } } }));
		expect(edited.props).toEqual({ title: 'y', notes: 'keep' });
		expect(edited.updated_at).toBeGreaterThan(row.updated_at);
		expect(edited.created_at).toBe(row.created_at);

		await wait();
		const moved = await ok(await me.patch(`/api/rows/${row.id}`, { data: { position: 99.5 } }));
		expect(moved.position).toBe(99.5);
		expect(moved.updated_at).toBe(edited.updated_at); // organising is not editing
		expect((await ok(await me.get(`/api/rows/${row.id}`))).updated_at).toBe(edited.updated_at);
		expect((await rowsOf(me, db))[0]!.updated_at).toBe(edited.updated_at);

		await wait();
		const withBody = await ok(await me.patch(`/api/rows/${row.id}`, { data: { content: doc(para('notes')) } }));
		expect(withBody.updated_at).toBeGreaterThan(edited.updated_at);
		await wait();
		const withIcon = await ok(await me.patch(`/api/rows/${row.id}`, { data: { icon: '⭐' } }));
		expect(withIcon.updated_at).toBeGreaterThan(withBody.updated_at);
		await wait();
		const bodyGone = await ok(await me.patch(`/api/rows/${row.id}`, { data: { content: null } }));
		expect(bodyGone).toMatchObject({ content: null, has_content: false });
		expect(bodyGone.updated_at).toBeGreaterThan(withIcon.updated_at);

		expect(await ok(await me.patch(`/api/rows/${row.id}`, { data: {} }))).toMatchObject({ id: row.id, props: { title: 'y', notes: 'keep' } });
	});

	test('twenty parallel edits of different cells of one row all land (json_patch happens inside SQLite)', async () => {
		const db = await newDb(me, 'race', (s) => {
			for (let i = 0; i < 20; i++) s.properties.push({ id: `c${i}`, name: `Col ${i}`, type: 'text' } as never);
		});
		const row = await addRow(db);
		const results = await Promise.all(Array.from({ length: 20 }, (_, i) => me.patch(`/api/rows/${row.id}`, { data: { props: { [`c${i}`]: `v${i}` } } })));
		expect(results.map((r) => r.status())).toEqual(Array(20).fill(200));
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props).toEqual(Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`c${i}`, `v${i}`])));
	});

	test('DELETE: 204, then 404; ?return=1 answers with the whole deleted row', async () => {
		const db = await newDb();
		const gone = await addRow(db, { props: { title: 'bye' }, content: doc(para('last words')), icon: '👋' });
		const keep = await addRow(db);
		const res = await me.delete(`/api/rows/${gone.id}?return=1`);
		expect(res.status()).toBe(200);
		expect(await res.json()).toEqual(gone);
		expect((await me.delete(`/api/rows/${gone.id}`)).status()).toBe(404);
		expect((await me.delete(`/api/rows/${gone.id}?return=1`)).status()).toBe(404);
		expect((await me.delete(`/api/rows/${keep.id}`)).status()).toBe(204);
		expect((await rowsOf(me, db)).length).toBe(0);
	});

	test('duplicate: a copy right after the original with values, body, icon, cover, relation and media; the original is untouched', async () => {
		const db = await newDb();
		const key = await upload(me);
		const first = await addRow(db, { props: { title: 'first' } });
		const orig = await addRow(db, {
			props: { title: 'orig', status: 'done', tags: ['a'], rel: [first.id], pics: [`file:${key}`], todos: [{ id: 'i1', text: 'milk', done: true }], due: '2026-05-05' },
			content: doc(para('the body')),
			icon: '📦',
			cover: 'slate'
		});
		const last = await addRow(db, { props: { title: 'last' } });
		const copy = await ok(await me.post(`/api/rows/${orig.id}/duplicate`), 201);
		expect(copy.id).not.toBe(orig.id);
		expect(copy).toMatchObject({ page_id: db.id, props: orig.props, content: orig.content, icon: '📦', cover: 'slate', has_content: true });
		expect((await rowsOf(me, db)).map((r) => r.id)).toEqual([first.id, orig.id, copy.id, last.id]);
		expect(await ok(await me.get(`/api/rows/${orig.id}`))).toEqual(orig);
		// the copy is independent
		await ok(await me.patch(`/api/rows/${copy.id}`, { data: { props: { title: 'changed' } } }));
		expect((await ok(await me.get(`/api/rows/${orig.id}`))).props.title).toBe('orig');
		// and it is searchable like the original
		const tag = word('dupe');
		await ok(await me.patch(`/api/rows/${orig.id}`, { data: { props: { title: tag } } }));
		const copy2 = await ok(await me.post(`/api/rows/${orig.id}/duplicate`), 201);
		expect((await searchRows(me, tag)).map((h) => h.id).sort()).toEqual([orig.id, copy2.id].sort());
	});
});

// ============================================================================================================ limits
test.describe('limits', () => {
	test('413 for a body over 1.5 MB, values over 200 KB, and rows that would grow past 250 KB of values', async () => {
		test.setTimeout(60_000);
		const db = await newDb(me, 'big', (s) => {
			for (let i = 0; i < 36; i++) s.properties.push({ id: `t${i}`, name: `Text ${i}`, type: 'text' } as never);
		});
		const huge = doc(para('x'.repeat(1_600_000)));
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { content: huge } })).status()).toBe(413);
		const row = await addRow(db, { content: doc(para('fine')) });
		expect((await me.patch(`/api/rows/${row.id}`, { data: { content: huge } })).status()).toBe(413);
		expect((await ok(await me.get(`/api/rows/${row.id}`))).content).toEqual(doc(para('fine')));
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { content: doc(para('y'.repeat(2_000_000))) } })).status()).toBe(413); // over the request limit
		const nearly = doc(para('z'.repeat(1_400_000)));
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { content: nearly } }))).has_content).toBe(true); // 1.4 MB is fine

		const chunk = 'v'.repeat(10_000);
		const cells = (from: number, n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${from + i}`, chunk]));
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: cells(0, 21) } })).status()).toBe(413); // 210 KB of values
		const wide = await addRow(db, { props: cells(0, 19) }); // 190 KB: allowed
		expect(Object.keys(wide.props)).toHaveLength(19);
		expect(await message(await me.patch(`/api/rows/${wide.id}`, { data: { props: cells(19, 17) } }), 413)).toMatch(/too large/); // 360 KB once merged
		expect(Object.keys((await ok(await me.get(`/api/rows/${wide.id}`))).props)).toHaveLength(19); // the second edit changed nothing
		expect(Object.keys((await ok(await me.patch(`/api/rows/${wide.id}`, { data: { props: cells(19, 5) } }))).props)).toHaveLength(24); // 240 KB is still under the 250 KB cap
	});

	test('a database holds 5,000 rows, enforced atomically: parallel creates cannot overshoot', async () => {
		test.setTimeout(120_000);
		const csv = ['name', ...Array.from({ length: 4998 }, (_, i) => `row ${i}`)].join('\n');
		const imported = await ok(await me.post('/api/import/csv', { multipart: { file: { name: 'rows.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } } }), 201);
		try {
			expect(imported.rows).toBe(4998);
			const results = await Promise.all(Array.from({ length: 6 }, () => me.post(`/api/pages/${imported.id}/rows`, { data: {} })));
			const statuses = results.map((r) => r.status()).sort();
			expect(statuses).toEqual([201, 201, 409, 409, 409, 409]);
			for (const r of results.filter((x) => x.status() === 409)) expect((await r.json()).message).toBe('row limit reached');
			const list = await rowsOf(me, imported);
			expect(list).toHaveLength(5000);
			// every way of adding a row refuses at the limit
			expect((await me.post(`/api/pages/${imported.id}/rows`, { data: { id: crypto.randomUUID() } })).status()).toBe(409);
			expect((await me.post(`/api/rows/${list[0]!.id}/duplicate`)).status()).toBe(409);
			// deleting one makes room again
			expect((await me.delete(`/api/rows/${list[0]!.id}`)).status()).toBe(204);
			expect((await me.post(`/api/pages/${imported.id}/rows`, { data: {} })).status()).toBe(201);
		} finally {
			await me.delete(`/api/pages/${imported.id}`);
			await me.delete(`/api/pages/${imported.id}?permanent=1`);
		}
	});
});

// ============================================================================================================== bulk
test.describe('bulk edits', () => {
	const bulk = (db: { id: string }, data: object, ctx: APIRequestContext = me) => ctx.post(`/api/pages/${db.id}/rows/bulk`, { data });

	test('deletes and updates in one call; the result lists the updated rows (light) and how many were deleted', async () => {
		const db = await newDb();
		const [a, b, c, d] = [await addRow(db, { props: { title: 'a' } }), await addRow(db, { props: { title: 'b' }, content: doc(para('keep my body')) }), await addRow(db, { props: { title: 'c' } }), await addRow(db, { props: { title: 'd' } })];
		await wait();
		const res = await ok(await bulk(db, { delete: [c!.id, d!.id], update: [{ id: a!.id, props: { status: 'done', ok: true } }, { id: b!.id, props: { status: 'doing', title: null } }] }));
		expect(res.deleted).toBe(2);
		expect(res.updated.map((r: Json) => r.id)).toEqual([a!.id, b!.id]);
		expect(res.updated[0]).toMatchObject({ props: { title: 'a', status: 'done', ok: true } });
		expect(res.updated[0].updated_at).toBeGreaterThan(a!.updated_at);
		expect(res.updated[1]).toMatchObject({ props: { status: 'doing' }, has_content: true });
		for (const u of res.updated) expect(u).not.toHaveProperty('content');
		const list = await rowsOf(me, db);
		expect(list.map((r) => r.id)).toEqual([a!.id, b!.id]);
		expect((await ok(await me.get(`/api/rows/${b!.id}`))).content).toEqual(doc(para('keep my body')));
		expect(await ok(await bulk(db, {}))).toEqual({ deleted: 0, updated: [] });
		// ids that are not rows of this database are ignored by a delete
		expect(await ok(await bulk(db, { delete: [c!.id, crypto.randomUUID()] }))).toEqual({ deleted: 0, updated: [] });
	});

	test('atomic: one invalid update, or a missing row, and NOTHING is applied (no edit, no delete)', async () => {
		const db = await newDb();
		const [a, b, c] = [await addRow(db, { props: { title: 'a' } }), await addRow(db, { props: { title: 'b' } }), await addRow(db, { props: { title: 'c' } })];
		const snapshot = async () => JSON.stringify(await rowsOf(me, db));
		const before = await snapshot();

		expect(await message(await bulk(db, { delete: [c!.id], update: [{ id: a!.id, props: { title: 'changed' } }, { id: b!.id, props: { status: 'no-such-option' } }] }), 400)).toMatch(/status/i);
		expect(await snapshot()).toBe(before);
		expect(await message(await bulk(db, { delete: [c!.id], update: [{ id: a!.id, props: { title: 'changed' } }, { id: crypto.randomUUID(), props: { title: 'ghost' } }] }), 404)).toMatch(/row not found/);
		expect(await snapshot()).toBe(before);
		expect((await bulk(db, { update: [{ id: a!.id, props: { made: 1 } }] })).status()).toBe(400); // computed
		expect((await bulk(db, { update: [{ id: a!.id, props: { bogus: 1 } }] })).status()).toBe(400);
		expect((await bulk(db, { update: [{ id: a!.id, props: { title: 'x' } }, { id: a!.id, props: { title: 'y' } }] })).status()).toBe(400); // twice
		expect((await bulk(db, { delete: [a!.id], update: [{ id: a!.id, props: { title: 'x' } }] })).status()).toBe(400); // both
		expect(await snapshot()).toBe(before);

		// a row of ANOTHER database of mine is not part of this one
		const elsewhere = await newDb();
		const foreign = await addRow(elsewhere, { props: { title: 'foreign' } });
		expect((await bulk(db, { update: [{ id: foreign.id, props: { title: 'hacked' } }] })).status()).toBe(404);
		expect(await ok(await bulk(db, { delete: [foreign.id] }))).toMatchObject({ deleted: 0 });
		expect((await ok(await me.get(`/api/rows/${foreign.id}`))).props.title).toBe('foreign');
		expect(await snapshot()).toBe(before);
	});

	test('at most 200 rows per call; bodies over the request limit are 413', async () => {
		const db = await newDb();
		const ids = Array.from({ length: 201 }, () => crypto.randomUUID());
		expect((await bulk(db, { delete: ids })).status()).toBe(400);
		expect((await bulk(db, { delete: ids.slice(0, 100), update: ids.slice(100).map((id) => ({ id, props: {} })) })).status()).toBe(400);
		const rows = await Promise.all(Array.from({ length: 12 }, (_, i) => addRow(db, { props: { title: `r${i}` } })));
		const res = await ok(await bulk(db, { update: rows.map((r) => ({ id: r.id, props: { ok: true } })) }));
		expect(res.updated).toHaveLength(12);
		expect(res.updated.every((r: Json) => r.props.ok === true)).toBe(true);
		expect((await bulk(db, { update: [{ id: rows[0]!.id, props: { notes: 'x'.repeat(10_000) } }], delete: [], padding: 'x'.repeat(2_100_000) })).status()).toBe(413);
	});

	test('a big update keeps the rows findable: bulk edits refresh the search text', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'plain' } });
		const tag = word('bulkfind');
		await ok(await bulk(db, { update: [{ id: row.id, props: { notes: `contains ${tag}`, status: 'doing' } }] }));
		expect((await searchRows(me, tag)).map((h) => h.id)).toContain(row.id);
		expect((await searchRows(me, 'doing')).map((h) => h.id)).toContain(row.id); // the option NAME is indexed
	});
});

// ===================================================================================================== schema writes
test.describe('schema writes (PATCH /api/pages/:id { schema })', () => {
	const patchSchema = (db: { id: string }, schema: object) => me.patch(`/api/pages/${db.id}`, { data: { schema } });
	const fresh = async () => {
		const db = await newDb();
		return { db, schema: structuredClone(db.schema) as ReturnType<typeof fullSchema> & Json };
	};

	test('a schema with every type, view setting and filter is accepted and read back unchanged', async () => {
		const { db, schema } = await fresh();
		schema.views = [
			{
				id: 'table',
				type: 'table',
				name: 'Table',
				filter: { id: 'f0', op: 'and', items: [{ id: 'f1', prop: 'status', op: 'is_any', value: ['todo', 'doing'] }, { id: 'g1', op: 'or', items: [{ id: 'f2', prop: 'due', op: 'on_or_after', value: '@today-7' }, { id: 'f3', prop: 'notes', op: 'not_empty' }] }] },
				sorts: [{ prop: 'due', dir: 'desc' }],
				hidden: ['notes'],
				order: ['title', 'due'],
				widths: { title: 320 },
				wrap: ['notes'],
				freeze: true,
				calc: { cost: 'sum', ok: 'checked', title: 'count' }
			},
			{ id: 'board', type: 'board', name: 'Board', groupBy: 'status', groupOrder: ['doing', 'todo', 'done', 'none'], hideEmptyGroups: true, cardProps: ['due'], cover: 'pics', cardSize: 'lg' },
			{ id: 'cal', type: 'calendar', name: 'Calendar', dateProp: 'due', firstDay: 1, showWeekends: false },
			{ id: 'gal', type: 'gallery', name: 'Gallery', cover: 'page' },
			{ id: 'lst', type: 'list', name: 'List', groupBy: 'due', dateGroup: 'month' }
		] as never;
		const saved = await ok(await patchSchema(db, schema));
		expect(saved.schema).toEqual(schema);
		expect((await ok(await me.get(`/api/pages/${db.id}`))).schema).toEqual(schema);
	});

	test('cross-validation failures are 400 with a message that says what is wrong, and nothing is saved', async () => {
		const { db, schema } = await fresh();
		const bad = async (mutate: (s: Json) => void, expected: RegExp) => {
			const s = structuredClone(schema) as Json;
			mutate(s);
			expect(await message(await patchSchema(db, s), 400)).toMatch(expected);
		};
		await bad((s) => s.properties.push({ id: 'dup', name: 'NOTES', type: 'text' }), /already exists/);
		await bad((s) => s.properties.push({ id: 'notes', name: 'Other', type: 'text' }), /duplicate property id/);
		await bad((s) => s.properties.push({ id: 't2', name: 'Another title', type: 'title' }), /exactly one title/);
		await bad((s) => (s.views[0].hidden = ['title']), /title property cannot be hidden/);
		await bad((s) => (s.views[1].groupBy = 'notes'), /text property/);
		await bad((s) => (s.views[1].groupBy = 'gone'), /unknown property/);
		await bad((s) => (s.views[0].filter = { id: 'r', op: 'and', items: [{ id: 'c', prop: 'notes', op: 'gt', value: 1 }] }), /not a filter for text/);
		await bad((s) => (s.views[0].filter = { id: 'r', op: 'and', items: [{ id: 'c', prop: 'status', op: 'is_any', value: ['ghost'] }] }), /not an option/);
		await bad((s) => (s.views[0].calc = { notes: 'sum' }), /not a calculation/);
		await bad((s) => (s.views[0].sorts = [{ prop: 'nope', dir: 'asc' }]), /unknown property/);
		await bad((s) => (s.views[0].widths = { status: 5 }), /widths/);
		await bad((s) => s.views.push({ id: 'table', type: 'list', name: 'Dup' }), /duplicate view id/);
		await bad((s) => (s.properties[3].options.push({ id: 'todo', name: 'Again', color: 'red' })), /duplicate option id/);
		await bad((s) => (s.properties[1].options = [{ id: 'x', name: 'X', color: 'red' }]), /only select and multi_select/);
		await bad((s) => (s.properties[1].config = { decimals: 2 }), /does not apply/);
		await bad((s) => delete s.properties[11].config, /databaseId/);
		await bad((s) => (s.views = []), /views/);
		await bad((s) => (s.properties[1].name = '  '), /name/);
		const nested = { id: 'g3', op: 'and', items: [{ id: 'l', prop: 'title', op: 'empty' }] };
		await bad((s) => (s.views[0].filter = { id: 'g0', op: 'and', items: [{ id: 'g1', op: 'and', items: [{ id: 'g2', op: 'and', items: [nested] }] }] }), /nested at most 3 levels/);
		expect((await ok(await me.get(`/api/pages/${db.id}`))).schema).toEqual(db.schema);
	});

	test('the title property cannot be retyped, removed or replaced while the database has rows', async () => {
		const { db, schema } = await fresh();
		await addRow(db, { props: { title: 'has a title' } });
		const retyped = structuredClone(schema) as Json;
		retyped.properties[0].type = 'text';
		retyped.properties.push({ id: 'newtitle', name: 'New title', type: 'title' });
		expect(await message(await patchSchema(db, retyped), 400)).toMatch(/title property/);
		const swapped = structuredClone(schema) as Json;
		swapped.properties[0] = { id: 'other', name: 'Other', type: 'title' };
		expect(await message(await patchSchema(db, swapped), 400)).toMatch(/title property/);
		const renamed = structuredClone(schema) as Json;
		renamed.properties[0].name = 'Headline';
		expect((await patchSchema(db, renamed)).status()).toBe(200); // renaming is fine
		// an empty database may be given a different title property (templates and imports do this)
		const empty = await newDb();
		const s2 = structuredClone(empty.schema) as Json;
		s2.properties[0] = { id: 'name', name: 'Name', type: 'title' };
		expect((await patchSchema(empty, s2)).status()).toBe(200);
	});

	test('removing a property removes its values from every row in the same request', async () => {
		const { db, schema } = await fresh();
		const r1 = await addRow(db, { props: { title: 'one', notes: 'n1', status: 'done', cost: 5 } });
		const r2 = await addRow(db, { props: { title: 'two', notes: 'n2' } });
		const r3 = await addRow(db, { props: { title: 'three' } });
		const next = structuredClone(schema) as Json;
		next.properties = next.properties.filter((p: Json) => !['notes', 'cost'].includes(p.id));
		await ok(await patchSchema(db, next));
		const list = await rowsOf(me, db);
		expect(list.find((r) => r.id === r1.id)!.props).toEqual({ title: 'one', status: 'done' });
		expect(list.find((r) => r.id === r2.id)!.props).toEqual({ title: 'two' });
		expect(list.find((r) => r.id === r3.id)!.props).toEqual({ title: 'three' });
		expect((await me.patch(`/api/rows/${r1.id}`, { data: { props: { notes: 'again' } } })).status()).toBe(400); // the property is gone
		// adding it back does not resurrect the old values
		await ok(await patchSchema(db, schema));
		expect((await ok(await me.get(`/api/rows/${r1.id}`))).props).toEqual({ title: 'one', status: 'done' });
		// a rejected schema removes nothing
		await ok(await me.patch(`/api/rows/${r1.id}`, { data: { props: { notes: 'back again' } } }));
		const invalid = structuredClone(next) as Json;
		invalid.views[0].hidden = ['title'];
		expect((await patchSchema(db, invalid)).status()).toBe(400);
		expect((await ok(await me.get(`/api/rows/${r1.id}`))).props).toEqual({ title: 'one', status: 'done', notes: 'back again' });
	});

	test('changing the type of a property is allowed; old values of the wrong shape are tolerated on read, and stale option ids too', async () => {
		const { db, schema } = await fresh();
		const row = await addRow(db, { props: { title: 'r', cost: 7, status: 'doing', tags: ['a', 'b'] } });
		const next = structuredClone(schema) as Json;
		next.properties[2] = { id: 'cost', name: 'Cost', type: 'text' }; // number -> text
		next.properties[3].options = next.properties[3].options.filter((o: Json) => o.id !== 'doing'); // option removed
		next.views[1].groupOrder = ['done', 'todo']; // the board no longer mentions it
		await ok(await patchSchema(db, next));
		const list = await rowsOf(me, db);
		expect(list[0]!.props).toEqual({ title: 'r', cost: 7, status: 'doing', tags: ['a', 'b'] }); // untouched
		expect(await ok(await me.get(`/api/rows/${row.id}`))).toMatchObject({ props: { cost: 7, status: 'doing' } });
		// the client converts the values afterwards, through the bulk endpoint
		const fixed = await ok(await me.post(`/api/pages/${db.id}/rows/bulk`, { data: { update: [{ id: row.id, props: { cost: '7', status: null } }] } }));
		expect(fixed.updated[0].props).toEqual({ title: 'r', cost: '7', tags: ['a', 'b'] });
		// the title cannot become something else
		const bad = structuredClone(next) as Json;
		bad.properties[0] = { id: 'title', name: 'Name', type: 'text' };
		bad.properties.push({ id: 'zzz', name: 'Zzz', type: 'title' });
		expect((await patchSchema(db, bad)).status()).toBe(400);
	});

	test('a relation must point at one of YOUR live databases (this one counts); another tenant’s or a trashed one is refused', async () => {
		const { db, schema } = await fresh();
		const target = await newDb();
		const next = structuredClone(schema) as Json;
		next.properties.find((p: Json) => p.id === 'rel').config.databaseId = target.id;
		expect((await patchSchema(db, next)).status()).toBe(200);

		const theirs = await newDb(other);
		const stolen = structuredClone(schema) as Json;
		stolen.properties.find((p: Json) => p.id === 'rel').config.databaseId = theirs.id;
		expect(await message(await patchSchema(db, stolen), 400)).toMatch(/your databases/);

		const doc_ = await ok(await me.post('/api/pages', { data: { kind: 'doc' } }), 201);
		const notDb = structuredClone(schema) as Json;
		notDb.properties.find((p: Json) => p.id === 'rel').config.databaseId = doc_.id;
		expect((await patchSchema(db, notDb)).status()).toBe(400);

		const gone = structuredClone(schema) as Json;
		gone.properties.find((p: Json) => p.id === 'rel').config.databaseId = crypto.randomUUID();
		expect((await patchSchema(db, gone)).status()).toBe(400);

		const doomed = await newDb();
		await trash(doomed);
		const trashed = structuredClone(schema) as Json;
		trashed.properties.find((p: Json) => p.id === 'rel').config.databaseId = doomed.id;
		expect(await message(await patchSchema(db, trashed), 400)).toMatch(/your databases/);
		// ...but saving other changes while an EXISTING relation target is in the trash still works
		await trash(target);
		const after = structuredClone(next) as Json;
		after.properties[1].name = 'Notes renamed';
		expect((await patchSchema(db, after)).status()).toBe(200);

		// re-targeting a relation drops its values (they pointed at rows of the old target)
		const oldTarget = await newDb();
		const row = await addRow(db, {});
		const r0 = await addRow(oldTarget);
		const linked = structuredClone(after) as Json;
		linked.properties.find((p: Json) => p.id === 'rel').config.databaseId = oldTarget.id;
		await ok(await patchSchema(db, linked));
		await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { rel: [r0.id] } } }));
		const retargeted = structuredClone(linked) as Json;
		retargeted.properties.find((p: Json) => p.id === 'rel').config.databaseId = db.id;
		await ok(await patchSchema(db, retargeted));
		expect((await ok(await me.get(`/api/rows/${row.id}`))).props).not.toHaveProperty('rel');
	});
});

// ================================================================================== locked and trashed databases
test.describe('locked and trashed databases', () => {
	test('a locked database refuses every write with 423 but can still be read; unlocking restores writes', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'frozen' } });
		const other_ = await addRow(db, { props: { title: 'other' } });
		await ok(await me.put(`/api/pages/${db.id}/settings`, { data: { locked: true } }));
		try {
			const writes = [
				me.post(`/api/pages/${db.id}/rows`, { data: {} }),
				me.post(`/api/pages/${db.id}/rows`, { data: { id: crypto.randomUUID() } }),
				me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'x' } } }),
				me.patch(`/api/rows/${row.id}`, { data: { position: 5 } }),
				me.patch(`/api/rows/${row.id}`, { data: { icon: '🔒' } }),
				me.patch(`/api/rows/${row.id}`, { data: { content: doc(para('x')) } }),
				me.delete(`/api/rows/${row.id}`),
				me.delete(`/api/rows/${row.id}?return=1`),
				me.post(`/api/rows/${row.id}/duplicate`),
				me.post(`/api/pages/${db.id}/rows/bulk`, { data: { update: [{ id: row.id, props: { title: 'x' } }] } }),
				me.post(`/api/pages/${db.id}/rows/bulk`, { data: { delete: [other_.id] } }),
				me.patch(`/api/pages/${db.id}`, { data: { schema: db.schema } })
			];
			expect((await Promise.all(writes)).map((r) => r.status())).toEqual(Array(writes.length).fill(423));
			// reads are fine
			expect((await rowsOf(me, db)).map((r) => r.props.title)).toEqual(['frozen', 'other']);
			expect((await ok(await me.get(`/api/rows/${row.id}`))).props.title).toBe('frozen');
		} finally {
			await ok(await me.put(`/api/pages/${db.id}/settings`, { data: { locked: false } }));
		}
		expect((await ok(await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'thawed' } } }))).props.title).toBe('thawed');
	});

	test('a trashed database refuses writes with 409 (and a list); restoring it brings the rows back', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'in the bin' } });
		expect((await trash(db)).status()).toBe(204);
		const calls = [
			me.get(`/api/pages/${db.id}/rows`),
			me.get(`/api/rows/${row.id}`),
			me.post(`/api/pages/${db.id}/rows`, { data: {} }),
			me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'x' } } }),
			me.delete(`/api/rows/${row.id}`),
			me.post(`/api/rows/${row.id}/duplicate`),
			me.post(`/api/pages/${db.id}/rows/bulk`, { data: { delete: [row.id] } })
		];
		expect((await Promise.all(calls)).map((r) => r.status())).toEqual(Array(calls.length).fill(409));
		expect((await me.post(`/api/pages/${db.id}/restore`)).status()).toBe(200);
		expect((await rowsOf(me, db)).map((r) => r.props.title)).toEqual(['in the bin']);
	});

	test('deleting a database forever removes its rows', async () => {
		const db = await newDb();
		const row = await addRow(db);
		await trash(db);
		expect((await me.delete(`/api/pages/${db.id}?permanent=1`)).status()).toBe(204);
		expect((await me.get(`/api/rows/${row.id}`)).status()).toBe(404);
	});
});

// ====================================================================================================== search
test.describe('row search', () => {
	test('finds rows by title, text, option NAMES, checklist items and body text, and hits carry the row and database ids', async () => {
		const db = await newDb();
		const t = word('rowsearch');
		const row = await addRow(db, {
			props: { title: `Task ${t}title`, notes: `memo ${t}note`, status: 'doing', tags: ['b'], todos: [{ text: `buy ${t}milk`, done: false }], cost: 4242, due: '2031-07-09' },
			content: doc(para(`the body mentions ${t}body only here`))
		});
		for (const q of [`${t}title`, `${t}note`, `${t}milk`, `${t}body`, 'doing', 'beta', '4242', '2031-07-09']) {
			const hits = await searchRows(me, q);
			expect(hits.map((h) => h.id), q).toContain(row.id);
		}
		const hit = (await searchRows(me, `${t}body`)).find((h) => h.id === row.id)!;
		expect(hit).toMatchObject({ type: 'row', id: row.id, row_id: row.id, page_id: db.id, kind: 'database', context: db.title, title: `Task ${t}title` });
		expect(hit.snippet).toContain(`${t}body`); // an excerpt of the BODY, in its original case
		const byNote = (await searchRows(me, `${t}note`)).find((h) => h.id === row.id)!;
		expect(byNote.snippet).toContain(`memo ${t}note`);
		// every word must match, across values and body
		expect((await searchRows(me, `${t}title ${t}body doing`)).map((h) => h.id)).toContain(row.id);
		expect((await searchRows(me, `${t}title nomatchatall`)).map((h) => h.id)).not.toContain(row.id);
		// the option id is not text
		expect((await searchRows(me, `${t}title`)).length).toBeGreaterThan(0);
	});

	test('the index follows edits: values, body, option renames, removed properties, trash and delete', async () => {
		const db = await newDb();
		const t = word('follow');
		const row = await addRow(db, { props: { title: 'plain', notes: `${t}first`, status: 'done' } });
		expect((await searchRows(me, `${t}first`)).map((h) => h.id)).toContain(row.id);

		await me.patch(`/api/rows/${row.id}`, { data: { props: { notes: `${t}second` } } });
		expect((await searchRows(me, `${t}first`)).map((h) => h.id)).not.toContain(row.id);
		expect((await searchRows(me, `${t}second`)).map((h) => h.id)).toContain(row.id);

		// a body edit refreshes it; a later value edit keeps the body text
		await me.patch(`/api/rows/${row.id}`, { data: { content: doc(para(`${t}bodyone`)) } });
		expect((await searchRows(me, `${t}bodyone`)).map((h) => h.id)).toContain(row.id);
		await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'renamed' } } });
		expect((await searchRows(me, `${t}bodyone`)).map((h) => h.id)).toContain(row.id);
		await me.patch(`/api/rows/${row.id}`, { data: { content: doc(para(`${t}bodytwo`)) } });
		expect((await searchRows(me, `${t}bodyone`)).map((h) => h.id)).not.toContain(row.id);
		expect((await searchRows(me, `${t}bodytwo`)).map((h) => h.id)).toContain(row.id);
		await me.patch(`/api/rows/${row.id}`, { data: { content: null } });
		expect((await searchRows(me, `${t}bodytwo`)).map((h) => h.id)).not.toContain(row.id);

		// renaming an option changes what the row is found by
		const schema = structuredClone(db.schema) as Json;
		schema.properties.find((p: Json) => p.id === 'status').options.find((o: Json) => o.id === 'done').name = `Finished${t}`;
		await ok(await me.patch(`/api/pages/${db.id}`, { data: { schema } }));
		expect((await searchRows(me, `finished${t}`)).map((h) => h.id)).toContain(row.id);
		// removing the property takes its text out of the index
		schema.properties = schema.properties.filter((p: Json) => p.id !== 'notes');
		await ok(await me.patch(`/api/pages/${db.id}`, { data: { schema } }));
		expect((await searchRows(me, `${t}second`)).map((h) => h.id)).not.toContain(row.id);
		expect((await searchRows(me, `finished${t}`)).map((h) => h.id)).toContain(row.id);

		await trash(db);
		expect((await searchRows(me, `finished${t}`)).map((h) => h.id)).not.toContain(row.id);
	});

	test('POST /api/maintenance/reindex-rows rebuilds the text of YOUR rows, in pages, idempotently', async () => {
		test.setTimeout(180_000); // the account holds thousands of rows left by the limits test: walking all of them takes a while
		const db = await newDb();
		const t = word('reindex');
		const rows = [];
		for (let i = 0; i < 3; i++) rows.push(await addRow(db, { props: { title: `R${i}`, status: 'done' }, content: doc(para(`${t}text${i}`)) }));

		const first = await ok(await me.post('/api/maintenance/reindex-rows', { data: { limit: 1 } }));
		expect(first.reindexed).toBe(1);
		expect(typeof first.next).toBe('string');
		// walk the cursor to the end: the pages add up to every row of mine
		let total = first.reindexed as number;
		let cursor = first.next as string | null;
		let guard = 0;
		while (cursor && guard++ < 10_000) {
			const page = await ok(await me.post('/api/maintenance/reindex-rows', { data: { cursor, limit: 1000 } }));
			total += page.reindexed;
			cursor = page.next;
		}
		expect(cursor).toBeNull();
		expect(total).toBeGreaterThanOrEqual(3);
		for (let i = 0; i < 3; i++) expect((await searchRows(me, `${t}text${i}`)).map((h) => h.id)).toContain(rows[i]!.id);

		// running it again changes nothing (no body = a run from the start, here one page of it)
		const again = await ok(await me.post('/api/maintenance/reindex-rows', { data: { limit: 200 } }));
		expect(again.reindexed).toBeGreaterThanOrEqual(3);
		expect(again.reindexed).toBeLessThanOrEqual(200);
		for (let i = 0; i < 3; i++) expect((await searchRows(me, `${t}text${i}`)).map((h) => h.id)).toContain(rows[i]!.id);

		// bad input
		expect((await me.post('/api/maintenance/reindex-rows', { data: { limit: 0 } })).status()).toBe(400);
		expect((await me.post('/api/maintenance/reindex-rows', { data: { cursor: 'x' } })).status()).toBe(400);
		expect((await me.post('/api/maintenance/reindex-rows', { data: { surprise: 1 } })).status()).toBe(400);

		// the other account's run never sees my rows
		const theirs = await ok(await other.post('/api/maintenance/reindex-rows', { data: { limit: 5000 } }));
		expect(typeof theirs.reindexed).toBe('number');
		expect(theirs.next).toBeNull(); // they own far fewer than 5,000 rows, and none of mine are among them
		const theirsFromMyRow = await ok(await other.post('/api/maintenance/reindex-rows', { data: { cursor: rows[0]!.id, limit: 200 } }));
		expect(theirsFromMyRow.reindexed).toBeLessThanOrEqual(theirs.reindexed);
		expect((await rowsOf(me, db)).length).toBe(3);
	});
});

// ================================================================================== copies of a whole database
test.describe('duplicating a database', () => {
	test('rows are copied with icon, cover, body and search text; relations inside the copy point at the copies', async () => {
		const db = await newDb();
		const t = word('dupdb');
		const a = await addRow(db, { props: { title: `${t} A` }, content: doc(para(`${t}body`)), icon: '🅰️', cover: 'sunset' });
		const b = await addRow(db, { props: { title: `${t} B`, rel: [a.id], status: 'done' }, icon: '🅱️' });
		await ok(await me.patch(`/api/rows/${a.id}`, { data: { props: { rel: [b.id, a.id] } } }));

		const copy = await ok(await me.post(`/api/pages/${db.id}/duplicate`, { data: {} }), 201);
		expect(copy.id).not.toBe(db.id);
		const rows = await rowsOf(me, copy);
		expect(rows).toHaveLength(2);
		const [ra, rb] = rows as [Json, Json];
		expect(ra.id).not.toBe(a.id);
		expect(rb.id).not.toBe(b.id);
		expect(ra).toMatchObject({ page_id: copy.id, icon: '🅰️', cover: 'sunset', has_content: true, props: { title: `${t} A` } });
		expect(rb).toMatchObject({ icon: '🅱️', cover: null, props: { title: `${t} B`, status: 'done' } });
		expect((await ok(await me.get(`/api/rows/${ra.id}`))).content).toEqual(doc(para(`${t}body`)));
		// the relation property of the copy targets the copy, and the cells hold the NEW row ids
		const copied = await ok(await me.get(`/api/pages/${copy.id}`));
		expect(copied.schema.properties.find((p: Json) => p.id === 'rel').config.databaseId).toBe(copy.id);
		expect(rb.props.rel).toEqual([ra.id]);
		expect(ra.props.rel).toEqual([rb.id, ra.id]);
		// the original is untouched
		expect((await ok(await me.get(`/api/rows/${b.id}`))).props.rel).toEqual([a.id]);
		expect((await ok(await me.get(`/api/pages/${db.id}`))).schema.properties.find((p: Json) => p.id === 'rel').config.databaseId).toBe(db.id);
		// the copy accepts edits that name its own rows
		expect((await me.patch(`/api/rows/${rb.id}`, { data: { props: { rel: [ra.id] } } })).status()).toBe(200);
		expect((await me.patch(`/api/rows/${rb.id}`, { data: { props: { rel: [a.id] } } })).status()).toBe(400); // an original row is not a row of the copy
		// both databases are found by search, including body text
		const hits = (await searchRows(me, `${t}body`)).map((h) => h.page_id);
		expect(hits).toContain(db.id);
		expect(hits).toContain(copy.id);
	});

	test('a relation to a database that is NOT copied keeps pointing at the original rows', async () => {
		const target = await newDb();
		const tRow = await addRow(target, { props: { title: 'target row' } });
		const db = await newDb(me, 'rel', (s) => {
			s.properties.find((p) => p.id === 'rel')!.config = { databaseId: target.id } as never;
		});
		const row = await addRow(db, { props: { rel: [tRow.id] } });
		const copy = await ok(await me.post(`/api/pages/${db.id}/duplicate`, { data: {} }), 201);
		const [copied] = await rowsOf(me, copy);
		expect(copied!.id).not.toBe(row.id);
		expect(copied!.props.rel).toEqual([tRow.id]);
		expect((await ok(await me.get(`/api/pages/${copy.id}`))).schema.properties.find((p: Json) => p.id === 'rel').config.databaseId).toBe(target.id);
	});
});

// ===================================================================================================== isolation
test.describe('tenant isolation: another account gets 404 on EVERY row endpoint', () => {
	test('list, get, create, patch, delete, delete?return=1, duplicate and bulk', async () => {
		const db = await newDb();
		const row = await addRow(db, { props: { title: 'private' }, content: doc(para('secret body')), icon: '🔑' });
		const other2 = await addRow(db, { props: { title: 'also private' } });
		const calls: [string, Promise<APIResponse>][] = [
			['list', other.get(`/api/pages/${db.id}/rows`)],
			['get', other.get(`/api/rows/${row.id}`)],
			['create', other.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'intruder' } } })],
			['create with an id of mine', other.post(`/api/pages/${db.id}/rows`, { data: { id: row.id } })],
			['patch props', other.patch(`/api/rows/${row.id}`, { data: { props: { title: 'pwned' } } })],
			['patch position', other.patch(`/api/rows/${row.id}`, { data: { position: 0 } })],
			['patch content', other.patch(`/api/rows/${row.id}`, { data: { content: null } })],
			['delete', other.delete(`/api/rows/${row.id}`)],
			['delete + return', other.delete(`/api/rows/${row.id}?return=1`)],
			['duplicate', other.post(`/api/rows/${row.id}/duplicate`)],
			['bulk update', other.post(`/api/pages/${db.id}/rows/bulk`, { data: { update: [{ id: row.id, props: { title: 'pwned' } }] } })],
			['bulk delete', other.post(`/api/pages/${db.id}/rows/bulk`, { data: { delete: [row.id, other2.id] } })],
			['schema', other.patch(`/api/pages/${db.id}`, { data: { schema: db.schema } })]
		];
		const results = await Promise.all(calls.map(([, p]) => p));
		results.forEach((r, i) => expect(r.status(), calls[i]![0]).toBe(404));

		// nothing changed
		expect(await ok(await me.get(`/api/rows/${row.id}`))).toMatchObject({ props: { title: 'private' }, icon: '🔑', content: doc(para('secret body')) });
		expect((await rowsOf(me, db)).map((r) => r.id)).toEqual([row.id, other2.id]);
	});

	test('their own rows cannot reach mine through relations, files, covers, icons, placement or search', async () => {
		const mine = await newDb();
		const myRow = await addRow(mine, { props: { title: 'mine' } });
		const key = await upload(me);
		const t = word('isolated');
		await addRow(mine, { props: { title: `${t} visible to me only` } });

		const theirs = await newDb(other);
		const theirRow = await addRow(theirs, {}, other);
		expect((await other.patch(`/api/rows/${theirRow.id}`, { data: { props: { rel: [myRow.id] } } })).status()).toBe(400);
		expect((await other.patch(`/api/rows/${theirRow.id}`, { data: { props: { pics: [`file:${key}`] } } })).status()).toBe(400);
		expect((await other.patch(`/api/rows/${theirRow.id}`, { data: { icon: `file:${key}` } })).status()).toBe(400);
		expect((await other.patch(`/api/rows/${theirRow.id}`, { data: { cover: `file:${key}` } })).status()).toBe(400);
		expect((await other.post(`/api/pages/${theirs.id}/rows`, { data: { after_id: myRow.id } })).status()).toBe(400);
		expect((await other.post(`/api/pages/${theirs.id}/rows/bulk`, { data: { update: [{ id: myRow.id, props: { title: 'x' } }] } })).status()).toBe(404);
		expect(await ok(await other.post(`/api/pages/${theirs.id}/rows/bulk`, { data: { delete: [myRow.id] } }))).toMatchObject({ deleted: 0 });
		const s = structuredClone(theirs.schema) as Json;
		s.properties.find((p: Json) => p.id === 'rel').config.databaseId = mine.id;
		expect((await other.patch(`/api/pages/${theirs.id}`, { data: { schema: s } })).status()).toBe(400);
		expect(await searchRows(other, t)).toEqual([]);
		expect((await searchRows(me, t)).length).toBe(1);
		expect((await ok(await me.get(`/api/rows/${myRow.id}`))).props).toEqual({ title: 'mine' });
	});
});
