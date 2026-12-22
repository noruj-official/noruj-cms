import { expect, test, type APIRequestContext } from '@playwright/test';
import { OTHER, ME, PNG_1PX, signedIn, uniq } from './helpers';

let me: APIRequestContext;
let other: APIRequestContext;

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});

const create = async (ctx: APIRequestContext, data: object) => {
	const r = await ctx.post('/api/pages', { data });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
};

test.describe('pages', () => {
	test('create, read, edit, favorite a document', async () => {
		const title = uniq('doc');
		const page = await create(me, { kind: 'doc', title });
		expect(page.kind).toBe('doc');
		expect(page.content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });

		const content = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Hello' }] }] };
		const r = await me.patch(`/api/pages/${page.id}`, { data: { title: `${title}!`, icon: '📝', content, favorite: true } });
		expect(r.status(), await r.text()).toBe(200);
		const got = await (await me.get(`/api/pages/${page.id}`)).json();
		expect(got).toMatchObject({ title: `${title}!`, icon: '📝', favorite: true, content });

		const list = await (await me.get('/api/pages')).json();
		const summary = list.find((p: { id: string }) => p.id === page.id);
		expect(summary).toBeTruthy();
		expect(summary).not.toHaveProperty('content'); // sidebar list stays light
	});

	test('validation: bad kind, unknown fields, bad content, oversized document', async () => {
		expect((await me.post('/api/pages', { data: { kind: 'nope' } })).status()).toBe(400);
		const page = await create(me, { kind: 'doc' });
		expect((await me.patch(`/api/pages/${page.id}`, { data: { user_id: 'x' } })).status()).toBe(400); // strict
		expect((await me.patch(`/api/pages/${page.id}`, { data: { content: { type: 'paragraph' } } })).status()).toBe(400);
		expect((await me.patch(`/api/pages/${page.id}`, { data: { schema: {} } })).status()).toBe(400);
		const huge = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(1_600_000) }] }] };
		expect((await me.patch(`/api/pages/${page.id}`, { data: { content: huge } })).status()).toBe(413);
		expect((await me.get('/api/pages/not-a-uuid')).status()).toBe(404);
	});

	test('nesting: children, no cycles, only documents can be parents', async () => {
		const parent = await create(me, { kind: 'doc', title: uniq('parent') });
		const child = await create(me, { kind: 'doc', parent_id: parent.id, title: uniq('child') });
		const grandchild = await create(me, { kind: 'doc', parent_id: child.id, title: uniq('grand') });
		expect(child.parent_id).toBe(parent.id);

		// cycle: moving parent under its own grandchild / itself
		expect((await me.patch(`/api/pages/${parent.id}`, { data: { parent_id: grandchild.id } })).status()).toBe(400);
		expect((await me.patch(`/api/pages/${parent.id}`, { data: { parent_id: parent.id } })).status()).toBe(400);

		// databases cannot be parents
		const dbPage = await create(me, { kind: 'database', title: uniq('db') });
		expect((await me.post('/api/pages', { data: { kind: 'doc', parent_id: dbPage.id } })).status()).toBe(400);

		// valid move to root
		const moved = await me.patch(`/api/pages/${grandchild.id}`, { data: { parent_id: null } });
		expect((await moved.json()).parent_id).toBeNull();
	});

	test('trash: subtree is trashed together, restorable, permanent delete needs trash first', async () => {
		const parent = await create(me, { kind: 'doc', title: uniq('tp') });
		const child = await create(me, { kind: 'doc', parent_id: parent.id, title: uniq('tc') });

		expect((await me.delete(`/api/pages/${parent.id}`)).status()).toBe(204);
		const live = (await (await me.get('/api/pages')).json()).map((p: { id: string }) => p.id);
		expect(live).not.toContain(parent.id);
		expect(live).not.toContain(child.id);

		const trash = (await (await me.get('/api/pages?trash=1')).json()).map((p: { id: string }) => p.id);
		expect(trash).toContain(parent.id);
		expect(trash).not.toContain(child.id); // only the root of the trashed subtree is listed

		// trashed pages are read-only
		expect((await me.patch(`/api/pages/${child.id}`, { data: { title: 'nope' } })).status()).toBe(409);

		// restore brings the whole subtree back
		expect((await me.post(`/api/pages/${parent.id}/restore`)).status()).toBe(200);
		const live2 = (await (await me.get('/api/pages')).json()).map((p: { id: string }) => p.id);
		expect(live2).toContain(parent.id);
		expect(live2).toContain(child.id);

		// cannot hard-delete a live page; can once trashed
		expect((await me.delete(`/api/pages/${parent.id}?permanent=1`)).status()).toBe(409);
		await me.delete(`/api/pages/${parent.id}`);
		expect((await me.delete(`/api/pages/${parent.id}?permanent=1`)).status()).toBe(204);
		expect((await me.get(`/api/pages/${parent.id}`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${child.id}`)).status()).toBe(404); // cascaded
	});

	test('restoring a child whose parent is still trashed detaches it to the top level', async () => {
		const parent = await create(me, { kind: 'doc', title: uniq('rp') });
		const child = await create(me, { kind: 'doc', parent_id: parent.id, title: uniq('rc') });
		await me.delete(`/api/pages/${child.id}`); // child trashed first (earlier action)
		await new Promise((r) => setTimeout(r, 5));
		await me.delete(`/api/pages/${parent.id}`); // then parent
		const r = await me.post(`/api/pages/${child.id}/restore`);
		expect((await r.json()).parent_id).toBeNull();
		const live = (await (await me.get('/api/pages')).json()).map((p: { id: string }) => p.id);
		expect(live).toContain(child.id);
		expect(live).not.toContain(parent.id);
	});
});

test.describe('databases', () => {
	test('default schema, rows CRUD, property merge, validation', async () => {
		const db = await create(me, { kind: 'database', title: uniq('tasks') });
		expect(db.schema.properties.map((p: { id: string }) => p.id)).toEqual(['title', 'status', 'due']);
		expect(db.schema.views.map((v: { type: string }) => v.type)).toEqual(['table', 'board']);

		const row = await (await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'Write tests', status: 'todo' } } })).json();
		expect(row.props).toEqual({ title: 'Write tests', status: 'todo' });

		// merge: change status, add due, clear title with null
		const upd = await (await me.patch(`/api/rows/${row.id}`, { data: { props: { status: 'doing', due: '2026-12-31', title: null } } })).json();
		expect(upd.props).toEqual({ status: 'doing', due: '2026-12-31' });

		// unknown property rejected
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { bogus: 1 } } })).status()).toBe(400);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: { bogus: 1 } } })).status()).toBe(400);

		const rows = await (await me.get(`/api/pages/${db.id}/rows`)).json();
		expect(rows).toHaveLength(1);

		expect((await me.delete(`/api/rows/${row.id}`)).status()).toBe(204);
		expect(await (await me.get(`/api/pages/${db.id}/rows`)).json()).toHaveLength(0);
	});

	test('concurrent edits to different cells of one row never overwrite each other', async () => {
		const db = await create(me, { kind: 'database', title: uniq('race') });
		const schema = structuredClone(db.schema);
		const ids = Array.from({ length: 20 }, (_, i) => `c${i}`);
		for (const id of ids) schema.properties.push({ id, name: id, type: 'text' });
		expect((await me.patch(`/api/pages/${db.id}`, { data: { schema } })).status()).toBe(200);
		const row = await (await me.post(`/api/pages/${db.id}/rows`, { data: {} })).json();

		const results = await Promise.all(ids.map((id) => me.patch(`/api/rows/${row.id}`, { data: { props: { [id]: `value-${id}` } } })));
		expect(results.map((r) => r.status())).toEqual(ids.map(() => 200));

		const got = await (await me.get(`/api/pages/${db.id}/rows`)).json();
		expect(got[0].props).toEqual(Object.fromEntries(ids.map((id) => [id, `value-${id}`])));
	});

	test('multi-value cells are replaced whole, and null clears them', async () => {
		const db = await create(me, { kind: 'database' });
		const schema = structuredClone(db.schema);
		schema.properties.push({ id: 'tags', name: 'Tags', type: 'multi_select', options: [{ id: 'a', name: 'A', color: 'gray' }, { id: 'b', name: 'B', color: 'red' }] });
		await me.patch(`/api/pages/${db.id}`, { data: { schema } });
		const row = await (await me.post(`/api/pages/${db.id}/rows`, { data: { props: { tags: ['a', 'b'] } } })).json();
		let r = await (await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: ['b'] } } })).json();
		expect(r.props.tags).toEqual(['b']);
		r = await (await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: null } } })).json();
		expect(r.props).not.toHaveProperty('tags');
		// objects are not valid cell values (they would be deep-merged by the patch)
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { tags: { a: 1 } } } })).status()).toBe(400);
	});

	test('schema edits: add a property; invalid schemas are rejected', async () => {
		const db = await create(me, { kind: 'database', title: uniq('schema') });
		const schema = structuredClone(db.schema);
		schema.properties.push({ id: 'prio', name: 'Priority', type: 'select', options: [{ id: 'hi', name: 'High', color: 'red' }] });
		const ok = await me.patch(`/api/pages/${db.id}`, { data: { schema } });
		expect(ok.status(), await ok.text()).toBe(200);

		const twoTitles = structuredClone(schema);
		twoTitles.properties.push({ id: 't2', name: 'Another', type: 'title' });
		expect((await me.patch(`/api/pages/${db.id}`, { data: { schema: twoTitles } })).status()).toBe(400);
		const dup = structuredClone(schema);
		dup.properties.push({ id: 'prio', name: 'Dup', type: 'text' });
		expect((await me.patch(`/api/pages/${db.id}`, { data: { schema: dup } })).status()).toBe(400);
		expect((await me.patch(`/api/pages/${db.id}`, { data: { content: { type: 'doc' } } })).status()).toBe(400); // db has no content
	});

	test('trashing a database blocks row writes; deleting it removes its rows', async () => {
		const db = await create(me, { kind: 'database', title: uniq('gone') });
		const row = await (await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'x' } } })).json();
		await me.delete(`/api/pages/${db.id}`);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'y' } } })).status()).toBe(409);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'z' } } })).status()).toBe(409);
		await me.delete(`/api/pages/${db.id}?permanent=1`);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'z' } } })).status()).toBe(404);
	});
});

test.describe('tenant isolation (another signed-in user can touch nothing)', () => {
	test('cannot read, edit, delete, nest under, or list another user’s data', async () => {
		const secret = await create(me, { kind: 'doc', title: uniq('secret') });
		const db = await create(me, { kind: 'database', title: uniq('secretdb') });
		const row = await (await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'private' } } })).json();

		expect((await other.get(`/api/pages/${secret.id}`)).status()).toBe(404);
		expect((await other.patch(`/api/pages/${secret.id}`, { data: { title: 'pwned' } })).status()).toBe(404);
		expect((await other.delete(`/api/pages/${secret.id}`)).status()).toBe(404);
		expect((await other.post(`/api/pages/${secret.id}/restore`)).status()).toBe(404);
		expect((await other.post('/api/pages', { data: { kind: 'doc', parent_id: secret.id } })).status()).toBe(400);
		expect((await other.get(`/api/pages/${db.id}/rows`)).status()).toBe(404);
		expect((await other.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'x' } } })).status()).toBe(404);
		expect((await other.patch(`/api/rows/${row.id}`, { data: { props: { title: 'x' } } })).status()).toBe(404);
		expect((await other.delete(`/api/rows/${row.id}`)).status()).toBe(404);

		const theirs = (await (await other.get('/api/pages')).json()).map((p: { id: string }) => p.id);
		expect(theirs).not.toContain(secret.id);
		expect(theirs).not.toContain(db.id);

		// untouched
		expect((await (await me.get(`/api/pages/${secret.id}`)).json()).title).toBe(secret.title);
	});
});

test.describe('images (R2)', () => {
	const upload = (ctx: APIRequestContext, buffer: Buffer, name = 'pic.png', mimeType = 'image/png') =>
		ctx.post('/api/files', { multipart: { file: { name, mimeType, buffer } } });

	test('upload a PNG, read it back byte-for-byte, and use it as a page cover', async () => {
		const up = await upload(me, PNG_1PX);
		expect(up.status(), await up.text()).toBe(201);
		const file = await up.json();
		expect(file.content_type).toBe('image/png');
		expect(file.url).toBe(`/api/files/${file.key}`);

		const got = await me.get(file.url);
		expect(got.status()).toBe(200);
		expect(got.headers()['content-type']).toBe('image/png');
		expect(got.headers()['x-content-type-options']).toBe('nosniff');
		expect(got.headers()['content-security-policy']).toContain("default-src 'none'");
		expect(Buffer.from(await got.body()).equals(PNG_1PX)).toBe(true);

		const page = await create(me, { kind: 'doc', title: uniq('cover') });
		const r = await me.patch(`/api/pages/${page.id}`, { data: { cover_key: file.key } });
		expect((await r.json()).cover_key).toBe(file.key);
	});

	test('type is decided by content, not by the claimed name/MIME; SVG and scripts are refused', async () => {
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
		expect((await upload(me, svg, 'x.svg', 'image/svg+xml')).status()).toBe(415);
		expect((await upload(me, svg, 'x.png', 'image/png')).status()).toBe(415); // lying about the type
		expect((await upload(me, Buffer.from('<html><script>alert(1)</script></html>'), 'a.png', 'image/png')).status()).toBe(415);
		expect((await upload(me, Buffer.alloc(0))).status()).toBe(400);
	});

	test('oversized uploads are rejected', async () => {
		const big = Buffer.concat([PNG_1PX, Buffer.alloc(10 * 1024 * 1024 + 10)]);
		expect((await upload(me, big)).status()).toBe(413);
	});

	test('another user cannot read my image, or use it as their cover; forged keys 404', async () => {
		const file = await (await upload(me, PNG_1PX)).json();
		expect((await other.get(file.url)).status()).toBe(404);
		const page = await create(other, { kind: 'doc', title: uniq('steal') });
		expect((await other.patch(`/api/pages/${page.id}`, { data: { cover_key: file.key } })).status()).toBe(400);
		expect((await me.get('/api/files/../../etc/passwd')).status()).toBe(404);
		expect((await me.get('/api/files/nope/nope')).status()).toBe(404);
	});
});
