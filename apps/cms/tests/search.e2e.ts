import { expect, test, type APIRequestContext } from '@playwright/test';
import { ME, OTHER, signedIn, uniq } from './helpers';

let me: APIRequestContext;
let other: APIRequestContext;
test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});

type Hit = { type: 'page' | 'row'; id: string; page_id: string; kind: string; title: string; icon: string | null; context: string | null; snippet: string };
const search = async (ctx: APIRequestContext, q: string, extra = ''): Promise<Hit[]> => {
	const r = await ctx.get(`/api/search?q=${encodeURIComponent(q)}${extra}`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const post = async (ctx: APIRequestContext, url: string, data: object) => {
	const r = await ctx.post(url, { data });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
};
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...blocks: object[]) => ({ type: 'doc', content: blocks });

test.describe('search', () => {
	test('finds pages by title and by body text, case-insensitively, with an excerpt in the original case', async () => {
		const tag = uniq('zq').replace(/-/g, '');
		const page = await post(me, '/api/pages', { kind: 'doc', title: `Trip ${tag}` });
		const body = await post(me, '/api/pages', { kind: 'doc', title: 'Untitled notes' });
		await me.patch(`/api/pages/${body.id}`, { data: { content: doc(para('Packing list for Reykjavík'), para(`secret word ${tag}body`)) } });

		const byTitle = await search(me, tag.toUpperCase());
		expect(byTitle.map((h) => h.id)).toContain(page.id);
		expect(byTitle.find((h) => h.id === page.id)).toMatchObject({ type: 'page', kind: 'doc', title: `Trip ${tag}`, page_id: page.id });

		const byBody = await search(me, `${tag}BODY`);
		const hit = byBody.find((h) => h.id === body.id)!;
		expect(hit).toBeTruthy();
		expect(hit.title).toBe('Untitled notes');
		expect(hit.snippet).toContain(`${tag}body`);

		// accents / non-ASCII fold both ways
		expect((await search(me, 'REYKJAVÍK')).map((h) => h.id)).toContain(body.id);
		expect((await search(me, 'reykjavík')).map((h) => h.id)).toContain(body.id);
	});

	test('every word must match (AND), in any order, and words can come from title and body', async () => {
		const a = uniq('alpha').replace(/-/g, '');
		const b = uniq('bravo').replace(/-/g, '');
		const page = await post(me, '/api/pages', { kind: 'doc', title: `Plan ${a}` });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(para(`details about ${b}`)) } });
		expect((await search(me, `${b} ${a}`)).map((h) => h.id)).toContain(page.id);
		expect((await search(me, `${a} ${b} nonexistentword`)).map((h) => h.id)).not.toContain(page.id);
	});

	test('title matches rank above body-only matches', async () => {
		const t = uniq('rank').replace(/-/g, '');
		const bodyOnly = await post(me, '/api/pages', { kind: 'doc', title: 'Meeting notes' });
		await me.patch(`/api/pages/${bodyOnly.id}`, { data: { content: doc(para(`mentions ${t} once`)) } });
		const titled = await post(me, '/api/pages', { kind: 'doc', title: `${t} overview` });
		const ids = (await search(me, t)).map((h) => h.id);
		expect(ids.indexOf(titled.id)).toBeGreaterThanOrEqual(0);
		expect(ids.indexOf(titled.id)).toBeLessThan(ids.indexOf(bodyOnly.id));
	});

	test('the index follows edits: rename, new content, removed content', async () => {
		const first = uniq('before').replace(/-/g, '');
		const second = uniq('after').replace(/-/g, '');
		const page = await post(me, '/api/pages', { kind: 'doc', title: first });
		expect((await search(me, first)).map((h) => h.id)).toContain(page.id);

		await me.patch(`/api/pages/${page.id}`, { data: { title: second } });
		expect((await search(me, first)).map((h) => h.id)).not.toContain(page.id);
		expect((await search(me, second)).map((h) => h.id)).toContain(page.id);

		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(para(`${first}-in-body`)) } });
		expect((await search(me, `${first}-in-body`)).map((h) => h.id)).toContain(page.id);
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(para('empty now')) } });
		expect((await search(me, `${first}-in-body`)).map((h) => h.id)).not.toContain(page.id);
	});

	test('trashed pages disappear from results and come back when restored; deleted ones stay gone', async () => {
		const tag = uniq('bin').replace(/-/g, '');
		const parent = await post(me, '/api/pages', { kind: 'doc', title: `Parent ${tag}` });
		const child = await post(me, '/api/pages', { kind: 'doc', title: `Child ${tag}`, parent_id: parent.id });
		expect((await search(me, tag)).map((h) => h.id).sort()).toEqual([child.id, parent.id].sort());

		expect((await me.delete(`/api/pages/${parent.id}`)).status()).toBe(204);
		expect(await search(me, tag)).toEqual([]);

		expect((await me.post(`/api/pages/${parent.id}/restore`)).status()).toBe(200);
		expect((await search(me, tag)).map((h) => h.id).sort()).toEqual([child.id, parent.id].sort());

		await me.delete(`/api/pages/${parent.id}`);
		expect((await me.delete(`/api/pages/${parent.id}?permanent=1`)).status()).toBe(204);
		expect(await search(me, tag)).toEqual([]);
	});

	test('database rows are searchable, point at their database, and follow edits and deletes', async () => {
		const tag = uniq('task').replace(/-/g, '');
		const database = await post(me, '/api/pages', { kind: 'database', title: `Board ${uniq('b')}`, icon: '🚀' });
		const row = await post(me, `/api/pages/${database.id}/rows`, { props: { title: `Fix ${tag} bug`, status: 'doing' } });

		const hits = await search(me, tag);
		expect(hits).toHaveLength(1);
		expect(hits[0]).toMatchObject({ type: 'row', id: row.id, page_id: database.id, kind: 'database', title: `Fix ${tag} bug`, context: database.title, icon: '🚀' });

		// the option id behind a select is not text people typed: it must not match
		expect(await search(me, 'doing')).not.toContainEqual(expect.objectContaining({ id: row.id }));

		const renamed = uniq('renamed').replace(/-/g, '');
		const upd = await me.patch(`/api/rows/${row.id}`, { data: { props: { title: renamed, due: '2031-05-06' } } });
		expect(upd.status()).toBe(200);
		expect(await search(me, tag)).toEqual([]);
		expect((await search(me, renamed)).map((h) => h.id)).toEqual([row.id]);
		expect((await search(me, '2031-05-06')).map((h) => h.id)).toContain(row.id);

		await me.patch(`/api/rows/${row.id}`, { data: { props: { due: null } } });
		expect((await search(me, '2031-05-06')).map((h) => h.id)).not.toContain(row.id);

		// trashing the database hides its rows; restoring brings them back
		await me.delete(`/api/pages/${database.id}`);
		expect(await search(me, renamed)).toEqual([]);
		await me.post(`/api/pages/${database.id}/restore`);
		expect((await search(me, renamed)).map((h) => h.id)).toEqual([row.id]);

		expect((await me.delete(`/api/rows/${row.id}`)).status()).toBe(204);
		expect(await search(me, renamed)).toEqual([]);
	});

	test('rows keep their search text correct under concurrent edits', async () => {
		const database = await post(me, '/api/pages', { kind: 'database', title: uniq('conc') });
		const schema = structuredClone(database.schema);
		for (const id of ['a', 'b', 'c', 'd']) schema.properties.push({ id, name: id, type: 'text' });
		await me.patch(`/api/pages/${database.id}`, { data: { schema } });
		const row = await post(me, `/api/pages/${database.id}/rows`, {});
		const tags = ['a', 'b', 'c', 'd'].map((k) => `${k}${uniq('v').replace(/-/g, '')}`);
		await Promise.all(['a', 'b', 'c', 'd'].map((k, i) => me.patch(`/api/rows/${row.id}`, { data: { props: { [k]: tags[i] } } })));
		for (const t of tags) expect((await search(me, t)).map((h) => h.id), `search for ${t}`).toEqual([row.id]);
	});

	test('queries are literal text: wildcards, quotes and SQL fragments match nothing special', async () => {
		const page = await post(me, '/api/pages', { kind: 'doc', title: 'plain title' });
		for (const q of ['%', '_', '%%%', "' OR 1=1 --", '"; DROP TABLE pages; --', '*', '\\', 'NEAR(a b)', 'a OR b']) {
			const hits = await search(me, q);
			expect(hits.map((h) => h.id), q).not.toContain(page.id);
		}
		expect((await me.get('/api/pages/' + page.id)).status()).toBe(200); // still there
		const tricky = await post(me, '/api/pages', { kind: 'doc', title: `100% sure_${uniq('lit').replace(/-/g, '')}` });
		expect((await search(me, '100% sure_')).map((h) => h.id)).toContain(tricky.id);
	});

	test('validation: missing, blank and oversized queries; limit is honoured and clamped', async () => {
		expect((await me.get('/api/search')).status()).toBe(400);
		expect((await me.get('/api/search?q=')).status()).toBe(400);
		expect((await me.get('/api/search?q=%20%20')).status()).toBe(400);
		expect((await me.get(`/api/search?q=${'x'.repeat(201)}`)).status()).toBe(400);

		const tag = uniq('many').replace(/-/g, '');
		for (let i = 0; i < 4; i++) await post(me, '/api/pages', { kind: 'doc', title: `${tag} ${i}` });
		expect(await search(me, tag, '&limit=2')).toHaveLength(2);
		expect((await search(me, tag, '&limit=-5')).length).toBeGreaterThan(0);
		expect((await search(me, tag, '&limit=abc')).length).toBe(4);
		expect((await search(me, tag, '&limit=100000')).length).toBe(4);
	});

	test('another user can neither find nor learn about my pages or rows', async () => {
		const tag = uniq('private').replace(/-/g, '');
		const page = await post(me, '/api/pages', { kind: 'doc', title: `Secret ${tag}` });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(para(`body ${tag}`)) } });
		const database = await post(me, '/api/pages', { kind: 'database', title: 'Mine' });
		await post(me, `/api/pages/${database.id}/rows`, { props: { title: `row ${tag}` } });

		expect((await search(me, tag)).length).toBe(2);
		expect(await search(other, tag)).toEqual([]);
		// ...and the other user's own content stays theirs
		const theirs = await post(other, '/api/pages', { kind: 'doc', title: `Theirs ${tag}` });
		expect((await search(other, tag)).map((h) => h.id)).toEqual([theirs.id]);
		expect((await search(me, tag)).map((h) => h.id)).not.toContain(theirs.id);
	});

	test('requires a session', async () => {
		const anon = await (await import('./helpers')).anonymous();
		const r = await anon.get('/api/search?q=anything');
		expect(r.status()).toBe(401);
	});
});
