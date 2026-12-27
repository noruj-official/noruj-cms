import type { APIRequestContext, Locator, Page as PwPage } from '@playwright/test';
import { expect, go, reload, test } from './fixtures';
import { expectReadable, lowContrast } from './contrast';
import { ME, OTHER, signedIn, uniq } from './helpers';

// Page-tree organisation: move / re-order, duplicate. (Browser tests for the sidebar are further down.)
// Every page here has a unique title, and assertions only look at the relative order of MY pages: the workspace is
// shared with other tests and is never assumed to be empty.

let me: APIRequestContext;
let other: APIRequestContext;

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});

type P = { id: string; parent_id: string | null; kind: string; title: string; position: number; favorite: boolean };

const create = async (ctx: APIRequestContext, data: object) => {
	const r = await ctx.post('/api/pages', { data });
	expect(r.status(), await r.text()).toBe(201);
	return (await r.json()) as P & { content: unknown };
};
const doc = (title: string, parent_id: string | null = null, ctx = me) => create(ctx, { kind: 'doc', title, parent_id });
const list = async (ctx = me): Promise<P[]> => (await ctx.get('/api/pages')).json();
/** Titles of the given pages' children in the order the sidebar shows them (server order, then position). */
async function childrenOrder(parent: string | null, among: string[]): Promise<string[]> {
	const all = (await list()).filter((p) => p.parent_id === parent && among.includes(p.id));
	return all.sort((a, b) => a.position - b.position).map((p) => p.title);
}
const move = (id: string, data: object, ctx = me) => ctx.post(`/api/pages/${id}/move`, { data });

test.describe('move & re-order API', () => {
	test('re-order top-level pages with before_id, after_id, index and append', async () => {
		const [a, b, c, d] = [await doc(uniq('a')), await doc(uniq('b')), await doc(uniq('c')), await doc(uniq('d'))];
		const mine = [a.id, b.id, c.id, d.id];
		expect(await childrenOrder(null, mine)).toEqual([a.title, b.title, c.title, d.title]);

		expect((await move(d.id, { parent_id: null, before_id: a.id })).status()).toBe(200);
		expect(await childrenOrder(null, mine)).toEqual([d.title, a.title, b.title, c.title]);

		expect((await move(d.id, { parent_id: null, after_id: b.id })).status()).toBe(200);
		expect(await childrenOrder(null, mine)).toEqual([a.title, b.title, d.title, c.title]);

		const stamp = (await (await me.get(`/api/pages/${c.id}`)).json()).updated_at;
		const r = await move(c.id, { parent_id: null, index: 0 });
		expect(r.status()).toBe(200);
		expect((await r.json()).updated_at).toBe(stamp); // re-organising is not editing: "recently edited" is not disturbed
		expect(await r.json()).toMatchObject({ id: c.id, parent_id: null });
		expect((await list()).filter((p) => mine.includes(p.id)).sort((x, y) => x.position - y.position)[0]!.id).toBe(c.id);

		expect((await move(c.id, { parent_id: null })).status()).toBe(200); // no anchor = last
		expect((await childrenOrder(null, mine)).at(-1)).toBe(c.title);
		expect((await childrenOrder(null, mine)).slice(0, 3)).toEqual([a.title, b.title, d.title]);
	});

	test('move into a parent at a position, back out, and between parents', async () => {
		const p1 = await doc(uniq('p1'));
		const p2 = await doc(uniq('p2'));
		const k1 = await doc(uniq('k1'), p1.id);
		const k2 = await doc(uniq('k2'), p1.id);
		const x = await doc(uniq('x'));

		// into p1 between k1 and k2
		let r = await move(x.id, { parent_id: p1.id, after_id: k1.id });
		expect(r.status(), await r.text()).toBe(200);
		expect((await r.json()).parent_id).toBe(p1.id);
		expect(await childrenOrder(p1.id, [k1.id, k2.id, x.id])).toEqual([k1.title, x.title, k2.title]);

		// to the front of p2 (empty), then k2 under p2 by index (clamped) and the whole of p1's remaining children
		expect((await move(x.id, { parent_id: p2.id, index: 0 })).status()).toBe(200);
		expect((await move(k2.id, { parent_id: p2.id, index: 99 })).status()).toBe(200);
		expect(await childrenOrder(p2.id, [x.id, k2.id])).toEqual([x.title, k2.title]);
		expect(await childrenOrder(p1.id, [k1.id, k2.id, x.id])).toEqual([k1.title]);

		// back to the top level
		r = await move(k2.id, { parent_id: null });
		expect((await r.json()).parent_id).toBeNull();
		expect((await list()).find((p) => p.id === k2.id)!.parent_id).toBeNull();
	});

	test('a page can be moved with its whole subtree (children stay attached)', async () => {
		const a = await doc(uniq('ta'));
		const b = await doc(uniq('tb'));
		const a1 = await doc(uniq('ta1'), a.id);
		const a11 = await doc(uniq('ta11'), a1.id);
		expect((await move(a.id, { parent_id: b.id })).status()).toBe(200);
		const all = await list();
		expect(all.find((p) => p.id === a.id)!.parent_id).toBe(b.id);
		expect(all.find((p) => p.id === a1.id)!.parent_id).toBe(a.id);
		expect(all.find((p) => p.id === a11.id)!.parent_id).toBe(a1.id);
	});

	test('refuses cycles, databases and trashed pages as parents, bad anchors and bad bodies; changes nothing', async () => {
		const a = await doc(uniq('ca'));
		const b = await doc(uniq('cb'), a.id);
		const c = await doc(uniq('cc'), b.id);
		const other1 = await doc(uniq('co'));
		const db = await create(me, { kind: 'database', title: uniq('cdb') });
		const trashed = await doc(uniq('ctr'));
		await me.delete(`/api/pages/${trashed.id}`);
		const before = JSON.stringify((await list()).filter((p) => [a, b, c, other1].some((q) => q.id === p.id)));

		expect((await move(a.id, { parent_id: c.id })).status()).toBe(400); // into its own grandchild
		expect((await move(a.id, { parent_id: b.id })).status()).toBe(400); // into its own child
		expect((await move(a.id, { parent_id: a.id })).status()).toBe(400); // into itself
		expect((await move(other1.id, { parent_id: db.id })).status()).toBe(400); // databases cannot hold pages
		expect((await move(other1.id, { parent_id: trashed.id })).status()).toBe(400); // trashed parent
		expect((await move(other1.id, { parent_id: '00000000-0000-4000-8000-000000000000' })).status()).toBe(400); // unknown
		// anchors must be live siblings under the NEW parent
		expect((await move(other1.id, { parent_id: a.id, before_id: c.id })).status()).toBe(400); // c lives under b
		expect((await move(other1.id, { parent_id: null, before_id: trashed.id })).status()).toBe(400); // trashed
		expect((await move(other1.id, { parent_id: null, before_id: other1.id })).status()).toBe(400); // itself
		expect((await move(other1.id, { parent_id: null, before_id: '11111111-1111-4111-8111-111111111111' })).status()).toBe(400);
		// malformed bodies
		for (const body of [{}, { parent_id: 'nope' }, { parent_id: null, index: -1 }, { parent_id: null, index: 1.5 }, { parent_id: null, extra: 1 }, { parent_id: null, before_id: a.id, after_id: b.id }, { parent_id: null, before_id: a.id, index: 0 }]) {
			expect((await move(other1.id, body)).status(), JSON.stringify(body)).toBe(400);
		}
		expect((await move('not-a-uuid', { parent_id: null })).status()).toBe(404);
		expect((await move('22222222-2222-4222-8222-222222222222', { parent_id: null })).status()).toBe(404);
		// a trashed page cannot be moved
		expect((await move(trashed.id, { parent_id: null })).status()).toBe(409);

		expect(JSON.stringify((await list()).filter((p) => [a, b, c, other1].some((q) => q.id === p.id)))).toBe(before);
	});

	test('positions are renumbered when the gaps run out, and the order is always kept', async () => {
		test.setTimeout(120_000); // ~50 sequential requests; the shared dev server can be slow
		const a = await doc(uniq('ra'));
		const z = await doc(uniq('rz'));
		const inserted: string[] = [];
		const titles: string[] = [];
		// Each page goes right after `a`, i.e. into a gap that halves every time (2^-24 is far below the minimum gap).
		for (let i = 0; i < 24; i++) {
			const p = await doc(uniq(`r${i}`));
			expect((await move(p.id, { parent_id: null, after_id: a.id })).status()).toBe(200);
			inserted.push(p.id);
			titles.unshift(p.title);
		}
		const mine = [a.id, z.id, ...inserted];
		const mineSorted = (await list()).filter((p) => mine.includes(p.id)).sort((x, y) => x.position - y.position);
		expect(mineSorted.map((p) => p.title)).toEqual([a.title, ...titles, z.title]);
		const positions = mineSorted.map((p) => p.position);
		expect(new Set(positions).size).toBe(positions.length); // all distinct
		expect(positions.every((n) => Number.isFinite(n))).toBe(true);
		// without renumbering the last gap would be 2^-24; the server keeps every gap usable
		const gaps = positions.slice(1).map((n, i) => n - positions[i]!);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1e-6);
	});

	test('pages with identical positions are separated by a move (renumbering)', async () => {
		const a = await doc(uniq('ea'));
		const b = await doc(uniq('eb'));
		const c = await doc(uniq('ec'));
		for (const p of [a, b, c]) await me.patch(`/api/pages/${p.id}`, { data: { position: 7 } }); // all tied
		expect((await move(c.id, { parent_id: null, before_id: b.id })).status()).toBe(200);
		const ps = (await list()).filter((p) => [a.id, b.id, c.id].includes(p.id));
		expect(new Set(ps.map((p) => p.position)).size).toBe(3);
		const byPos = ps.sort((x, y) => x.position - y.position);
		expect(byPos.indexOf(byPos.find((p) => p.id === c.id)!)).toBeLessThan(byPos.indexOf(byPos.find((p) => p.id === b.id)!));
	});

	test('another user cannot move my pages, nor move theirs next to, under or relative to mine', async () => {
		const mineA = await doc(uniq('ma'));
		const mineB = await doc(uniq('mb'), mineA.id);
		const mineTop = await doc(uniq('mt'));
		const theirs = await doc(uniq('th'), null, other);
		const snapshot = async () => JSON.stringify((await list()).filter((p) => [mineA, mineB, mineTop].some((q) => q.id === p.id)));
		const before = await snapshot();
		const theirsBefore = (await (await other.get(`/api/pages/${theirs.id}`)).json()) as P;

		expect((await move(mineB.id, { parent_id: null }, other)).status()).toBe(404); // not theirs
		expect((await move(theirs.id, { parent_id: mineA.id }, other)).status()).toBe(400); // my page as their parent
		expect((await move(theirs.id, { parent_id: null, before_id: mineTop.id }, other)).status()).toBe(400); // my page as an anchor
		expect((await move(theirs.id, { parent_id: null, after_id: mineTop.id }, other)).status()).toBe(400);
		expect((await move(mineTop.id, { parent_id: theirs.id }, me)).status()).toBe(400); // and the other way round

		expect(await snapshot()).toBe(before);
		const theirsAfter = (await (await other.get(`/api/pages/${theirs.id}`)).json()) as P;
		expect({ parent: theirsAfter.parent_id, pos: theirsAfter.position }).toEqual({ parent: theirsBefore.parent_id, pos: theirsBefore.position });
	});
});

// ------------------------------------------------------------------------------------------------ duplicate API

type Hit = { type: 'page' | 'row'; id: string; page_id: string; title: string };
const search = async (q: string, ctx = me): Promise<Hit[]> => (await ctx.get(`/api/search?q=${encodeURIComponent(q)}&limit=50`)).json();
const dup = (id: string, data?: object, ctx = me) => ctx.post(`/api/pages/${id}/duplicate`, data === undefined ? {} : { data });
const word = () => `quokka${Math.random().toString(36).slice(2, 10)}`;
const docWith = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const getFull = async (id: string, ctx = me) => (await (await ctx.get(`/api/pages/${id}`)).json()) as P & { content: unknown; schema: unknown; icon: string | null; cover_key: string | null; trashed_at: number | null };
const kidsOf = async (parent: string) => (await list()).filter((p) => p.parent_id === parent).sort((a, b) => a.position - b.position);

test.describe('duplicate API', () => {
	test('copies a document: content, icon, cover; title gets " (copy)"; appears right after the original; searchable', async () => {
		const w = word();
		const before = await doc(uniq('dupbefore'));
		const orig = await doc(uniq('dup'));
		const after = await doc(uniq('dupafter'));
		const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
		const file = await (await me.post('/api/files', { multipart: { file: { name: 'c.png', mimeType: 'image/png', buffer: png } } })).json();
		const content = docWith(`hello ${w}`);
		await me.patch(`/api/pages/${orig.id}`, { data: { icon: '🧪', favorite: true, content, cover_key: file.key } });
		const originalBefore = await getFull(orig.id);

		const r = await dup(orig.id);
		expect(r.status(), await r.text()).toBe(201);
		const copy = (await r.json()) as Awaited<ReturnType<typeof getFull>>;
		expect(copy.id).not.toBe(orig.id);
		expect(copy.title).toBe(`${orig.title} (copy)`);
		expect(copy).toMatchObject({ kind: 'doc', icon: '🧪', cover_key: file.key, favorite: false, parent_id: null, trashed_at: null });
		expect(copy.content).toEqual(content);

		// right after the original, before the next sibling
		const order = (await list()).filter((p) => [before.id, orig.id, after.id, copy.id].includes(p.id)).sort((a, b) => a.position - b.position).map((p) => p.id);
		expect(order).toEqual([before.id, orig.id, copy.id, after.id]);
		// the original did not change
		expect(await getFull(orig.id)).toEqual(originalBefore);

		// both are found by their text and the copy by its title (the search index was filled for the copy)
		const byBody = (await search(w)).filter((h) => h.type === 'page').map((h) => h.id);
		expect(byBody.sort()).toEqual([orig.id, copy.id].sort());
		expect((await search(`${orig.title} (copy)`)).map((h) => h.id)).toContain(copy.id);

		// independent from now on
		await me.patch(`/api/pages/${copy.id}`, { data: { content: docWith('changed'), title: uniq('renamed') } });
		expect((await getFull(orig.id)).content).toEqual(content);
		expect((await search(w)).filter((h) => h.type === 'page').map((h) => h.id)).toEqual([orig.id]); // the copy no longer has the word

		// a copy of a copy
		const again = (await (await dup(copy.id)).json()) as P;
		expect(again.title.endsWith(' (copy)')).toBe(true);
	});

	test('copies a whole subtree by default (structure, order, titles, content), or only the page', async () => {
		const w = word();
		const p = await doc(uniq('tree'));
		const c1 = await doc(uniq('c1'), p.id);
		const c2 = await doc(uniq('c2'), p.id);
		const g1 = await doc(uniq('g1'), c1.id);
		const gone = await doc(uniq('gone'), p.id);
		await me.patch(`/api/pages/${g1.id}`, { data: { content: docWith(`deep ${w}`), icon: '📌' } });
		await me.delete(`/api/pages/${gone.id}`); // trashed children are not copied

		const r = await dup(p.id);
		expect(r.status(), await r.text()).toBe(201);
		const copy = (await r.json()) as P;
		const copies = await kidsOf(copy.id);
		expect(copies.map((k) => k.title)).toEqual([c1.title, c2.title]);
		const originals = [c1.id, c2.id, g1.id, p.id, gone.id];
		expect(copies.every((k) => !originals.includes(k.id))).toBe(true);
		const grand = await kidsOf(copies[0]!.id);
		expect(grand.map((k) => k.title)).toEqual([g1.title]);
		expect(await getFull(grand[0]!.id)).toMatchObject({ icon: '📌', content: docWith(`deep ${w}`) });
		expect((await kidsOf(copies[1]!.id)).length).toBe(0);
		// the originals keep their children
		expect((await kidsOf(p.id)).map((k) => k.id)).toEqual([c1.id, c2.id]);
		expect((await kidsOf(c1.id)).map((k) => k.id)).toEqual([g1.id]);
		// the deep copy is searchable too (title of descendants is not suffixed)
		expect((await search(w)).filter((h) => h.type === 'page').map((h) => h.id).sort()).toEqual([g1.id, grand[0]!.id].sort());

		// include_children: false -> just the page
		const flat = (await (await dup(p.id, { include_children: false })).json()) as P;
		expect((await kidsOf(flat.id)).length).toBe(0);
		expect((await kidsOf(p.id)).length).toBe(2);
		// explicit true is the default
		const full = (await (await dup(p.id, { include_children: true })).json()) as P;
		expect((await kidsOf(full.id)).length).toBe(2);
	});

	test('a nested page is copied next to the original under the same parent', async () => {
		const parent = await doc(uniq('np'));
		const a = await doc(uniq('na'), parent.id);
		const b = await doc(uniq('nb'), parent.id);
		const copy = (await (await dup(a.id)).json()) as P;
		expect(copy.parent_id).toBe(parent.id);
		expect((await kidsOf(parent.id)).map((k) => k.id)).toEqual([a.id, copy.id, b.id]);
	});

	test('copies a database with its schema and ALL rows (fresh ids, props, content, positions, search text)', async () => {
		const w = word();
		const dbp = await create(me, { kind: 'database', title: uniq('db') });
		const full = await getFull(dbp.id);
		const schema = full.schema as { properties: object[]; views: object[] };
		schema.properties.push({ id: 'note', name: 'Note', type: 'text' });
		expect((await me.patch(`/api/pages/${dbp.id}`, { data: { schema } })).status()).toBe(200);
		const rowIds: string[] = [];
		for (let i = 0; i < 12; i++) {
			const r = await me.post(`/api/pages/${dbp.id}/rows`, { data: { props: { title: `row ${i} ${i === 3 ? w : ''}`.trim(), status: i % 2 ? 'done' : 'todo', note: `n${i}` } } });
			rowIds.push((await r.json()).id);
		}
		await me.patch(`/api/rows/${rowIds[5]}`, { data: { content: docWith('row body'), position: 99.5 } });
		const origRows = (await (await me.get(`/api/pages/${dbp.id}/rows`)).json()) as { id: string; props: object; content: unknown; position: number }[];
		expect(origRows).toHaveLength(12);

		const r = await dup(dbp.id);
		expect(r.status(), await r.text()).toBe(201);
		const copy = (await r.json()) as Awaited<ReturnType<typeof getFull>>;
		expect(copy.kind).toBe('database');
		expect(copy.title).toBe(`${dbp.title} (copy)`);
		expect(copy.schema).toEqual(schema); // property ids, options and views are kept as they are
		const copyRows = (await (await me.get(`/api/pages/${copy.id}/rows`)).json()) as typeof origRows;
		expect(copyRows).toHaveLength(12);
		expect(copyRows.map((x) => ({ props: x.props, content: x.content, position: x.position }))).toEqual(origRows.map((x) => ({ props: x.props, content: x.content, position: x.position })));
		const allIds = new Set([...origRows.map((x) => x.id), ...copyRows.map((x) => x.id)]);
		expect(allIds.size).toBe(24); // every row has its own id
		expect(copyRows.every((x) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x.id))).toBe(true);

		// the copied rows work like any row (the API only accepts uuid-shaped ids, so this also proves their format)
		const target = copyRows[2]!;
		expect((await me.patch(`/api/rows/${target.id}`, { data: { props: { note: 'edited' } } })).status()).toBe(200);
		expect(((await (await me.get(`/api/pages/${dbp.id}/rows`)).json()) as typeof origRows)[2]!.props).toMatchObject({ note: 'n2' }); // original unchanged
		expect((await me.delete(`/api/rows/${copyRows[0]!.id}`)).status()).toBe(204);
		expect(((await (await me.get(`/api/pages/${dbp.id}/rows`)).json()) as unknown[]).length).toBe(12);

		// both databases' rows are searchable
		const hits = (await search(w)).filter((h) => h.type === 'row').map((h) => h.page_id).sort();
		expect(hits).toEqual([dbp.id, copy.id].sort());
		// a database is also copied (rows included) with include_children: false
		const flat = (await (await dup(dbp.id, { include_children: false })).json()) as P;
		expect(((await (await me.get(`/api/pages/${flat.id}/rows`)).json()) as unknown[]).length).toBe(12);
	});

	test('a document near the size limit copies as it is', async () => {
		const p = await doc(uniq('big'));
		const big = docWith('x'.repeat(1_400_000));
		expect((await me.patch(`/api/pages/${p.id}`, { data: { content: big } })).status()).toBe(200);
		const r = await dup(p.id);
		expect(r.status()).toBe(201);
		const copy = await getFull(((await r.json()) as P).id);
		expect(JSON.stringify(copy.content).length).toBe(JSON.stringify(big).length);
	});

	test('copies up to 500 pages at once; refuses bigger subtrees with a 422 and creates nothing', async () => {
		test.setTimeout(90_000);
		// Grow a subtree by doubling: copy the root, then nest the copy under the root (1 -> 2 -> 4 ... -> 512 pages).
		const root = await doc(uniq('huge'));
		const copyTitle = `${root.title} (copy)`;
		try {
			let size = 1;
			while (size * 2 <= 500) {
				const r = await dup(root.id); // a copy of `size` pages is allowed
				expect(r.status(), await r.text()).toBe(201);
				const copy = (await r.json()) as P;
				expect((await move(copy.id, { parent_id: root.id })).status()).toBe(200);
				size *= 2;
			}
			expect(size).toBe(256);
			// one more doubling goes to 512 pages: the tree itself is allowed to be that big...
			const last = (await (await dup(root.id)).json()) as P;
			expect((await move(last.id, { parent_id: root.id })).status()).toBe(200);
			size *= 2;
			expect(size).toBe(512);
			// ...but copying it at once is not
			const copiesBefore = (await list()).filter((p) => p.title === copyTitle).length;
			const refused = await dup(root.id);
			expect(refused.status(), await refused.text()).toBe(422);
			expect((await list()).filter((p) => p.title === copyTitle).length).toBe(copiesBefore); // nothing was created
			// the page itself, without its sub-pages, is fine
			const flat = await dup(root.id, { include_children: false });
			expect(flat.status()).toBe(201);
			expect((await kidsOf(((await flat.json()) as P).id)).length).toBe(0);
		} finally {
			// clean up my pages only: the whole tree goes in one go, then any lone top-level copies
			await me.delete(`/api/pages/${root.id}`);
			await me.delete(`/api/pages/${root.id}?permanent=1`);
			for (const p of (await list()).filter((q) => q.title === copyTitle && q.parent_id === null)) {
				await me.delete(`/api/pages/${p.id}`);
				await me.delete(`/api/pages/${p.id}?permanent=1`);
			}
		}
	});

	test('validation: trashed 409, unknown 404, bad body 400, empty body fine', async () => {
		const p = await doc(uniq('val'));
		expect((await dup(p.id, {})).status()).toBe(201);
		expect((await dup(p.id)).status()).toBe(201); // no body at all
		expect((await dup(p.id, { include_children: 'yes' })).status()).toBe(400);
		expect((await dup(p.id, { include_children: true, extra: 1 })).status()).toBe(400);
		expect((await me.post(`/api/pages/${p.id}/duplicate`, { data: 'not json', headers: { 'Content-Type': 'application/json' } })).status()).toBe(400);
		expect((await dup('not-a-uuid')).status()).toBe(404);
		expect((await dup('33333333-3333-4333-8333-333333333333')).status()).toBe(404);
		const t = await doc(uniq('valt'));
		await me.delete(`/api/pages/${t.id}`);
		expect((await dup(t.id)).status()).toBe(409);
	});

	test('another user cannot duplicate my pages, and cannot see the copies', async () => {
		const mineP = await doc(uniq('dm'));
		const child = await doc(uniq('dmc'), mineP.id);
		const db = await create(me, { kind: 'database', title: uniq('dmdb') });
		expect((await dup(mineP.id, {}, other)).status()).toBe(404);
		expect((await dup(child.id, {}, other)).status()).toBe(404);
		expect((await dup(db.id, {}, other)).status()).toBe(404);
		// nothing was created, for anyone (other tests share this workspace, so look for these titles only)
		const copyTitles = [mineP, child, db].map((p) => `${p.title} (copy)`);
		expect((await list()).filter((p) => copyTitles.includes(p.title))).toEqual([]);
		expect((await list(other)).filter((p) => copyTitles.includes(p.title))).toEqual([]);
		// and the other way round: a copy made by me is invisible to them
		const copy = (await (await dup(mineP.id)).json()) as P;
		expect((await other.get(`/api/pages/${copy.id}`)).status()).toBe(404);
		expect((await list(other)).map((p) => p.id)).not.toContain(copy.id);
		// theirs is theirs
		const theirs = await doc(uniq('dt'), null, other);
		const theirCopy = (await (await dup(theirs.id, {}, other)).json()) as P;
		expect((await list(other)).map((p) => p.id)).toContain(theirCopy.id);
		expect((await list()).map((p) => p.id)).not.toContain(theirCopy.id);
	});
});

// ------------------------------------------------------------------------------------------------ sidebar (browser)

const rowFor = (app: PwPage, id: string) => app.locator(`[data-testid="tree-item"][data-page-id="${id}"]`);
/** Ids of the tree rows that belong to `ids`, in on-screen order. */
const screenOrder = (app: PwPage, ids: string[]) =>
	app.getByTestId('tree-item').evaluateAll((els, mine) => els.map((e) => (e as HTMLElement).dataset.pageId!).filter((id) => mine.includes(id)), ids);
/** Poll until the server holds the expected parent / order for my pages. */
async function serverOrder(app: PwPage, parent: string | null, ids: string[], expected: string[]) {
	await expect
		.poll(async () => ((await (await app.request.get('/api/pages')).json()) as P[]).filter((p) => p.parent_id === parent && ids.includes(p.id)).sort((a, b) => a.position - b.position).map((p) => p.id), { timeout: 10_000 })
		.toEqual(expected);
}
/**
 * Drag `src` onto `target` at `at`. The target is scrolled to the middle of the sidebar first: if Playwright had to
 * scroll the list while the button is held down, the browser would silently cancel the drag.
 */
async function drag(src: Locator, target: Locator, at: { x: number; y: number }) {
	await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	await src.dragTo(target, { targetPosition: at });
}
const parentOf = async (app: PwPage, id: string) => ((await (await app.request.get(`/api/pages/${id}`)).json()) as P).parent_id;
const mk = async (app: PwPage, title: string, parent_id: string | null = null, kind = 'doc') => {
	const r = await app.request.post('/api/pages', { data: { kind, title, parent_id } });
	expect(r.status()).toBe(201);
	return (await r.json()) as P;
};
// Row geometry: ~28px tall; the top quarter is "before", the bottom quarter "after", the middle "inside".
const TOP = { x: 60, y: 3 };
const MIDDLE = { x: 60, y: 14 };
const BOTTOM = { x: 60, y: 25 };

test.describe('sidebar drag and drop', () => {
	test('drag a page above / below another, and the order survives a reload', async ({ app }) => {
		const tag = uniq('dnd');
		const [a, b, c] = [await mk(app, `${tag}-A`), await mk(app, `${tag}-B`), await mk(app, `${tag}-C`)];
		const ids = [a.id, b.id, c.id];
		await go(app, '/');
		await expect(rowFor(app, c.id)).toBeVisible();
		expect(await screenOrder(app, ids)).toEqual([a.id, b.id, c.id]);

		await drag(rowFor(app, c.id), rowFor(app, a.id), TOP); // C above A
		await serverOrder(app, null, ids, [c.id, a.id, b.id]);
		await expect.poll(() => screenOrder(app, ids)).toEqual([c.id, a.id, b.id]);

		await drag(rowFor(app, c.id), rowFor(app, b.id), BOTTOM); // C below B (the end)
		await serverOrder(app, null, ids, [a.id, b.id, c.id]);

		await reload(app);
		await expect(rowFor(app, c.id)).toBeVisible();
		expect(await screenOrder(app, ids)).toEqual([a.id, b.id, c.id]);
	});

	test('drop on the middle of a page nests it; its parent opens; it can be dragged back out', async ({ app }) => {
		const tag = uniq('nest');
		const [a, b] = [await mk(app, `${tag}-A`), await mk(app, `${tag}-B`)];
		await go(app, '/');

		await drag(rowFor(app, b.id), rowFor(app, a.id), MIDDLE);
		await expect.poll(() => parentOf(app, b.id)).toBe(a.id);
		// shown under A, one level deeper, and A is expanded
		await expect(rowFor(app, b.id)).toBeVisible();
		await expect(app.locator(`[role="treeitem"][data-tree-id="${a.id}"]`)).toHaveAttribute('aria-expanded', 'true');
		const pad = (el: Element) => parseInt((el as HTMLElement).style.paddingLeft);
		expect(await rowFor(app, b.id).evaluate(pad)).toBeGreaterThan(await rowFor(app, a.id).evaluate(pad));

		await reload(app);
		await expect(rowFor(app, b.id)).toBeVisible(); // still nested and shown after a reload (expansion is remembered)

		// back out: drop B above A at the top level
		await drag(rowFor(app, b.id), rowFor(app, a.id), TOP);
		await expect.poll(() => parentOf(app, b.id)).toBeNull();
		await serverOrder(app, null, [a.id, b.id], [b.id, a.id]);
	});

	test('a page cannot be dropped into itself or its own subtree; databases take no children', async ({ app }) => {
		const tag = uniq('bad');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const a11 = await mk(app, `${tag}-A11`, a1.id);
		const x = await mk(app, `${tag}-X`);
		const d = await mk(app, `${tag}-D`, null, 'database');
		await go(app, '/');
		await rowFor(app, a.id).getByTestId('tree-toggle').click();
		await rowFor(app, a1.id).getByTestId('tree-toggle').click();
		await expect(rowFor(app, a11.id)).toBeVisible();

		// A onto its child, its grandchild, and itself: every zone is refused, nothing moves
		for (const target of [a1.id, a11.id, a.id]) {
			for (const at of [TOP, MIDDLE, BOTTOM]) {
				await drag(rowFor(app, a.id), rowFor(app, target), at);
			}
		}
		// A1 into its own child
		await drag(rowFor(app, a1.id), rowFor(app, a11.id), MIDDLE);

		// X onto the middle of the database: databases cannot hold pages, so it lands next to it instead
		await drag(rowFor(app, x.id), rowFor(app, d.id), MIDDLE);
		await serverOrder(app, null, [d.id, x.id], [d.id, x.id]);

		expect(await parentOf(app, a.id)).toBeNull();
		expect(await parentOf(app, a1.id)).toBe(a.id);
		expect(await parentOf(app, a11.id)).toBe(a1.id);
		expect(await parentOf(app, x.id)).toBeNull();
		await expect(app.getByTestId('tree-notice')).toHaveCount(0);
	});

	test('dropping on the blank area under the tree moves a page to the end of the top level', async ({ app }) => {
		const tag = uniq('end');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		await mk(app, `${tag}-B`);
		await go(app, '/');
		await rowFor(app, a.id).getByTestId('tree-toggle').click();
		// every top-level page that exists right now (other tests share this workspace and may add more meanwhile)
		const topBefore = ((await (await app.request.get('/api/pages')).json()) as P[]).filter((p) => p.parent_id === null);

		await drag(rowFor(app, a1.id), app.getByTestId('tree-drop-end'), { x: 40, y: 20 });
		await expect.poll(() => parentOf(app, a1.id)).toBeNull();
		const moved = (await (await app.request.get(`/api/pages/${a1.id}`)).json()) as P;
		for (const p of topBefore) expect(moved.position, `after ${p.title}`).toBeGreaterThan(p.position);
	});

	test('the bottom edge of an expanded parent drops as its first child', async ({ app }) => {
		const tag = uniq('first');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const x = await mk(app, `${tag}-X`);
		await go(app, '/');
		await rowFor(app, a.id).getByTestId('tree-toggle').click();
		await drag(rowFor(app, x.id), rowFor(app, a.id), BOTTOM);
		await expect.poll(() => parentOf(app, x.id)).toBe(a.id);
		await serverOrder(app, a.id, [a1.id, x.id], [x.id, a1.id]);
	});
});

// ------------------------------------------------------------------------------------------------ helpers (UI)

const treeitem = (app: PwPage, id: string) => app.locator(`[role="treeitem"][data-tree-id="${id}"]`);
/** Opens a row's actions menu with the mouse. */
async function openMenu(app: PwPage, id: string) {
	const row = rowFor(app, id);
	await row.scrollIntoViewIfNeeded();
	await row.hover();
	await row.getByTestId('page-menu-button').click();
	await expect(app.getByTestId('page-menu')).toBeVisible();
}
const focusedTreeId = (app: PwPage) => app.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset?.treeId ?? null);
const getPage = async (app: PwPage, id: string) => (await (await app.request.get(`/api/pages/${id}`)).json()) as P & { trashed_at: number | null; content: unknown };

test.describe('"Move to…" picker', () => {
	test('search, pick a destination with the keyboard or the mouse, and reach the top level again', async ({ app }) => {
		const tag = uniq('pick');
		const a = await mk(app, `${tag}-Alpha`);
		const a1 = await mk(app, `${tag}-Alpha-child`, a.id);
		const b = await mk(app, `${tag}-Beta`);
		const d = await mk(app, `${tag}-Data`, null, 'database');
		await go(app, '/');
		await expect(rowFor(app, b.id)).toBeVisible();

		// Moving Beta: every document except itself is offered, no database, "Top level" is where it already is
		await openMenu(app, b.id);
		await app.getByTestId('menu-move').click();
		await expect(app.getByTestId('move-dialog')).toBeVisible();
		await expect(app.getByRole('dialog', { name: /Move .*Beta.* to/ })).toBeVisible();
		await expect(app.getByTestId('move-search')).toBeFocused();
		await expect(app.getByTestId('menu-move')).toHaveCount(0); // the menu closed
		const dests = () => app.getByTestId('move-option').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.dest));
		const offered = await dests();
		expect(offered[0]).toBe('root');
		expect(offered).toContain(a.id);
		expect(offered).toContain(a1.id);
		expect(offered).not.toContain(b.id);
		expect(offered).not.toContain(d.id);
		await expect(app.locator('[data-testid="move-option"][data-dest="root"]')).toHaveAttribute('aria-disabled', 'true'); // already there
		await app.locator('[data-testid="move-option"][data-dest="root"]').click({ force: true }); // choosing the current place does nothing
		await expect(app.getByTestId('move-dialog')).toBeVisible();
		expect(await parentOf(app, b.id)).toBeNull();

		// type to narrow it down: only the matching pages remain, with the path as context
		await app.getByTestId('move-search').fill(`${tag}-alpha-ch`);
		await expect(app.getByTestId('move-option')).toHaveCount(1);
		await expect(app.getByTestId('move-option')).toContainText(`${tag}-Alpha-child`);
		await app.getByTestId('move-search').fill('zzzz-nothing-matches');
		await expect(app.getByTestId('move-empty')).toBeVisible();
		await app.getByTestId('move-search').fill(`${tag}-alpha`);
		await expect(app.getByTestId('move-option')).toHaveCount(2);
		await app.keyboard.press('ArrowDown'); // Alpha -> Alpha-child
		await expect(app.getByTestId('move-option').nth(1)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('move-dialog')).toHaveCount(0);
		await expect.poll(() => parentOf(app, b.id)).toBe(a1.id);
		// the tree shows it, with its parents expanded, and focus is back on the moved row
		await expect(rowFor(app, b.id)).toBeVisible();
		await expect(treeitem(app, a1.id)).toHaveAttribute('aria-expanded', 'true');
		await expect.poll(() => focusedTreeId(app)).toBe(b.id);

		// and out again: click "Top level"
		await openMenu(app, b.id);
		await app.getByTestId('menu-move').click();
		await app.locator('[data-testid="move-option"][data-dest="root"]').click();
		await expect(app.getByTestId('move-dialog')).toHaveCount(0);
		await expect.poll(() => parentOf(app, b.id)).toBeNull();

		await reload(app);
		await expect(rowFor(app, b.id)).toBeVisible();
		expect(await parentOf(app, b.id)).toBeNull();
	});

	test('a page cannot be moved into its own subtree: those destinations are not offered; Escape cancels', async ({ app }) => {
		const tag = uniq('self');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const a11 = await mk(app, `${tag}-A11`, a1.id);
		const z = await mk(app, `${tag}-Z`);
		await go(app, '/');
		await expect(rowFor(app, z.id)).toBeVisible();
		await openMenu(app, a.id);
		await app.getByTestId('menu-move').click();
		await app.getByTestId('move-search').fill(tag);
		const offered = await app.getByTestId('move-option').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.dest));
		expect(offered).toEqual([z.id]); // not A, A1, A11
		expect(offered).not.toContain(a11.id);
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('move-dialog')).toHaveCount(0);
		await expect.poll(() => focusedTreeId(app)).toBe(a.id); // focus returns to the row
		expect(await parentOf(app, a.id)).toBeNull();
	});

	test('a failing move shows the error in the dialog and keeps it open', async ({ app }) => {
		const tag = uniq('fail');
		const a = await mk(app, `${tag}-A`);
		const b = await mk(app, `${tag}-B`);
		await go(app, '/');
		await expect(rowFor(app, b.id)).toBeVisible();
		await openMenu(app, b.id);
		await app.getByTestId('menu-move').click();
		await app.getByTestId('move-search').fill(`${tag}-A`);
		// the destination was trashed in the meantime (another tab): the server refuses
		await app.request.delete(`/api/pages/${a.id}`);
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('move-error')).toBeVisible();
		await expect(app.getByTestId('move-dialog')).toBeVisible();
		expect(await parentOf(app, b.id)).toBeNull();
	});
});

test.describe('sidebar drag and drop (details)', () => {
	test('drop markers follow the pointer; foreign drags and invalid targets show none; Alt+Arrow re-orders', async ({ app }) => {
		const tag = uniq('mark');
		const a = await mk(app, `${tag}-A`);
		const b = await mk(app, `${tag}-B`);
		const c = await mk(app, `${tag}-C`);
		const d = await mk(app, `${tag}-D`, null, 'database');
		await go(app, '/');
		await expect(rowFor(app, d.id)).toBeVisible();
		await rowFor(app, d.id).evaluate((el) => el.scrollIntoView({ block: 'center' }));

		/** Fire dragstart on `from` (once), then dragover on `over` at fraction `f` of its height; returns the marker. */
		const hoverAt = (from: string, over: string, f: number, start = true) =>
			app.evaluate(
				async ({ from, over, f, start }) => {
					const row = (id: string) => document.querySelector(`[data-testid="tree-item"][data-page-id="${id}"]`) as HTMLElement;
					const dt = new DataTransfer();
					if (start) row(from).dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
					const r = row(over).getBoundingClientRect();
					const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + r.height * f, dataTransfer: dt });
					row(over).dispatchEvent(ev);
					await new Promise((r) => setTimeout(r, 0)); // let Svelte update the DOM
					return { marker: row(over).dataset.drop ?? null, accepted: ev.defaultPrevented };
				},
				{ from, over, f, start }
			);
		expect(await hoverAt(a.id, b.id, 0.1)).toEqual({ marker: 'before', accepted: true });
		expect(await hoverAt(a.id, b.id, 0.5, false)).toEqual({ marker: 'inside', accepted: true });
		expect(await hoverAt(a.id, b.id, 0.9, false)).toEqual({ marker: 'after', accepted: true });
		expect(await hoverAt(a.id, a.id, 0.5, false)).toEqual({ marker: null, accepted: false }); // onto itself
		expect(await hoverAt(a.id, d.id, 0.3, false)).toEqual({ marker: 'before', accepted: true }); // a database: edges only
		expect(await hoverAt(a.id, d.id, 0.6, false)).toEqual({ marker: 'after', accepted: true }); // no "inside" in the middle
		await app.evaluate((id) => document.querySelector(`[data-testid="tree-item"][data-page-id="${id}"]`)!.dispatchEvent(new DragEvent('dragend', { bubbles: true })), a.id);
		await expect(app.locator('[data-drop]:not([data-drop=""])')).toHaveCount(0); // markers are gone after the drag ends

		// a drag that did not start in the tree (a file from the desktop, a link, ...) is ignored
		const foreign = await app.evaluate(async (id) => {
			const row = document.querySelector(`[data-testid="tree-item"][data-page-id="${id}"]`) as HTMLElement;
			const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: row.getBoundingClientRect().top + 5, dataTransfer: new DataTransfer() });
			row.dispatchEvent(ev);
			await new Promise((r) => setTimeout(r, 0));
			return { marker: row.dataset.drop ?? null, accepted: ev.defaultPrevented };
		}, b.id);
		expect(foreign).toEqual({ marker: null, accepted: false });

		// keyboard: Alt+Down / Alt+Up swap with the neighbouring sibling, Alt+Right nests under the one above, Alt+Left lifts out
		const ids = [a.id, b.id, c.id];
		await expect.poll(() => screenOrder(app, ids)).toEqual([a.id, b.id, c.id]);
		await treeitem(app, a.id).focus();
		await app.keyboard.press('Alt+ArrowDown');
		await serverOrder(app, null, ids, [b.id, a.id, c.id]);
		await expect.poll(() => screenOrder(app, ids)).toEqual([b.id, a.id, c.id]); // the tree has caught up
		await expect.poll(() => focusedTreeId(app)).toBe(a.id); // and focus stayed on the moved row
		await app.keyboard.press('Alt+ArrowUp');
		await serverOrder(app, null, ids, [a.id, b.id, c.id]);
		await expect.poll(() => screenOrder(app, ids)).toEqual([a.id, b.id, c.id]);
		await expect.poll(() => focusedTreeId(app)).toBe(a.id);
		await treeitem(app, b.id).focus();
		await app.keyboard.press('Alt+ArrowRight'); // B becomes the last child of A
		await expect.poll(() => parentOf(app, b.id)).toBe(a.id);
		await expect(treeitem(app, a.id).getByRole('group')).toBeVisible(); // A opened to show it
		await expect.poll(() => focusedTreeId(app)).toBe(b.id);
		await app.keyboard.press('Alt+ArrowLeft'); // and comes out right after A
		await expect.poll(() => parentOf(app, b.id)).toBeNull();
		await serverOrder(app, null, ids, [a.id, b.id, c.id]);
	});
});

// ------------------------------------------------------------------------------------------------ page actions menu

test.describe('page actions menu', () => {
	test('is a role=menu with the actions, opened by the "…" button, closed by Escape / outside click / the button again', async ({ app }) => {
		const tag = uniq('menu');
		const d = await mk(app, `${tag}-Doc`);
		const db = await mk(app, `${tag}-Db`, null, 'database');
		await go(app, '/');
		await expect(rowFor(app, db.id)).toBeVisible();

		await openMenu(app, d.id);
		const menu = app.getByTestId('page-menu');
		await expect(menu).toHaveAttribute('role', 'menu');
		await expect(app.getByRole('menuitem')).toHaveText(['Rename', 'Add sub-page', 'Duplicate', 'Move to…', 'Favorite', 'Move to trash']);
		await expect(rowFor(app, d.id).getByTestId('page-menu-button')).toHaveAttribute('aria-expanded', 'true');
		await expect(app.getByRole('menuitem').first()).toBeFocused();
		// the menu sits inside the window
		const box = (await menu.boundingBox())!;
		const vp = app.viewportSize()!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
		expect(box.y + box.height).toBeLessThanOrEqual(vp.height);

		// Escape closes it and focus goes back to the "…" button
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(rowFor(app, d.id).getByTestId('page-menu-button')).toBeFocused();

		// the button toggles
		await rowFor(app, d.id).getByTestId('page-menu-button').click();
		await expect(menu).toBeVisible();
		await rowFor(app, d.id).getByTestId('page-menu-button').click();
		await expect(menu).toHaveCount(0);

		// clicking elsewhere closes it
		await rowFor(app, d.id).getByTestId('page-menu-button').click();
		await expect(menu).toBeVisible();
		await app.getByTestId('app-name').click({ position: { x: 3, y: 3 } }).catch(() => {});
		await app.mouse.click(700, 400);
		await expect(menu).toHaveCount(0);

		// a database has no "Add sub-page"
		await openMenu(app, db.id);
		await expect(app.getByRole('menuitem')).toHaveText(['Rename', 'Duplicate', 'Move to…', 'Favorite', 'Move to trash']);
		// right-click opens it too (and does not show the browser's own menu)
		await app.keyboard.press('Escape');
		await rowFor(app, d.id).click({ button: 'right' });
		await expect(app.getByTestId('page-menu')).toBeVisible();
		await expect(app.getByTestId('menu-add-subpage')).toBeVisible();
	});

	test('keyboard: Tab from a focused row reaches "…"; Enter opens; arrows move; Shift+F10 / Menu key open it on the row', async ({ app }) => {
		const tag = uniq('kbmenu');
		const d = await mk(app, `${tag}-Doc`);
		await go(app, '/');
		await expect(rowFor(app, d.id)).toBeVisible();
		await treeitem(app, d.id).focus();
		// the row's buttons appear while it has keyboard focus
		await expect(rowFor(app, d.id).getByTestId('page-menu-button')).toBeVisible();
		await app.keyboard.press('Tab');
		await expect(rowFor(app, d.id).getByTestId('page-menu-button')).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('page-menu')).toBeVisible();
		await expect(app.getByTestId('menu-rename')).toBeFocused();
		await app.keyboard.press('ArrowDown');
		await expect(app.getByTestId('menu-add-subpage')).toBeFocused();
		await app.keyboard.press('End');
		await expect(app.getByTestId('menu-trash')).toBeFocused();
		await app.keyboard.press('ArrowDown'); // wraps
		await expect(app.getByTestId('menu-rename')).toBeFocused();
		await app.keyboard.press('ArrowUp');
		await expect(app.getByTestId('menu-trash')).toBeFocused();
		await app.keyboard.press('Escape');
		await expect(rowFor(app, d.id).getByTestId('page-menu-button')).toBeFocused();

		await treeitem(app, d.id).focus();
		await app.keyboard.press('Shift+F10');
		await expect(app.getByTestId('page-menu')).toBeVisible();
		await app.keyboard.press('Escape');
		await expect.poll(() => focusedTreeId(app)).toBe(d.id);
		await app.keyboard.press('ContextMenu');
		await expect(app.getByTestId('page-menu')).toBeVisible();
		await app.keyboard.press('Tab'); // Tab closes the menu
		await expect(app.getByTestId('page-menu')).toHaveCount(0);
	});

	test('Rename: inline, Enter saves (server + sidebar), Escape cancels, blur saves', async ({ app }) => {
		const tag = uniq('ren');
		const a = await mk(app, `${tag}-old`);
		const b = await mk(app, `${tag}-other`);
		await go(app, '/');
		await openMenu(app, a.id);
		await app.getByTestId('menu-rename').click();
		const input = rowFor(app, a.id).getByTestId('rename-input');
		await expect(input).toBeFocused();
		await expect(input).toHaveValue(`${tag}-old`);
		await input.fill(`${tag}-new`);
		await app.keyboard.press('Enter');
		await expect(input).toHaveCount(0);
		await expect(rowFor(app, a.id)).toContainText(`${tag}-new`);
		await expect.poll(async () => (await getPage(app, a.id)).title).toBe(`${tag}-new`);
		await expect.poll(() => focusedTreeId(app)).toBe(a.id); // focus is back on the row

		// Escape throws the edit away
		await openMenu(app, a.id);
		await app.getByTestId('menu-rename').click();
		await rowFor(app, a.id).getByTestId('rename-input').fill('discarded');
		await app.keyboard.press('Escape');
		await expect(rowFor(app, a.id)).toContainText(`${tag}-new`);
		expect((await getPage(app, a.id)).title).toBe(`${tag}-new`);

		// F2 renames the focused row; clicking away saves
		await treeitem(app, b.id).focus();
		await app.keyboard.press('F2');
		await rowFor(app, b.id).getByTestId('rename-input').fill(`${tag}-blur`);
		await app.getByTestId('trash-link').click();
		await expect.poll(async () => (await getPage(app, b.id)).title).toBe(`${tag}-blur`);
		await reload(app);
		await expect(rowFor(app, b.id)).toContainText(`${tag}-blur`);
	});

	test('renaming the page that is open also updates its heading (and survives its own autosave)', async ({ app }) => {
		const tag = uniq('renopen');
		const a = await mk(app, `${tag}-old`);
		await go(app, `/p/${a.id}`);
		await expect(app.getByTestId('title')).toHaveValue(`${tag}-old`);
		await treeitem(app, a.id).focus();
		await app.keyboard.press('F2');
		await rowFor(app, a.id).getByTestId('rename-input').fill(`${tag}-new`);
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('title')).toHaveValue(`${tag}-new`);
		await expect(app.getByTestId('save-state')).toHaveText('Saved');
		await expect.poll(async () => (await getPage(app, a.id)).title).toBe(`${tag}-new`);
		await reload(app);
		await expect(app.getByTestId('title')).toHaveValue(`${tag}-new`);
		await expect(rowFor(app, a.id)).toContainText(`${tag}-new`);
	});

	test('Add sub-page creates a child, opens it, and shows it in the tree', async ({ app }) => {
		const tag = uniq('sub');
		const a = await mk(app, `${tag}-A`);
		await go(app, '/');
		await openMenu(app, a.id);
		await app.getByTestId('menu-add-subpage').click();
		await expect(app).toHaveURL(/\/p\/[0-9a-f-]{36}$/);
		const childId = app.url().split('/p/')[1]!;
		expect(childId).not.toBe(a.id);
		expect(await parentOf(app, childId)).toBe(a.id);
		await expect(rowFor(app, childId)).toBeVisible();
		await expect(treeitem(app, a.id)).toHaveAttribute('aria-expanded', 'true');
	});

	test('Duplicate adds a copy right after the original (with its sub-pages) and leaves the original open', async ({ app }) => {
		const tag = uniq('dupui');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const b = await mk(app, `${tag}-B`);
		await go(app, `/p/${b.id}`);
		await expect(rowFor(app, a.id)).toBeVisible();
		await openMenu(app, a.id);
		await app.getByTestId('menu-duplicate').click();
		await expect(app.getByTestId('page-menu')).toHaveCount(0);
		await expect(app).toHaveURL(new RegExp(`/p/${b.id}$`)); // still where we were

		const copyRow = app.getByTestId('tree-item').filter({ hasText: `${tag}-A (copy)` });
		await expect(copyRow).toHaveCount(1);
		const copyId = (await copyRow.getAttribute('data-page-id'))!;
		// order on screen: A, A (copy), B
		await expect.poll(() => screenOrder(app, [a.id, copyId, b.id])).toEqual([a.id, copyId, b.id]);
		await expect.poll(() => focusedTreeId(app)).toBe(copyId);
		// server: the copy has its own copy of the sub-page
		const copyKids = await kidsOf(copyId);
		expect(copyKids.map((k) => k.title)).toEqual([`${tag}-A1`]);
		expect(copyKids[0]!.id).not.toBe(a1.id);
		expect((await kidsOf(a.id)).map((k) => k.id)).toEqual([a1.id]);
	});

	test('Favorite / Unfavorite toggles the star, the Favorites list and the server', async ({ app }) => {
		const tag = uniq('fav');
		const a = await mk(app, `${tag}-A`);
		await go(app, '/');
		await openMenu(app, a.id);
		await expect(app.getByTestId('menu-favorite')).toHaveText('Favorite');
		await app.getByTestId('menu-favorite').click();
		await expect.poll(async () => (await getPage(app, a.id)) as unknown as { favorite: boolean }).toMatchObject({ favorite: true });
		await expect(rowFor(app, a.id).getByTestId('page-menu-button')).toBeFocused(); // focus returned to what opened the menu
		// The Favorites section lists six and keeps the rest behind "More" (a new favorite goes last), so look there too.
		if (await app.getByTestId('favorites-more').count()) {
			await app.getByTestId('favorites-more').click();
			await expect(app.getByTestId('favorite-more-link').filter({ hasText: `${tag}-A` })).toHaveCount(1);
			await app.keyboard.press('Escape');
		} else await expect(app.getByTestId('favorite-link').filter({ hasText: `${tag}-A` })).toHaveCount(1);
		await openMenu(app, a.id);
		await expect(app.getByTestId('menu-favorite')).toHaveText('Unfavorite');
		await app.getByTestId('menu-favorite').click();
		await expect(app.getByTestId('favorite-link').filter({ hasText: `${tag}-A` })).toHaveCount(0);
		await expect.poll(async () => (await getPage(app, a.id)) as unknown as { favorite: boolean }).toMatchObject({ favorite: false });
	});

	test('Move to trash removes the page (and sub-pages) from the tree and puts it in the trash', async ({ app }) => {
		const tag = uniq('trashui');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const b = await mk(app, `${tag}-B`);
		await go(app, '/');
		await rowFor(app, b.id).scrollIntoViewIfNeeded();
		await openMenu(app, a.id);
		await app.getByTestId('menu-trash').click();
		await expect(rowFor(app, a.id)).toHaveCount(0);
		await expect(rowFor(app, a1.id)).toHaveCount(0);
		await expect.poll(async () => (await getPage(app, a.id)).trashed_at).not.toBeNull();
		expect((await getPage(app, a1.id)).trashed_at).not.toBeNull();
		await expect(rowFor(app, b.id)).toBeVisible();
		await app.getByTestId('trash-link').click();
		await expect(app.getByTestId('trash-list').getByRole('listitem').filter({ hasText: `${tag}-A` })).toHaveCount(1);
	});

	test('a failing action shows a message in the sidebar and re-syncs the tree', async ({ app }) => {
		const tag = uniq('err');
		const a = await mk(app, `${tag}-A`);
		await go(app, '/');
		await expect(rowFor(app, a.id)).toBeVisible();
		await app.request.delete(`/api/pages/${a.id}`); // trashed in another tab: renaming it is refused (409)
		await openMenu(app, a.id);
		await app.getByTestId('menu-rename').click();
		await rowFor(app, a.id).getByTestId('rename-input').fill('too late');
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('tree-notice')).toBeVisible();
		await expect(rowFor(app, a.id)).toHaveCount(0); // the tree caught up with the server
	});
});

// ------------------------------------------------------------------------------------------------ tree semantics & keyboard

const openState = (app: PwPage, id: string) => app.evaluate((key) => localStorage.getItem(key), `flow:open:${id}`);

test.describe('tree: roles, keyboard, expand state', () => {
	test('is a WAI-ARIA tree: roles, levels, aria-expanded, one tab stop, arrow / Home / End / Enter navigation', async ({ app }) => {
		const tag = uniq('kb');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const a11 = await mk(app, `${tag}-A11`, a1.id);
		const a2 = await mk(app, `${tag}-A2`, a.id);
		const b = await mk(app, `${tag}-B`);
		const c = await mk(app, `${tag}-C`);
		await go(app, '/');
		await expect(rowFor(app, c.id)).toBeVisible();

		await expect(app.getByRole('tree')).toHaveCount(1);
		await expect(app.getByRole('tree')).toHaveAccessibleName('Page tree');
		const item = (id: string) => treeitem(app, id);
		// parents say whether they are open; leaves say nothing; levels and positions are exposed
		await expect(item(a.id)).toHaveAttribute('aria-expanded', 'false');
		await expect(item(b.id)).not.toHaveAttribute('aria-expanded', /.*/);
		await expect(item(a.id)).toHaveAttribute('aria-level', '1');
		await expect(item(a.id)).toHaveAccessibleName(`${tag}-A`);
		await expect(app.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1); // roving tabindex: exactly one tab stop

		await item(a.id).focus();
		await app.keyboard.press('ArrowRight'); // opens
		await expect(item(a.id)).toHaveAttribute('aria-expanded', 'true');
		await expect(item(a.id).getByRole('group').first()).toBeVisible();
		await expect(item(a1.id)).toHaveAttribute('aria-level', '2');
		expect(await focusedTreeId(app)).toBe(a.id);
		await app.keyboard.press('ArrowRight'); // into the first child
		expect(await focusedTreeId(app)).toBe(a1.id);
		await app.keyboard.press('ArrowDown'); // A1 is closed, so the next row is A2
		expect(await focusedTreeId(app)).toBe(a2.id);
		await app.keyboard.press('ArrowUp');
		expect(await focusedTreeId(app)).toBe(a1.id);
		await app.keyboard.press('ArrowRight'); // open A1
		await expect(item(a1.id)).toHaveAttribute('aria-expanded', 'true');
		await app.keyboard.press('ArrowRight');
		expect(await focusedTreeId(app)).toBe(a11.id);
		await app.keyboard.press('ArrowRight'); // a leaf: nothing happens
		expect(await focusedTreeId(app)).toBe(a11.id);
		await app.keyboard.press('ArrowLeft'); // leaf -> its parent
		expect(await focusedTreeId(app)).toBe(a1.id);
		await app.keyboard.press('ArrowLeft'); // open parent -> closes
		await expect(item(a1.id)).toHaveAttribute('aria-expanded', 'false');
		await app.keyboard.press('ArrowLeft'); // closed -> its parent
		expect(await focusedTreeId(app)).toBe(a.id);
		await app.keyboard.press('ArrowLeft'); // closes A
		await expect(item(a.id)).toHaveAttribute('aria-expanded', 'false');
		await expect(rowFor(app, a1.id)).toHaveCount(0);
		// exactly one tab stop follows the focus
		await expect(app.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1);
		await expect(item(a.id)).toHaveAttribute('tabindex', '0');

		// Home / End: first and last row on screen
		const isFocused = (which: 'first' | 'last') =>
			app.evaluate((w) => {
				const items = [...document.querySelectorAll('[role="treeitem"]')];
				return document.activeElement === (w === 'first' ? items[0] : items[items.length - 1]);
			}, which);
		await app.keyboard.press('End');
		await expect.poll(() => isFocused('last')).toBe(true);
		await app.keyboard.press('Home');
		await expect.poll(() => isFocused('first')).toBe(true);

		// Enter opens the page; the row is marked as the current one
		await item(b.id).focus();
		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${b.id}$`));
		await expect(item(b.id)).toHaveAttribute('aria-selected', 'true');
		await expect(rowFor(app, b.id).getByRole('link')).toHaveAttribute('aria-current', 'page');
		await item(c.id).focus();
		await app.keyboard.press(' ');
		await expect(app).toHaveURL(new RegExp(`/p/${c.id}$`));

		// typing in the rename box is not mistaken for tree navigation (arrows move the caret, not the focus)
		await item(c.id).focus();
		await app.keyboard.press('F2');
		const input = rowFor(app, c.id).getByTestId('rename-input');
		await input.fill('abc');
		await app.keyboard.press('ArrowLeft');
		await app.keyboard.press('ArrowDown');
		await expect(input).toBeFocused();
		await app.keyboard.press('Escape');

		// Tab leaves the tree after the row's "…" button (the roving item is the only stop)
		await item(c.id).focus();
		await app.keyboard.press('Tab'); // "…"
		await app.keyboard.press('Tab'); // out of the tree
		expect(await app.evaluate(() => !!document.activeElement?.closest('[role="tree"]'))).toBe(false);
	});

	test('expand/collapse is remembered per page across reloads', async ({ app }) => {
		const tag = uniq('open');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const b = await mk(app, `${tag}-B`);
		const b1 = await mk(app, `${tag}-B1`, b.id);
		await go(app, '/');
		await expect(rowFor(app, b1.id)).toHaveCount(0); // closed by default
		await rowFor(app, a.id).getByTestId('tree-toggle').click();
		await expect(rowFor(app, a1.id)).toBeVisible();
		expect(await openState(app, a.id)).toBe('1');
		await reload(app);
		await expect(rowFor(app, a1.id)).toBeVisible(); // still open
		await expect(rowFor(app, b1.id)).toHaveCount(0); // B was never opened
		await rowFor(app, a.id).getByTestId('tree-toggle').click();
		await expect(rowFor(app, a1.id)).toHaveCount(0);
		expect(await openState(app, a.id)).toBe('0');
		await reload(app);
		await expect(rowFor(app, a.id)).toBeVisible();
		await expect(rowFor(app, a1.id)).toHaveCount(0); // and still closed
		await expect(treeitem(app, a.id)).toHaveAttribute('aria-expanded', 'false');
	});

	test('the open page is revealed: its ancestors are expanded, even if they were collapsed; a manual collapse sticks', async ({ app }) => {
		const tag = uniq('reveal');
		const a = await mk(app, `${tag}-A`);
		const a1 = await mk(app, `${tag}-A1`, a.id);
		const a11 = await mk(app, `${tag}-A11`, a1.id);
		// opening the deep page directly (nothing stored): the path to it is open and it is marked current
		await go(app, `/p/${a11.id}`);
		await expect(rowFor(app, a11.id)).toBeVisible();
		await expect(treeitem(app, a.id)).toHaveAttribute('aria-expanded', 'true');
		await expect(treeitem(app, a1.id)).toHaveAttribute('aria-expanded', 'true');
		await expect(treeitem(app, a11.id)).toHaveAttribute('aria-selected', 'true');

		// collapse the parent by hand while staying on the page: it stays collapsed
		await rowFor(app, a.id).getByTestId('tree-toggle').click();
		await expect(rowFor(app, a11.id)).toHaveCount(0);
		await app.waitForTimeout(500);
		await expect(rowFor(app, a11.id)).toHaveCount(0);
		expect(await openState(app, a.id)).toBe('0');

		// opening that page again (full load) reveals it again
		await go(app, `/p/${a11.id}`);
		await expect(rowFor(app, a11.id)).toBeVisible();
		expect(await openState(app, a.id)).toBe('1');
	});
});

test.describe('sidebar links and phone layout', () => {
	test('has a Settings link next to Trash', async ({ app }) => {
		await go(app, '/');
		const link = app.getByTestId('settings-link');
		await expect(link).toBeVisible();
		await expect(link).toHaveAttribute('href', '/settings');
		await expect(link).toHaveText(/Settings/);
		const [trash, settings] = [await app.getByTestId('trash-link').boundingBox(), await link.boundingBox()];
		expect(settings!.y).toBeGreaterThan(trash!.y);
		expect(settings!.y - trash!.y).toBeLessThan(80);
	});

	test('on a phone: the sidebar menu shows the tree, Settings, the actions menu and the move picker, all inside the screen', async ({ app }) => {
		const tag = uniq('phone');
		const a = await mk(app, `${tag}-A`);
		const b = await mk(app, `${tag}-B`);
		await app.setViewportSize({ width: 375, height: 812 });
		await go(app, '/');
		await app.getByRole('button', { name: 'Open menu' }).click();
		const visible = (testid: string) => app.locator(`[data-testid="${testid}"]:visible`);
		await expect(visible('settings-link')).toHaveCount(1);
		const sb = (await visible('settings-link').boundingBox())!;
		expect(sb.x + sb.width).toBeLessThanOrEqual(375);
		const row = app.locator(`[data-testid="tree-item"][data-page-id="${b.id}"]:visible`);
		await row.scrollIntoViewIfNeeded();
		await row.click({ button: 'right' });
		const menu = visible('page-menu');
		await expect(menu).toBeVisible();
		let box = (await menu.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		expect(box.y + box.height).toBeLessThanOrEqual(812);
		await visible('menu-move').click();
		const dialog = visible('move-dialog');
		await expect(dialog).toBeVisible();
		box = (await dialog.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		await visible('move-search').fill(`${tag}-A`);
		await visible('move-option').first().click();
		await expect.poll(() => parentOf(app, b.id)).toBe(a.id);
		// the sidebar is still the phone overlay, and the page is not left in a half-open state
		await expect(visible('move-dialog')).toHaveCount(0);
		await expect(visible('page-menu')).toHaveCount(0);
	});
});

// ------------------------------------------------------------------------------------------------ readable in both colour schemes

/** Text of the matching visible elements must be >= 4.5:1 against what is painted behind it (inputs: see contrast.ts). */
async function textContrast(page: PwPage, selector: string, scheme: 'dark' | 'light') {
	return page.evaluate(
		({ selector, scheme }) => {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 1;
			const g = canvas.getContext('2d', { willReadFrequently: true })!;
			const paint = (css: string) => {
				g.fillStyle = css;
				g.fillRect(0, 0, 1, 1);
			};
			const px = () => g.getImageData(0, 0, 1, 1).data;
			const lum = (p: Uint8ClampedArray) => {
				const [r, gg, b] = [p[0]!, p[1]!, p[2]!].map((v) => {
					const c = v / 255;
					return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!;
			};
			const bad: string[] = [];
			let checked = 0;
			for (const el of document.querySelectorAll<HTMLElement>(selector)) {
				if (!el.checkVisibility() || el.getAttribute('aria-disabled') === 'true') continue;
				const chain: Element[] = [];
				for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
				paint(scheme === 'dark' ? '#0a0a0a' : '#ffffff');
				for (const n of chain) {
					const bg = getComputedStyle(n).backgroundColor;
					if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') paint(bg);
				}
				const back = new Uint8ClampedArray(px());
				paint(getComputedStyle(el).color);
				const front = new Uint8ClampedArray(px());
				const [hi, lo] = [lum(front), lum(back)].sort((x, y) => y - x);
				const ratio = (hi! + 0.05) / (lo! + 0.05);
				checked++;
				if (ratio < 4.5) bad.push(`${(el.textContent ?? '').trim().slice(0, 30)}: ${ratio.toFixed(2)}:1`);
			}
			return { checked, bad };
		},
		{ selector, scheme }
	);
}

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`tree menus and picker are readable (${scheme})`, () => {
		test.use({ colorScheme: scheme });

		test('actions menu, rename box and move picker', async ({ app }) => {
			const tag = uniq(`contrast-${scheme}`);
			const a = await mk(app, `${tag}-A`);
			const a1 = await mk(app, `${tag}-A1`, a.id);
			await go(app, '/');
			await expect(rowFor(app, a.id)).toBeVisible();

			await openMenu(app, a.id);
			let r = await textContrast(app, '[role="menuitem"]', scheme);
			expect(r.checked).toBe(6);
			expect(r.bad, 'menu items').toEqual([]);

			await app.getByTestId('menu-rename').click();
			await expect(rowFor(app, a.id).getByTestId('rename-input')).toBeFocused();
			const inputs = await lowContrast(app, scheme);
			expect(inputs.checked).toBeGreaterThanOrEqual(1); // the check really looked at the rename box
			await expectReadable(app, scheme);
			await app.keyboard.press('Escape');

			await rowFor(app, a.id).getByTestId('tree-toggle').click();
			await openMenu(app, a1.id);
			await app.getByTestId('menu-move').click();
			await expect(app.getByTestId('move-dialog')).toBeVisible();
			await app.getByTestId('move-search').fill(tag);
			await expect(app.getByTestId('move-option')).toHaveCount(1); // A (A1 itself is excluded; "Top level" does not match)
			await expect(app.getByTestId('move-empty')).toHaveCount(0);
			expect((await lowContrast(app, scheme)).checked).toBeGreaterThanOrEqual(1);
			await expectReadable(app, scheme);
			r = await textContrast(app, '[data-testid="move-option"], [data-testid="move-dialog"] div', scheme);
			expect(r.checked).toBeGreaterThan(1);
			expect(r.bad, 'picker text').toEqual([]);
			await app.getByTestId('move-search').fill('');
			r = await textContrast(app, '[data-testid="move-option"]', scheme);
			expect(r.bad, 'picker options').toEqual([]);
			// the colour scheme really is the one under test
			const bg = await app.evaluate(() => getComputedStyle(document.body).backgroundColor);
			expect(bg === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme);
		});
	});
}
