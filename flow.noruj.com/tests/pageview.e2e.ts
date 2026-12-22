import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { request, type APIRequestContext, type Page } from '@playwright/test';
import { expectReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { BASE, ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';

// Page view: version history, page options (appearance settings), breadcrumbs, outline, header polish, emoji picker,
// cover presets and the lazily loaded editor. API tests first, browser tests below.

const UUID = /\/p\/([0-9a-f-]{36})$/;
const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };
const p = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const h = (level: number, t: string) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: t }] });
const doc = (...content: object[]) => ({ type: 'doc', content });
/** Lets a test shorten the 5-minute snapshot interval; the server honours it only in local dev (see the PATCH route). */
const EVERY_SAVE = { 'x-flow-snapshot-interval-ms': '0' };

// Direct (read-only) access to the local D1 file, for what the API deliberately cannot show: rows after a cascade.
function localDb() {
	const dir = '.cloudflare/state/v3/d1/miniflare-D1DatabaseObject';
	const file = readdirSync(dir).find((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite');
	if (!file) throw new Error('local D1 file not found');
	return new DatabaseSync(`${dir}/${file}`, { readOnly: true });
}
const countRows = (table: 'page_versions' | 'page_settings', pageId: string): number => {
	const db = localDb();
	try {
		return (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE page_id = ?`).get(pageId) as { n: number }).n;
	} finally {
		db.close();
	}
};

type Summary = { id: string; page_id: string; title: string; created_at: number; size: number; reason: string; preview: string };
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

async function newPage(ctx: APIRequestContext, data: object = { kind: 'doc' }) {
	const r = await ctx.post('/api/pages', { data });
	expect(r.status(), await r.text()).toBe(201);
	return (await r.json()) as { id: string; title: string; content: unknown };
}
async function save(ctx: APIRequestContext, id: string, data: object, headers: Record<string, string> = {}) {
	const r = await ctx.patch(`/api/pages/${id}`, { data, headers });
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
}
async function versions(ctx: APIRequestContext, id: string): Promise<Summary[]> {
	const r = await ctx.get(`/api/pages/${id}/versions`);
	expect(r.status(), await r.text()).toBe(200);
	return (await r.json()).versions;
}
async function version(ctx: APIRequestContext, id: string, versionId: string) {
	const r = await ctx.get(`/api/pages/${id}/versions/${versionId}`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json() as Promise<Summary & { content: unknown }>;
}

/** Wait until the server (not just the UI) holds the expected state. */
async function serverHas<T>(page: Page, path: string, pick: (json: any) => T, expected: (v: T) => boolean) {
	let last: unknown;
	await expect
		.poll(
			async () => {
				last = pick(await (await page.request.get(path)).json());
				return expected(last as T);
			},
			{ timeout: 10_000, message: `server state at ${path}` }
		)
		.toBe(true)
		.catch((e) => {
			throw new Error(`${e.message}\nlast seen: ${JSON.stringify(last)}`);
		});
}

// ================================================================================================== API: versions

test.describe('version history API', () => {
	test('a save keeps what it overwrites: never for a blank page, at most once per interval, never twice the same', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('hist') });
		const A = doc(h(1, 'Alpha heading'), p('first words'));
		const B = doc(h(1, 'Beta heading'), p('second words'));
		const C = doc(p('third words'));
		const D = doc(p('fourth words'));

		await save(me, page.id, { content: A }); // overwrites a blank page with a title only: nothing worth keeping
		expect(await versions(me, page.id)).toEqual([]);

		await save(me, page.id, { content: B }); // overwrites A: first snapshot
		let list = await versions(me, page.id);
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ page_id: page.id, reason: 'auto', preview: 'Alpha heading', title: page.title });
		expect(list[0]!.size).toBe(Buffer.byteLength(JSON.stringify(A)));
		expect(list[0]).not.toHaveProperty('content'); // listing stays light
		expect((await version(me, page.id, list[0]!.id)).content).toEqual(A);

		await save(me, page.id, { content: C }); // within the 5 minute interval: no new snapshot
		expect(await versions(me, page.id)).toHaveLength(1);

		await save(me, page.id, { content: D }, EVERY_SAVE); // interval elapsed (test override): C is kept
		list = await versions(me, page.id);
		expect(list).toHaveLength(2);
		expect((await version(me, page.id, list[0]!.id)).content).toEqual(C);
		expect(list[0]!.preview).toBe('third words');

		await save(me, page.id, { content: D }, EVERY_SAVE); // a save that changes nothing keeps nothing
		await save(me, page.id, { favorite: true }, EVERY_SAVE); // neither does one that touches neither title nor content
		expect(await versions(me, page.id)).toHaveLength(2);

		await save(me, page.id, { title: 'Renamed' }, EVERY_SAVE); // a title change keeps the old title with the content
		list = await versions(me, page.id);
		expect(list).toHaveLength(3);
		expect(list[0]).toMatchObject({ title: page.title, preview: 'fourth words' });
		expect(list.map((v) => v.created_at)).toEqual([...list.map((v) => v.created_at)].sort((a, b) => b - a)); // newest first

	});

	test('the interval override is validated: junk or oversized values fall back to five minutes', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('interval') });
		await save(me, page.id, { content: doc(p('one')) });
		await save(me, page.id, { content: doc(p('two')) }); // first snapshot
		expect(await versions(me, page.id)).toHaveLength(1);
		for (const junk of ['abc', '-1', '1.5', '999999999999', '']) {
			await save(me, page.id, { content: doc(p(`junk ${junk}`)) }, { 'x-flow-snapshot-interval-ms': junk });
		}
		expect(await versions(me, page.id)).toHaveLength(1);
	});

	test('only the newest 30 snapshots are kept', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('prune') });
		for (let i = 0; i <= 34; i++) await save(me, page.id, { content: doc(h(1, `rev ${i}`)) }, EVERY_SAVE);
		const list = await versions(me, page.id);
		expect(list).toHaveLength(30);
		expect(list[0]!.preview).toBe('rev 33'); // the state overwritten by the last save
		expect(list[29]!.preview).toBe('rev 4'); // rev 0-3 were pruned
		expect(countRows('page_versions', page.id)).toBe(30);
	});

	test('manual snapshots: created once, not duplicated, documents only, not in the trash', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('manual') });
		await save(me, page.id, { content: doc(p('hello')) });

		const first = await me.post(`/api/pages/${page.id}/versions`);
		expect(first.status()).toBe(201);
		const a = await first.json();
		expect(a).toMatchObject({ created: true, version: { reason: 'manual', preview: 'hello', page_id: page.id } });

		const again = await me.post(`/api/pages/${page.id}/versions`); // nothing changed
		expect(again.status()).toBe(200);
		expect(await again.json()).toMatchObject({ created: false, version: { id: a.version.id } });
		expect(await versions(me, page.id)).toHaveLength(1);

		await save(me, page.id, { content: doc(p('hello again')) });
		expect((await me.post(`/api/pages/${page.id}/versions`)).status()).toBe(201);
		expect(await versions(me, page.id)).toHaveLength(2);

		const db = await newPage(me, { kind: 'database', title: uniq('db') });
		expect((await me.post(`/api/pages/${db.id}/versions`)).status()).toBe(400);
		expect(await versions(me, db.id)).toEqual([]); // databases have no history, listing is simply empty

		await me.delete(`/api/pages/${page.id}`);
		expect((await me.post(`/api/pages/${page.id}/versions`)).status()).toBe(409);
		expect(await versions(me, page.id)).toHaveLength(2); // the history is still readable while trashed
	});

	test('restore: replaces title and content, snapshots what it replaced first, and can be undone', async () => {
		const tag = uniq('restore').replace(/-/g, '');
		const page = await newPage(me, { kind: 'doc', title: `Original ${tag}` });
		const A = doc(h(1, `Original heading ${tag}`), p('the original text'));
		const B = doc(h(1, 'Changed heading'), p('the changed text'));
		await save(me, page.id, { content: A });
		await save(me, page.id, { content: B, title: 'Changed title' }, EVERY_SAVE); // keeps A + "Original <tag>"
		const [kept] = await versions(me, page.id);
		expect(kept!.title).toBe(`Original ${tag}`);

		const res = await me.post(`/api/pages/${page.id}/versions/${kept!.id}/restore`);
		expect(res.status(), await res.text()).toBe(200);
		const body = await res.json();
		expect(body.page).toMatchObject({ id: page.id, title: `Original ${tag}`, content: A });
		expect(body.snapshot).toMatchObject({ reason: 'restore', title: 'Changed title', preview: 'Changed heading' });
		expect(await (await me.get(`/api/pages/${page.id}`)).json()).toMatchObject({ title: `Original ${tag}`, content: A });
		expect((await version(me, page.id, body.snapshot.id)).content).toEqual(B);

		// The search index follows the restore (it goes through the same update path as a normal save).
		const hits = await (await me.get(`/api/search?q=${tag.toLowerCase()}`)).json();
		expect(hits.map((x: { id: string }) => x.id)).toContain(page.id);
		expect((await (await me.get('/api/search?q=%22the%20changed%20text%22')).json()).map((x: { id: string }) => x.id)).not.toContain(page.id);

		// Undo: restoring the "before restore" snapshot brings the changed state back.
		const undo = await me.post(`/api/pages/${page.id}/versions/${body.snapshot.id}/restore`);
		expect((await undo.json()).page).toMatchObject({ title: 'Changed title', content: B });
		const reasons = (await versions(me, page.id)).map((v) => v.reason);
		expect(reasons.filter((r) => r === 'restore')).toHaveLength(2);

		// Restoring something that is not a version of this page.
		const zero = '00000000-0000-4000-8000-000000000000';
		expect((await me.post(`/api/pages/${page.id}/versions/${zero}/restore`)).status()).toBe(404);
		expect((await me.post(`/api/pages/${page.id}/versions/not-a-uuid/restore`)).status()).toBe(404);
		// A blank current state needs no safety snapshot.
		const blank = await newPage(me, { kind: 'doc', title: uniq('blankrestore') });
		await save(me, blank.id, { content: doc(p('real content')) });
		const manual = await (await me.post(`/api/pages/${blank.id}/versions`)).json();
		await save(me, blank.id, { content: EMPTY, title: '' });
		const r2 = await (await me.post(`/api/pages/${blank.id}/versions/${manual.version.id}/restore`)).json();
		expect(r2.snapshot).toBeNull();
		expect(r2.page.content).toEqual(doc(p('real content')));
	});

	test('a trashed page keeps its history but cannot be restored from; delete forever removes it all', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('cascade') });
		await save(me, page.id, { content: doc(p('one')) });
		await save(me, page.id, { content: doc(p('two')) }, EVERY_SAVE);
		const [v] = await versions(me, page.id);
		await me.put(`/api/pages/${page.id}/settings`, { data: { font: 'serif' } });
		expect(countRows('page_versions', page.id)).toBe(1);
		expect(countRows('page_settings', page.id)).toBe(1);

		await me.delete(`/api/pages/${page.id}`);
		expect((await me.post(`/api/pages/${page.id}/versions/${v!.id}/restore`)).status()).toBe(409);
		expect((await me.put(`/api/pages/${page.id}/settings`, { data: { font: 'mono' } })).status()).toBe(409);
		expect(await versions(me, page.id)).toHaveLength(1);

		await me.post(`/api/pages/${page.id}/restore`); // un-trash: the history is back
		expect(await versions(me, page.id)).toHaveLength(1);
		await me.delete(`/api/pages/${page.id}`);
		expect((await me.delete(`/api/pages/${page.id}?permanent=1`)).status()).toBe(204);
		expect(countRows('page_versions', page.id)).toBe(0); // ON DELETE CASCADE
		expect(countRows('page_settings', page.id)).toBe(0);
		expect((await me.get(`/api/pages/${page.id}/versions`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${page.id}/versions/${v!.id}`)).status()).toBe(404);
	});

	test('a snapshot can be as large as a document (1.5 MB cap) and not larger', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('big') });
		const big = (c: string) => doc(p(c.repeat(1_400_000)));
		await save(me, page.id, { content: big('a') });
		await save(me, page.id, { content: big('b') }, EVERY_SAVE);
		const [v] = await versions(me, page.id);
		expect(v!.size).toBeGreaterThan(1_400_000);
		expect(v!.size).toBeLessThanOrEqual(1_500_000);
		const tooBig = doc(p('x'.repeat(1_600_000)));
		const r = await me.patch(`/api/pages/${page.id}`, { data: { content: tooBig }, headers: EVERY_SAVE });
		expect(r.status()).toBe(413); // the document cap also bounds what a snapshot could ever hold
		expect((await versions(me, page.id)).every((x) => x.size <= 1_500_000)).toBe(true);
	});

	test('malformed ids and anonymous callers', async () => {
		expect((await me.get('/api/pages/nope/versions')).status()).toBe(404);
		expect((await me.post('/api/pages/nope/versions')).status()).toBe(404);
		expect((await me.get('/api/pages/nope/settings')).status()).toBe(404);
		const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
		const id = '00000000-0000-4000-8000-000000000000';
		for (const [method, path] of [
			['get', `/api/pages/${id}/versions`],
			['post', `/api/pages/${id}/versions`],
			['get', `/api/pages/${id}/versions/${id}`],
			['post', `/api/pages/${id}/versions/${id}/restore`],
			['get', `/api/pages/${id}/settings`],
			['put', `/api/pages/${id}/settings`]
		] as const) {
			expect((await anon[method](path)).status(), `${method} ${path}`).toBe(401);
		}
		await anon.dispose();
	});
});

// ================================================================================================== API: settings

test.describe('page settings API', () => {
	test('defaults, partial merge, persistence', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('settings') });
		const defaults = { fullWidth: false, smallText: false, font: 'sans', coverPreset: null, locked: false };
		expect(await (await me.get(`/api/pages/${page.id}/settings`)).json()).toEqual(defaults);

		let r = await me.put(`/api/pages/${page.id}/settings`, { data: { fullWidth: true, font: 'serif' } });
		expect(r.status(), await r.text()).toBe(200);
		expect(await r.json()).toEqual({ ...defaults, fullWidth: true, font: 'serif' });

		r = await me.put(`/api/pages/${page.id}/settings`, { data: { smallText: true, coverPreset: 'ocean' } }); // other keys survive
		expect(await r.json()).toEqual({ fullWidth: true, smallText: true, font: 'serif', coverPreset: 'ocean', locked: false });

		r = await me.put(`/api/pages/${page.id}/settings`, { data: { coverPreset: null, fullWidth: false } });
		expect(await r.json()).toEqual({ fullWidth: false, smallText: true, font: 'serif', coverPreset: null, locked: false });
		expect(await (await me.get(`/api/pages/${page.id}/settings`)).json()).toEqual({ fullWidth: false, smallText: true, font: 'serif', coverPreset: null, locked: false });
		expect(countRows('page_settings', page.id)).toBe(1); // one row per page, updated in place

		const db = await newPage(me, { kind: 'database', title: uniq('dbsettings') });
		expect((await me.put(`/api/pages/${db.id}/settings`, { data: { fullWidth: true } })).status()).toBe(200); // databases too
	});

	test('unknown keys, wrong types and unknown values are rejected and change nothing', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('badsettings') });
		await me.put(`/api/pages/${page.id}/settings`, { data: { font: 'mono' } });
		const bad = [
			{ theme: 'dark' },
			{ font: 'comic-sans' },
			{ font: '<script>alert(1)</script>' },
			{ fullWidth: 'true' },
			{ smallText: 1 },
			{ coverPreset: 'neon' },
			{ coverPreset: 5 },
			{ font: 'serif', extra: true },
			[],
			'font=serif'
		];
		for (const data of bad) {
			const r = await me.put(`/api/pages/${page.id}/settings`, { data: data as never });
			expect(r.status(), JSON.stringify(data)).toBe(400);
		}
		const malformed = await me.put(`/api/pages/${page.id}/settings`, { headers: { 'content-type': 'application/json' }, data: '{nope' });
		expect(malformed.status()).toBe(400);
		expect(await (await me.get(`/api/pages/${page.id}/settings`)).json()).toMatchObject({ font: 'mono', fullWidth: false });
	});
});

// ================================================================================================== API: isolation

test.describe('tenant isolation of versions and settings', () => {
	test('another user gets 404 for everything and changes nothing', async () => {
		const mine = await newPage(me, { kind: 'doc', title: uniq('secret') });
		await save(me, mine.id, { content: doc(p('private words')) });
		await save(me, mine.id, { content: doc(p('more private words')) }, EVERY_SAVE);
		const [v] = await versions(me, mine.id);
		await me.put(`/api/pages/${mine.id}/settings`, { data: { font: 'mono' } });

		const theirs = await newPage(other, { kind: 'doc', title: uniq('theirs') });
		await save(other, theirs.id, { content: doc(p('their words')) });
		await save(other, theirs.id, { content: doc(p('their other words')) }, EVERY_SAVE);
		const [theirV] = await versions(other, theirs.id);

		const zero = '00000000-0000-4000-8000-000000000000';
		const attempts: [string, string, number][] = [
			['get', `/api/pages/${mine.id}/versions`, 404],
			['post', `/api/pages/${mine.id}/versions`, 404],
			['get', `/api/pages/${mine.id}/versions/${v!.id}`, 404],
			['post', `/api/pages/${mine.id}/versions/${v!.id}/restore`, 404],
			['get', `/api/pages/${mine.id}/settings`, 404],
			// my version id through THEIR page, and a version of theirs through mine
			['get', `/api/pages/${theirs.id}/versions/${v!.id}`, 404],
			['post', `/api/pages/${theirs.id}/versions/${v!.id}/restore`, 404],
			['get', `/api/pages/${mine.id}/versions/${theirV!.id}`, 404],
			['get', `/api/pages/${theirs.id}/versions/${zero}`, 404]
		];
		for (const [method, path, status] of attempts) {
			const r = await other[method as 'get' | 'post'](path);
			expect(r.status(), `${method} ${path}`).toBe(status);
			expect(await r.text(), `${method} ${path} must not leak`).not.toContain('private words');
		}
		expect((await other.put(`/api/pages/${mine.id}/settings`, { data: { font: 'serif' } })).status()).toBe(404);
		// A save by the other user (404) must not snapshot my page either.
		expect((await other.patch(`/api/pages/${mine.id}`, { data: { content: doc(p('hijack')) }, headers: EVERY_SAVE })).status()).toBe(404);

		// Nothing of mine changed, and their own page still works for them.
		expect(await versions(me, mine.id)).toHaveLength(1);
		expect((await (await me.get(`/api/pages/${mine.id}/settings`)).json()).font).toBe('mono');
		expect((await me.get(`/api/pages/${mine.id}`).then((r) => r.json())).content).toEqual(doc(p('more private words')));
		expect((await version(other, theirs.id, theirV!.id)).content).toEqual(doc(p('their words')));
	});
});

// ================================================================================================== browser: page menu

const menuButton = (page: Page) => page.getByTestId('page-options-button');
const openMenu = async (page: Page) => {
	await menuButton(page).click();
	const menu = page.getByRole('menu', { name: 'Page options' });
	await expect(menu).toBeVisible();
	return menu;
};

test.describe('page options menu', () => {
	test('full width, small text and font change the layout, persist, and are in the server-rendered page', async ({ app }) => {
		await app.setViewportSize({ width: 1600, height: 900 });
		const created = await newPage(me, { kind: 'doc', title: uniq('Appearance') });
		await save(me, created.id, { content: doc(h(1, 'Look and feel'), p('Some body text.')) });
		await go(app, `/p/${created.id}`);
		const body = app.getByTestId('page-body');
		const editorFont = () => app.locator('.tiptap').evaluate((el) => ({ size: getComputedStyle(el).fontSize, family: getComputedStyle(el).fontFamily }));
		const titleFamily = () => app.getByTestId('title').evaluate((el) => getComputedStyle(el).fontFamily);

		await expect(body).toHaveAttribute('data-width', 'normal');
		await expect(app.locator('.tiptap')).toBeVisible();
		expect((await body.boundingBox())!.width).toBeCloseTo(896, 0); // max-w-4xl
		expect((await editorFont()).size).toBe('16px');
		expect((await editorFont()).family).not.toMatch(/Georgia|monospace/);

		const menu = await openMenu(app);
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Full width' })).toHaveAttribute('aria-checked', 'false');
		await menu.getByRole('menuitemcheckbox', { name: 'Full width' }).click();
		await expect(body).toHaveAttribute('data-width', 'full');
		expect((await body.boundingBox())!.width).toBeGreaterThan(1200);
		await expect(menu).toBeVisible(); // toggles keep the menu open
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Full width' })).toHaveAttribute('aria-checked', 'true');

		await menu.getByRole('menuitemcheckbox', { name: 'Small text' }).click();
		await expect(body).toHaveAttribute('data-text', 'small');
		expect((await editorFont()).size).toBe('14px');

		await menu.getByRole('menuitemradio', { name: 'Serif' }).click();
		await expect(body).toHaveAttribute('data-font', 'serif');
		expect((await editorFont()).family).toMatch(/Georgia/);
		expect(await titleFamily()).toMatch(/Georgia/); // the title follows the font too
		await menu.getByRole('menuitemradio', { name: 'Mono' }).click();
		expect((await editorFont()).family).toMatch(/monospace/);
		await expect(menu.getByRole('menuitemradio', { name: 'Mono' })).toHaveAttribute('aria-checked', 'true');
		await expect(menu.getByRole('menuitemradio', { name: 'Serif' })).toHaveAttribute('aria-checked', 'false');

		await serverHas(app, `/api/pages/${created.id}/settings`, (j) => j, (s) => s.fullWidth === true && s.smallText === true && s.font === 'mono');
		// The first byte of HTML already has the layout (no flash of the default look).
		const html = await (await app.request.get(`/p/${created.id}`)).text();
		expect(html).toContain('data-width="full"');
		expect(html).toContain('data-font="mono"');
		expect(html).toContain('data-text="small"');

		await reload(app);
		await expect(body).toHaveAttribute('data-width', 'full');
		await expect(app.locator('.tiptap')).toBeVisible();
		expect((await editorFont()).size).toBe('14px');
		expect((await editorFont()).family).toMatch(/monospace/);

		// and switch back
		const again = await openMenu(app);
		await again.getByRole('menuitemcheckbox', { name: 'Full width' }).click();
		await again.getByRole('menuitemcheckbox', { name: 'Small text' }).click();
		await again.getByRole('menuitemradio', { name: 'Sans' }).click();
		await serverHas(app, `/api/pages/${created.id}/settings`, (j) => j, (s) => !s.fullWidth && !s.smallText && s.font === 'sans');
		expect((await body.boundingBox())!.width).toBeCloseTo(896, 0);
		expect((await editorFont()).size).toBe('16px');
	});

	test('settings are per page, and a failed save rolls back with a visible error', async ({ app }) => {
		const a = await newPage(me, { kind: 'doc', title: uniq('PageA') });
		const b = await newPage(me, { kind: 'doc', title: uniq('PageB') });
		await go(app, `/p/${a.id}`);
		await (await openMenu(app)).getByRole('menuitemradio', { name: 'Serif' }).click();
		await expect(app.getByTestId('page-body')).toHaveAttribute('data-font', 'serif');
		await serverHas(app, `/api/pages/${a.id}/settings`, (j) => j.font, (f) => f === 'serif');
		await go(app, `/p/${b.id}`);
		await expect(app.getByTestId('page-body')).toHaveAttribute('data-font', 'sans');

		await app.route('**/api/pages/*/settings', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { message: 'boom' } }) : route.continue()));
		await (await openMenu(app)).getByRole('menuitemcheckbox', { name: 'Full width' }).click();
		await expect(app.getByTestId('error')).toHaveText('boom');
		await expect(app.getByTestId('page-body')).toHaveAttribute('data-width', 'normal'); // rolled back
		expect((await (await app.request.get(`/api/pages/${b.id}/settings`)).json()).fullWidth).toBe(false);
	});

	test('keyboard: arrows move between items, Escape closes and returns focus, outside click closes', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('Keys') });
		await go(app, `/p/${created.id}`);
		await menuButton(app).focus();
		await app.keyboard.press('Enter');
		const menu = app.getByRole('menu', { name: 'Page options' });
		await expect(menu).toBeVisible();
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Full width' })).toBeFocused(); // first item gets focus
		await app.keyboard.press('ArrowDown');
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Small text' })).toBeFocused();
		await app.keyboard.press('ArrowUp');
		await app.keyboard.press('ArrowUp'); // wraps to the last item ("Move to trash")
		await expect(menu.getByTestId('menu-trash-page')).toBeFocused();
		await app.keyboard.press('Home');
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Full width' })).toBeFocused();
		await app.keyboard.press('Space'); // activates the focused item
		await expect(app.getByTestId('page-body')).toHaveAttribute('data-width', 'full');
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(menuButton(app)).toBeFocused();

		await menuButton(app).click();
		await expect(menu).toBeVisible();
		await app.getByTestId('title').click(); // outside
		await expect(menu).toHaveCount(0);
		await menuButton(app).click();
		await expect(menu).toBeVisible();
		await app.keyboard.press('Tab'); // Tab leaves the menu and closes it
		await expect(menu).toHaveCount(0);
	});

	test('export links point at the export endpoint for the right format; history only for documents; none when trashed', async ({ app }) => {
		const docPage = await newPage(me, { kind: 'doc', title: uniq('Exp') });
		const dbPage = await newPage(me, { kind: 'database', title: uniq('ExpDb') });

		await go(app, `/p/${docPage.id}`);
		const menu = await openMenu(app);
		const md = menu.getByTestId('export-md');
		await expect(md).toHaveAttribute('href', `/api/pages/${docPage.id}/export?format=md`);
		await expect(md).toHaveAttribute('download', '');
		await expect(menu.getByTestId('export-csv')).toHaveCount(0);
		await expect(menu.getByTestId('open-history')).toBeVisible();

		await go(app, `/p/${dbPage.id}`);
		const dbMenu = await openMenu(app);
		const csv = dbMenu.getByTestId('export-csv');
		await expect(csv).toHaveAttribute('href', `/api/pages/${dbPage.id}/export?format=csv`);
		await expect(csv).toHaveAttribute('download', '');
		await expect(dbMenu.getByTestId('export-md')).toHaveCount(0);
		await expect(dbMenu.getByTestId('open-history')).toHaveCount(0); // databases keep no history
		await dbMenu.getByRole('menuitemcheckbox', { name: 'Full width' }).click(); // but they do have appearance settings
		await serverHas(app, `/api/pages/${dbPage.id}/settings`, (j) => j.fullWidth, (v) => v === true);

		await me.delete(`/api/pages/${docPage.id}`);
		await go(app, `/p/${docPage.id}`);
		await expect(app.getByTestId('trashed-banner')).toBeVisible();
		await expect(menuButton(app)).toHaveCount(0);
	});
});

// ================================================================================================== browser: breadcrumbs

test.describe('breadcrumbs', () => {
	test('show the ancestor chain, each linking to its page; hidden for a top-level page; long chains collapse', async ({ app }) => {
		const t = uniq('bc');
		const root = await newPage(me, { kind: 'doc', title: `Root ${t}`, icon: '📚' } as never);
		const a = await newPage(me, { kind: 'doc', title: `A ${t}`, parent_id: root.id } as never);
		const b = await newPage(me, { kind: 'doc', title: `B ${t}`, parent_id: a.id } as never);
		const c = await newPage(me, { kind: 'doc', title: `C ${t} ${'long '.repeat(30)}`, parent_id: b.id } as never);
		const d = await newPage(me, { kind: 'doc', title: `D ${t}`, parent_id: c.id } as never);

		await go(app, `/p/${root.id}`);
		await expect(app.getByTestId('breadcrumbs')).toHaveCount(0); // top level: nothing above the title
		await expect(app.getByTestId('title')).toBeVisible();

		await go(app, `/p/${b.id}`);
		const crumbs = app.getByTestId('breadcrumbs').getByTestId('crumb');
		await expect(crumbs).toHaveText([new RegExp(`^📚\\s*Root ${t}$`), `A ${t}`]);
		await expect(crumbs.nth(0)).toHaveAttribute('href', `/p/${root.id}`);
		await expect(crumbs.nth(1)).toHaveAttribute('href', `/p/${a.id}`);
		await expect(app.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();

		// 4 ancestors: only the nearest three, the rest behind an ellipsis that names them.
		await go(app, `/p/${d.id}`);
		await expect(app.getByTestId('crumb')).toHaveCount(3);
		await expect(app.getByTestId('crumb-more')).toHaveAttribute('title', `Root ${t}`);
		const longCrumb = app.getByTestId('crumb').last();
		await expect(longCrumb).toHaveAttribute('title', new RegExp(`^C ${t}`));
		const trunc = await longCrumb.locator('span.truncate').evaluate((el) => ({ over: el.scrollWidth > el.clientWidth, ellipsis: getComputedStyle(el).textOverflow }));
		expect(trunc).toEqual({ over: true, ellipsis: 'ellipsis' });
		const nav = app.getByTestId('breadcrumbs');
		expect(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // never wider than the page

		// A crumb navigates (client-side) to that page.
		await app.getByTestId('crumb').filter({ hasText: `A ${t}` }).click();
		await expect(app).toHaveURL(new RegExp(`/p/${a.id}$`));
		await expect(app.getByTestId('title')).toHaveValue(`A ${t}`);
		await expect(app.getByTestId('crumb')).toHaveText([new RegExp(`^📚\\s*Root ${t}$`)]);
	});

	test('follow the tree: renaming a parent in the page updates the crumb live', async ({ app }) => {
		const t = uniq('live');
		const parent = await newPage(me, { kind: 'doc', title: `Before ${t}` });
		const child = await newPage(me, { kind: 'doc', title: `Child ${t}`, parent_id: parent.id } as never);
		await go(app, `/p/${parent.id}`);
		await go(app, `/p/${child.id}`);
		await expect(app.getByTestId('crumb')).toHaveText([`Before ${t}`]);
		await app.getByTestId('crumb').click();
		await expect(app.getByTestId('title')).toHaveValue(`Before ${t}`); // now on the parent
		await app.getByTestId('title').fill(`After ${t}`);
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		await app.keyboard.press('Control+k'); // client-side navigation (a history step back could restore a frozen page)
		await app.getByTestId('search-input').fill(`Child ${t}`);
		await expect(app.getByTestId('search-hit')).toHaveCount(1);
		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${child.id}$`));
		await expect(app.getByTestId('crumb')).toHaveText([`After ${t}`]);
	});
});

// ================================================================================================== browser: outline

const filler = (n: number) => Array.from({ length: n }, (_, i) => p(`Filler paragraph number ${i} with enough words to take up a line of the page.`));

test.describe('outline', () => {
	const outlineDoc = doc(h(1, 'Intro heading'), ...filler(25), h(2, 'Middle heading'), ...filler(25), h(3, 'Deep heading'), ...filler(25), p('the end'));

	test('lists H1-H3, click scrolls to the heading and puts the caret in it, it follows typing, collapses and remembers', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('Outline') });
		await save(me, created.id, { content: outlineDoc });
		await go(app, `/p/${created.id}`);
		await expect(app.locator('.tiptap h3')).toBeVisible();

		const outline = app.getByTestId('outline');
		const items = outline.getByTestId('outline-item');
		await expect(items).toHaveText(['Intro heading', 'Middle heading', 'Deep heading']);
		expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-level')))).toEqual(['1', '2', '3']);
		const pads = await items.evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e.parentElement!).paddingLeft)));
		expect(pads[0]).toBeLessThan(pads[1]!); // indented by level
		expect(pads[1]).toBeLessThan(pads[2]!);

		await expect(app.locator('.tiptap h3')).not.toBeInViewport();
		await items.nth(2).click();
		await expect(app.locator('.tiptap h3')).toBeInViewport();
		await expect(app.locator('.tiptap')).toBeFocused();
		const caretIn = () =>
			app.evaluate(() => {
				const n = getSelection()?.anchorNode;
				return ((n?.nodeType === 1 ? (n as Element) : n?.parentElement)?.closest('h3')?.textContent) ?? null;
			});
		expect(await caretIn()).toBe('Deep heading');

		// Typing in the heading goes into the heading and the outline follows (and it is saved).
		await app.keyboard.type('New ');
		await expect(items.nth(2)).toHaveText('New Deep heading');
		await serverHas(app, `/api/pages/${created.id}`, (j) => JSON.stringify(j.content), (s) => s.includes('New Deep heading'));

		// A heading typed with markdown shortcuts appears too, then disappears when removed.
		await app.keyboard.press('Control+End');
		await app.keyboard.press('Enter');
		await app.keyboard.type('# Brand new section');
		await expect(items).toHaveCount(4);
		await expect(items.nth(3)).toHaveText('Brand new section');
		await app.keyboard.press('Shift+Home');
		await app.keyboard.press('Backspace');
		await app.keyboard.press('Backspace');
		await expect(items).toHaveCount(3);

		await items.nth(0).click();
		await expect(app.locator('.tiptap h1')).toBeInViewport();

		// Collapse; the choice survives a reload.
		await outline.getByTestId('outline-toggle').click();
		await expect(outline.getByTestId('outline-toggle')).toHaveAttribute('aria-expanded', 'false');
		await expect(items.first()).toBeHidden();
		await reload(app);
		await expect(app.locator('.tiptap h1')).toBeVisible();
		await expect(app.getByTestId('outline-toggle')).toHaveAttribute('aria-expanded', 'false');
		await app.getByTestId('outline-toggle').click();
		await expect(app.getByTestId('outline-item').first()).toBeVisible();
	});

	test('no headings (or a database) means no outline; H4 is not listed', async ({ app }) => {
		const plain = await newPage(me, { kind: 'doc', title: uniq('Plain') });
		await save(me, plain.id, { content: doc(p('just text'), { type: 'heading', attrs: { level: 4 }, content: [{ type: 'text', text: 'Too deep' }] }) });
		await go(app, `/p/${plain.id}`);
		await expect(app.locator('.tiptap')).toContainText('just text');
		await expect(app.getByTestId('outline')).toHaveCount(0);

		const database = await newPage(me, { kind: 'database', title: uniq('NoOutline') });
		await go(app, `/p/${database.id}`);
		await expect(app.getByTestId('table-view')).toBeVisible();
		await expect(app.getByTestId('outline')).toHaveCount(0);
	});
});

// ================================================================================================== browser: header polish

test.describe('page footer: words, reading time, last edit', () => {
	test('counts words and reading time live, and tells when the page was last edited', async ({ app }) => {
		const words = Array.from({ length: 410 }, (_, i) => `w${i}`).join(' ');
		const created = await newPage(me, { kind: 'doc', title: uniq('Stats') });
		await save(me, created.id, { content: doc(p(words)) });
		await app.clock.install({ time: new Date() });
		await go(app, `/p/${created.id}`);
		await expect(app.locator('.tiptap')).toContainText('w409');
		await expect(app.getByTestId('word-count')).toHaveText('410 words');
		await expect(app.getByTestId('reading-time')).toHaveText('3 min read');
		await expect(app.getByTestId('edited-at')).toHaveText('Edited just now');

		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.type(' plus two');
		await expect(app.getByTestId('word-count')).toHaveText('412 words');
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		await expect(app.getByTestId('edited-at')).toHaveText('Edited just now'); // the save refreshed it

		await app.clock.fastForward('06:00'); // six minutes later the label moves on by itself
		await expect(app.getByTestId('edited-at')).toHaveText(/Edited [56] minutes ago/);
	});

	test('singular and empty pages; databases show only the edit time', async ({ app }) => {
		const one = await newPage(me, { kind: 'doc', title: uniq('One') });
		await save(me, one.id, { content: doc(p('solitary')) });
		await go(app, `/p/${one.id}`);
		await expect(app.getByTestId('word-count')).toHaveText('1 word');
		await expect(app.getByTestId('reading-time')).toHaveText('1 min read');

		const empty = await newPage(me, { kind: 'doc', title: uniq('Empty') });
		await go(app, `/p/${empty.id}`);
		await expect(app.getByTestId('word-count')).toHaveText('0 words');
		await expect(app.getByTestId('reading-time')).toHaveCount(0);

		const database = await newPage(me, { kind: 'database', title: uniq('DbFooter') });
		await go(app, `/p/${database.id}`);
		await expect(app.getByTestId('edited-at')).toContainText('Edited');
		await expect(app.getByTestId('word-count')).toHaveCount(0);
	});
});

// ================================================================================================== browser: history panel

const historyPanel = (page: Page) => page.getByRole('dialog', { name: 'Version history' });
async function openHistory(page: Page) {
	await menuButton(page).click();
	await page.getByTestId('open-history').click();
	const panel = historyPanel(page);
	await expect(panel).toBeVisible();
	await expect(panel.getByTestId('save-version')).toBeEnabled(); // finished loading
	return panel;
}

test.describe('version history panel', () => {
	test('typing keeps a version; preview, save, restore with a confirmation, and undo the restore', async ({ app }) => {
		const tag = uniq('hist').replace(/-/g, '');
		await go(app, '/');
		await app.getByTestId('new-page').first().click();
		await expect(app).toHaveURL(UUID);
		const id = app.url().match(UUID)![1]!;
		await app.getByTestId('title').fill(`History ${tag}`);
		await app.getByTestId('title').press('Enter');
		await expect(app.locator('.tiptap')).toBeFocused();
		await app.keyboard.type('# Alpha plan');
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		await app.keyboard.press('Enter');
		await app.keyboard.type('beta details');
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		// The second save overwrote "# Alpha plan": the server kept it (blank-page saves keep nothing).
		await serverHas(app, `/api/pages/${id}/versions`, (j) => j.versions.map((v: Summary) => v.preview), (v) => v.length === 1 && v[0] === 'Alpha plan');

		const panel = await openHistory(app);
		await expect(panel.getByTestId('version-item')).toHaveCount(1);
		await expect(panel.getByTestId('version-item').first()).toContainText('Alpha plan');
		await expect(panel.getByTestId('version-item').first()).toContainText(/\d+ B/); // size
		await expect(panel.getByTestId('version-item').first()).toContainText(/just now|minute/); // age
		await expect(panel.getByTestId('version-preview-body')).toContainText('Alpha plan'); // newest is selected and previewed
		await expect(panel.getByTestId('version-preview-body')).not.toContainText('beta details');
		await expect(panel.getByTestId('version-title')).toHaveText(`History ${tag}`);

		// Save version: exactly one new, manual version holding the current text; a second click changes nothing.
		await panel.getByTestId('save-version').click();
		await expect(panel.getByTestId('history-notice')).toHaveText('Version saved.');
		await expect(panel.getByTestId('version-item')).toHaveCount(2);
		await expect(panel.getByTestId('version-item').first()).toHaveAttribute('data-reason', 'manual');
		await expect(panel.getByTestId('version-item').first()).toContainText('Saved by you');
		await expect(panel.getByTestId('version-preview-body')).toContainText('beta details');
		await panel.getByTestId('save-version').click();
		await expect(panel.getByTestId('history-notice')).toHaveText('Nothing has changed since the latest version.');
		await expect(panel.getByTestId('version-item')).toHaveCount(2);

		// Pick the older version: Escape on the confirmation cancels and changes nothing.
		await panel.getByTestId('version-item').nth(1).click();
		await expect(panel.getByTestId('version-preview-body')).not.toContainText('beta details');
		const restoreButton = panel.getByTestId('restore-version');
		await restoreButton.click();
		const confirm = app.getByRole('alertdialog', { name: 'Restore this version?' });
		await expect(confirm).toBeVisible();
		await expect(confirm.getByTestId('confirm-ok')).toBeFocused();
		await app.keyboard.press('Escape');
		await expect(confirm).toHaveCount(0);
		await expect(panel).toBeVisible(); // only the confirmation closed
		await expect(restoreButton).toBeFocused();
		expect(JSON.stringify((await (await app.request.get(`/api/pages/${id}`)).json()).content)).toContain('beta details');

		// Confirm: the page goes back, the editor is reloaded, and what was replaced is in the history.
		await restoreButton.click();
		await confirm.getByTestId('confirm-ok').click();
		await expect(panel).toHaveCount(0);
		await expect(app.getByTestId('notice')).toContainText('Version restored');
		await expect(app.locator('.tiptap h1')).toHaveText('Alpha plan');
		await expect(app.locator('.tiptap')).not.toContainText('beta details');
		await expect(menuButton(app)).toBeFocused();
		await serverHas(app, `/api/pages/${id}`, (j) => JSON.stringify(j.content), (s) => s.includes('Alpha plan') && !s.includes('beta details'));
		await expect(app.getByTestId('save-state')).toHaveText('Saved'); // the remounted editor did not trigger a save of its own

		// The page was exactly what the newest version ("Save version") held, so that one already is the undo point.
		const again = await openHistory(app);
		await expect(again.getByTestId('version-item')).toHaveCount(2);
		await expect(again.getByTestId('version-preview-body')).toContainText('beta details'); // newest = the manual one
		await again.getByTestId('close-history').click();

		// Edit some more, then go back to the manual version: now the replaced text is kept as a "before a restore" version.
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.type(' plus extra words');
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		const third = await openHistory(app);
		await expect(third.getByTestId('version-item')).toHaveCount(2); // still inside the 5 minute window: no automatic version
		await third.getByTestId('restore-version').click();
		await app.getByTestId('confirm-ok').click();
		await expect(app.locator('.tiptap')).toContainText('beta details');
		await expect(app.locator('.tiptap')).not.toContainText('extra words');

		const fourth = await openHistory(app);
		await expect(fourth.getByTestId('version-item')).toHaveCount(3);
		const newest = fourth.getByTestId('version-item').first();
		await expect(newest).toHaveAttribute('data-reason', 'restore');
		await expect(newest).toContainText('Before a restore');
		await expect(fourth.getByTestId('version-preview-body')).toContainText('extra words');
		await fourth.getByTestId('restore-version').click(); // undo the restore
		await app.getByTestId('confirm-ok').click();
		await expect(app.locator('.tiptap')).toContainText('plus extra words');

		await reload(app);
		await expect(app.locator('.tiptap')).toContainText('plus extra words');
		await expect(app.getByTestId('title')).toHaveValue(`History ${tag}`);
	});

	test('restoring brings the old title back too', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: 'Old title' });
		await save(me, created.id, { content: doc(p('old body')) });
		await save(me, created.id, { content: doc(p('new body')), title: 'New title' }, EVERY_SAVE);
		await go(app, `/p/${created.id}`);
		await expect(app.getByTestId('title')).toHaveValue('New title');
		const panel = await openHistory(app);
		await expect(panel.getByTestId('version-title')).toHaveText('Old title');
		await panel.getByTestId('restore-version').click();
		await app.getByTestId('confirm-ok').click();
		await expect(app.getByTestId('title')).toHaveValue('Old title');
		await expect(app.locator('.tiptap')).toContainText('old body');
		await expect(app.getByTestId('tree-item').filter({ hasText: 'Old title' }).first()).toBeVisible(); // sidebar follows
		await expect(app).toHaveTitle('Old title');
	});

	test('a hostile version is shown as inert text: no markup, no script, no links, no foreign images', async ({ app }) => {
		const dialogs: string[] = [];
		app.on('dialog', (d) => dialogs.push(d.message()));
		const evil = '<img src=x onerror=alert(1)> <script>alert(2)</script> <b>not bold</b>';
		const hostile = doc(
			h(1, '<u>heading</u>'),
			p(evil),
			{ type: 'paragraph', content: [{ type: 'text', text: 'a link', marks: [{ type: 'link', attrs: { href: 'javascript:alert(3)' } }] }] },
			{ type: 'image', attrs: { src: 'javascript:alert(4)', alt: '" onerror="alert(5)' } },
			{ type: 'image', attrs: { src: 'https://tracker.example/pixel.png', alt: 'pixel' } },
			{ type: 'codeBlock', content: [{ type: 'text', text: '</pre><img src=x onerror=alert(6)>' }] }
		);
		const created = await newPage(me, { kind: 'doc', title: uniq('Hostile') });
		await save(me, created.id, { content: hostile });
		await save(me, created.id, { content: doc(p('safe')) }, EVERY_SAVE); // keeps the hostile one as a version
		const requests: string[] = [];
		app.on('request', (r) => requests.push(r.url()));
		await go(app, `/p/${created.id}`);
		const panel = await openHistory(app);
		const body = panel.getByTestId('version-preview-body');
		await expect(body).toContainText(evil); // shown literally
		await expect(body).toContainText('</pre><img src=x onerror=alert(6)>');
		await expect(body).toContainText('a link');
		expect(await body.locator('img, script, a, b, u, [onerror], [href]').count()).toBe(0);
		await expect(body.locator('p', { hasText: '[image]' })).toHaveCount(2); // both refused images become a placeholder
		await app.waitForTimeout(300);
		expect(requests.filter((u) => /tracker\.example|javascript:/.test(u))).toEqual([]);
		expect(dialogs).toEqual([]);
	});

	test('keyboard: focus stays in the panel, Escape closes it and hands focus back, the backdrop closes it too', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('Focus') });
		await save(me, created.id, { content: doc(p('one')) });
		await save(me, created.id, { content: doc(p('two')) }, EVERY_SAVE);
		await go(app, `/p/${created.id}`);
		const panel = await openHistory(app);
		const inside = () => panel.evaluate((el) => el.contains(document.activeElement));
		for (let i = 0; i < 8; i++) {
			await app.keyboard.press('Tab');
			expect(await inside(), `after Tab ${i + 1}`).toBe(true);
		}
		for (let i = 0; i < 10; i++) {
			await app.keyboard.press('Shift+Tab');
			expect(await inside(), `after Shift+Tab ${i + 1}`).toBe(true);
		}
		await app.keyboard.press('Escape');
		await expect(panel).toHaveCount(0);
		await expect(menuButton(app)).toBeFocused();

		await openHistory(app);
		await app.getByRole('button', { name: 'Close version history' }).click({ position: { x: 5, y: 5 } });
		await expect(historyPanel(app)).toHaveCount(0);
		await openHistory(app);
		await app.getByTestId('close-history').click();
		await expect(historyPanel(app)).toHaveCount(0);
	});

	test('Save version first sends the edit that is still waiting to be autosaved', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('Flush') });
		await save(me, created.id, { content: doc(p('base text')) });
		await go(app, `/p/${created.id}`);
		// Slow content saves down so the debounce cannot be what delivers the edit.
		await app.route('**/api/pages/*', async (route) => {
			if (route.request().method() === 'PATCH') await new Promise((r) => setTimeout(r, 1500));
			await route.continue();
		});
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.type(' typed just now');
		const panel = await openHistory(app);
		await panel.getByTestId('save-version').click();
		await expect(panel.getByTestId('history-notice')).toHaveText('Version saved.', { timeout: 15_000 });
		const [newest] = await versions(me, created.id);
		expect(JSON.stringify((await version(me, created.id, newest!.id)).content)).toContain('typed just now');
		expect(newest!.reason).toBe('manual');
	});

	test('empty history and a failing server are explained, and it fits a phone', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('Empty') });
		await app.setViewportSize({ width: 375, height: 812 });
		await go(app, `/p/${created.id}`);
		const panel = await openHistory(app);
		await expect(panel.getByTestId('no-versions')).toContainText('No versions yet');
		await expect(panel.getByTestId('restore-version')).toHaveCount(0);
		const box = (await panel.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		await expect(panel.getByTestId('save-version')).toBeInViewport();
		await panel.getByTestId('save-version').click(); // nothing to be afraid of: blank page can still be saved by hand
		await expect(panel.getByTestId('version-item')).toHaveCount(1);
		await expect(panel.getByTestId('version-preview-body')).toContainText('This version is empty.');
		await expect(panel.getByTestId('restore-version')).toBeInViewport();

		await app.route('**/api/pages/*/versions', (route) => route.fulfill({ status: 500, json: { message: 'nope' } }));
		await panel.getByTestId('close-history').click();
		await menuButton(app).click();
		await app.getByTestId('open-history').click();
		await expect(historyPanel(app).getByTestId('history-error')).toHaveText('nope');
	});
});

// ================================================================================================== browser: emoji picker

test.describe('emoji picker', () => {
	test('a large searchable set with categories: search by name, pick with mouse or keyboard, remove, persist', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('Emoji') });
		await go(app, `/p/${created.id}`);
		const icon = app.getByTestId('icon-button');
		await expect(icon).toHaveText('📄');

		await icon.click();
		const picker = app.getByTestId('emoji-picker');
		await expect(picker).toBeVisible();
		await expect(app.getByTestId('emoji-search')).toBeFocused();
		expect(await picker.locator('[data-emoji]').count()).toBeGreaterThanOrEqual(200);
		expect(await app.getByTestId('emoji-category').count()).toBeGreaterThanOrEqual(6);

		// Categories scroll the list to their heading.
		const objects = picker.locator('[data-category="Objects"]');
		await expect(objects).not.toBeInViewport();
		await app.getByTestId('emoji-category').filter({ hasText: 'Objects' }).click();
		await expect(objects).toBeInViewport();

		// Search by name, by keyword; nothing found says so; clearing restores the full list.
		await app.getByTestId('emoji-search').fill('rocket');
		await expect(picker.locator('[data-emoji]')).toHaveText(['🚀']);
		await app.getByTestId('emoji-search').fill('PARTY');
		expect(await picker.locator('[data-emoji]').allTextContents()).toEqual(expect.arrayContaining(['🥳', '🎉']));
		await app.getByTestId('emoji-search').fill('zzqx');
		await expect(picker.locator('[data-emoji]')).toHaveCount(0);
		await expect(app.getByTestId('emoji-empty')).toContainText('No emoji match');
		await app.getByTestId('emoji-search').fill('');
		expect(await picker.locator('[data-emoji]').count()).toBeGreaterThanOrEqual(200);

		// Keyboard: type, arrow down into the grid, move with the arrows, Enter picks.
		await app.getByTestId('emoji-search').fill('circle');
		await app.keyboard.press('ArrowDown');
		expect(await app.evaluate(() => (document.activeElement as HTMLElement).dataset.emoji)).toBe('🔴'); // red circle first
		await app.keyboard.press('ArrowRight');
		expect(await app.evaluate(() => (document.activeElement as HTMLElement).dataset.emoji)).toBe('🟠');
		await app.keyboard.press('ArrowLeft');
		await app.keyboard.press('ArrowRight');
		await app.keyboard.press('Enter');
		await expect(picker).toHaveCount(0);
		await expect(icon).toHaveText('🟠');
		await expect(icon).toBeFocused(); // focus came back to the button
		await serverHas(app, `/api/pages/${created.id}`, (j) => j.icon, (v) => v === '🟠');
		await expect(app.getByTestId('tree-item').filter({ hasText: created.title })).toContainText('🟠');

		// Enter in the search box picks the first match.
		await icon.click();
		await app.getByTestId('emoji-search').fill('rocket');
		await app.keyboard.press('Enter');
		await expect(icon).toHaveText('🚀');

		// A symbol that needs the emoji variation selector is stored with it.
		await icon.click();
		await app.getByTestId('emoji-search').fill('warning');
		await picker.locator('[data-emoji]').first().click();
		await serverHas(app, `/api/pages/${created.id}`, (j) => j.icon, (v) => v === '⚠\uFE0F');

		await reload(app);
		await expect(icon).toHaveText('⚠\uFE0F');
		await icon.click();
		await app.getByTestId('remove-icon').click();
		await expect(icon).toHaveText('📄');
		await serverHas(app, `/api/pages/${created.id}`, (j) => j.icon, (v) => v === null);
	});

	test('Escape and outside clicks close it without changing anything; Tab stays inside', async ({ app }) => {
		const created = await newPage(me, { kind: 'doc', title: uniq('EmojiEsc'), icon: '📌' } as never);
		await go(app, `/p/${created.id}`);
		const icon = app.getByTestId('icon-button');
		await icon.click();
		await expect(app.getByTestId('emoji-picker')).toBeVisible();
		for (let i = 0; i < 6; i++) {
			await app.keyboard.press('Tab');
			expect(await app.getByTestId('emoji-picker').evaluate((el) => el.contains(document.activeElement))).toBe(true);
		}
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('emoji-picker')).toHaveCount(0);
		await expect(icon).toBeFocused();
		await icon.click();
		await app.getByTestId('title').click();
		await expect(app.getByTestId('emoji-picker')).toHaveCount(0);
		await icon.click();
		await icon.click(); // the button toggles
		await expect(app.getByTestId('emoji-picker')).toHaveCount(0);
		await expect(icon).toHaveText('📌');
		expect((await (await app.request.get(`/api/pages/${created.id}`)).json()).icon).toBe('📌');
	});
});

// ================================================================================================== browser: covers

test.describe('cover presets', () => {
	test('six colour covers work without an upload; an uploaded image replaces the preset and the other way round', async ({ app }) => {
		const external: string[] = [];
		app.on('request', (r) => {
			if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) external.push(r.url());
		});
		const created = await newPage(me, { kind: 'doc', title: uniq('Cover') });
		await go(app, `/p/${created.id}`);
		await expect(app.getByTestId('cover-preset')).toHaveCount(0);
		await expect(app.getByTestId('add-cover')).toHaveText('Add cover');

		await app.getByTestId('add-cover').click();
		const menu = app.getByRole('dialog', { name: 'Choose a cover' });
		await expect(menu).toBeVisible();
		await expect(menu.locator('[data-testid^="cover-preset-"]')).toHaveCount(6);

		await menu.getByTestId('cover-preset-ocean').click();
		const banner = app.getByTestId('cover-preset');
		await expect(banner).toHaveAttribute('data-preset', 'ocean');
		await expect(menu).toHaveCount(0);
		const image = await banner.evaluate((el) => getComputedStyle(el).backgroundImage);
		expect(image).toContain('linear-gradient'); // a real gradient from CSS classes, no image file
		expect((await banner.boundingBox())!.height).toBe(192);
		await expect(app.getByTestId('cover')).toHaveCount(0);
		await expect(app.getByTestId('add-cover')).toHaveText('Change cover');
		await serverHas(app, `/api/pages/${created.id}/settings`, (j) => j.coverPreset, (v) => v === 'ocean');
		expect((await (await app.request.get(`/api/pages/${created.id}`)).json()).cover_key).toBeNull(); // nothing was uploaded

		// Every preset renders with its own colours.
		const seen = new Map<string, string>();
		for (const preset of ['sunset', 'ocean', 'forest', 'lavender', 'rose', 'slate']) {
			await app.getByTestId('add-cover').click();
			await app.getByTestId(`cover-preset-${preset}`).click();
			await expect(banner).toHaveAttribute('data-preset', preset);
			seen.set(preset, await banner.evaluate((el) => `${getComputedStyle(el).backgroundImage}|${getComputedStyle(el).backgroundColor}`));
		}
		expect(new Set(seen.values()).size).toBe(6);
		expect(seen.get('slate')).toMatch(/rgb|oklch|lab/); // solid colours really paint
		expect(seen.get('slate')).not.toMatch(/rgba\(0, 0, 0, 0\)$/);

		// It survives a reload and is in the server-rendered HTML.
		expect(await (await app.request.get(`/p/${created.id}`)).text()).toContain('data-preset="slate"');
		await reload(app);
		await expect(banner).toHaveAttribute('data-preset', 'slate');

		// Upload an image: it replaces the preset (settings cleared too).
		await app.getByTestId('add-cover').click();
		const [chooser] = await Promise.all([app.waitForEvent('filechooser'), app.getByTestId('cover-upload').click()]);
		await chooser.setFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1PX });
		await expect(app.getByTestId('cover')).toBeVisible();
		await expect(app.getByTestId('cover-preset')).toHaveCount(0);
		await serverHas(app, `/api/pages/${created.id}/settings`, (j) => j.coverPreset, (v) => v === null);
		await serverHas(app, `/api/pages/${created.id}`, (j) => !!j.cover_key, (v) => v === true);

		// Choosing a preset replaces the image (cover_key cleared).
		await app.getByTestId('add-cover').click();
		await app.getByTestId('cover-preset-forest').click();
		await expect(app.getByTestId('cover')).toHaveCount(0);
		await expect(app.getByTestId('cover-preset')).toHaveAttribute('data-preset', 'forest');
		await serverHas(app, `/api/pages/${created.id}`, (j) => j.cover_key, (v) => v === null);

		// Remove it; and the menu closes on Escape.
		await app.getByTestId('cover-preset').hover();
		await app.getByRole('button', { name: 'Remove cover' }).click();
		await expect(app.getByTestId('cover-preset')).toHaveCount(0);
		await serverHas(app, `/api/pages/${created.id}/settings`, (j) => j.coverPreset, (v) => v === null);
		await app.getByTestId('add-cover').click();
		await expect(menu).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(app.getByTestId('add-cover')).toBeFocused();

		expect(external).toEqual([]);
	});

	test('presets work on databases and not on a trashed page', async ({ app }) => {
		const database = await newPage(me, { kind: 'database', title: uniq('DbCover') });
		await go(app, `/p/${database.id}`);
		await app.getByTestId('add-cover').click();
		await app.getByTestId('cover-preset-rose').click();
		await expect(app.getByTestId('cover-preset')).toHaveAttribute('data-preset', 'rose');
		await me.delete(`/api/pages/${database.id}`);
		await go(app, `/p/${database.id}`);
		await expect(app.getByTestId('trashed-banner')).toBeVisible();
		await expect(app.getByTestId('cover-preset')).toBeVisible(); // still shown
		await expect(app.getByTestId('add-cover')).toHaveCount(0); // but not editable
		await expect(app.getByTestId('remove-cover')).toHaveCount(0);
	});
});

// ================================================================================================== browser: lazy editor

// Dev: the editor and its libraries are modules with recognisable URLs. Compiled build: hashed chunks, recognised by content.
const isEditorCode = (url: string, body: string) => /Editor\.svelte|@tiptap|prosemirror-/.test(url) || (url.includes('/_app/immutable/') && /ProseMirror/.test(body));

test.describe('lazy-loaded editor', () => {
	test('other routes and databases never fetch the editor; a document does, and works at once', async ({ app }) => {
		const scripts: string[] = [];
		const pending: Promise<void>[] = [];
		app.on('response', (res) => {
			if (res.request().resourceType() !== 'script') return;
			pending.push(
				res
					.text()
					.then((body) => void (isEditorCode(res.url(), body) ? scripts.push(res.url()) : undefined))
					.catch(() => {})
			);
		});
		const editorCode = async () => {
			await app.waitForLoadState('networkidle');
			await Promise.all(pending);
			return scripts.slice();
		};
		const database = await newPage(me, { kind: 'database', title: uniq('LazyDb') });
		const docPage = await newPage(me, { kind: 'doc', title: uniq('LazyDoc') });

		await go(app, '/');
		expect(await editorCode(), 'home page').toEqual([]);
		await go(app, '/trash');
		expect(await editorCode(), 'trash page').toEqual([]);
		await go(app, `/p/${database.id}`);
		await expect(app.getByTestId('table-view')).toBeVisible();
		expect(await editorCode(), 'database page').toEqual([]);
		await expect(app.getByTestId('editor-skeleton')).toHaveCount(0);

		// Client-side navigation to a document pulls the editor in, and it is usable the moment the page is.
		await app.getByTestId('search-open').first().click();
		await app.getByTestId('search-input').fill(docPage.title);
		await expect(app.getByTestId('search-hit')).toHaveCount(1);
		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${docPage.id}$`));
		await app.getByTestId('title').press('Enter'); // the editor exists already: no waiting for it to load
		await expect(app.locator('.tiptap')).toBeFocused(); // (Tiptap moves focus on the next animation frame)
		await app.keyboard.type('typed straight away');
		await expect(app.locator('.tiptap')).toContainText('typed straight away');
		expect((await editorCode()).length, 'document page').toBeGreaterThan(0);
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 }); // autosave flushers are registered
		await serverHas(app, `/api/pages/${docPage.id}`, (j) => JSON.stringify(j.content), (s) => s.includes('typed straight away'));
	});

	test('the server-rendered document page shows a skeleton, not the editor, then the editor takes over', async ({ app }) => {
		const docPage = await newPage(me, { kind: 'doc', title: uniq('Skeleton') });
		const html = await (await app.request.get(`/p/${docPage.id}`)).text();
		expect(html).toContain('data-testid="editor-skeleton"');
		expect(html).not.toContain('data-testid="editor"'); // the real editor is not in the HTML
		await go(app, `/p/${docPage.id}`);
		await expect(app.locator('.tiptap')).toBeVisible();
		await expect(app.getByTestId('editor-skeleton')).toHaveCount(0);
	});

	test('a failed editor download is retried by the page, and offers "Try again" when it keeps failing', async ({ app }) => {
		test.skip(process.env.TARGET === 'build', 'targets the dev server module URL of the editor');
		const docPage = await newPage(me, { kind: 'doc', title: uniq('Retry') });
		let requests = 0;
		await app.route('**/src/lib/components/Editor.svelte*', (route) => (++requests === 1 ? route.abort() : route.continue()));
		await app.goto(`/p/${docPage.id}`); // the first request fails (inside the route load), the page asks again
		await expect(app.locator('.tiptap')).toBeVisible();
		expect(requests).toBeGreaterThanOrEqual(2);

		await app.unroute('**/src/lib/components/Editor.svelte*');
		const second = await newPage(me, { kind: 'doc', title: uniq('RetryHard') });
		let blocked = true;
		await app.route('**/src/lib/components/Editor.svelte*', (route) => (blocked ? route.abort() : route.continue()));
		await app.goto(`/p/${second.id}`);
		await app.locator('html[data-hydrated]').waitFor();
		await expect(app.getByTestId('editor-failed')).toContainText('could not be loaded');
		await expect(app.locator('.tiptap')).toHaveCount(0);
		await expect(app.getByTestId('title')).toBeEnabled(); // the rest of the page still works
		blocked = false;
		await app.getByRole('button', { name: 'Try again' }).click();
		await expect(app.locator('.tiptap')).toBeVisible();
		await expect(app.getByTestId('editor-failed')).toHaveCount(0);
	});

	test('leaving a document right after typing still saves it (flush on navigation)', async ({ app }) => {
		const docPage = await newPage(me, { kind: 'doc', title: uniq('Leave') });
		await go(app, `/p/${docPage.id}`);
		await app.getByTestId('title').press('Enter');
		await expect(app.locator('.tiptap')).toBeFocused();
		await app.keyboard.type('before leaving');
		await app.getByTestId('app-name').click();
		await expect(app).toHaveURL(/localhost:5173\/$/);
		await serverHas(app, `/api/pages/${docPage.id}`, (j) => JSON.stringify(j.content), (s) => s.includes('before leaving'));
	});
});

// ================================================================================================== colour schemes

/** Visible text inside `root` whose contrast against what it is painted on is below 4.5:1 (same method as tests/contrast.ts). */
async function lowTextContrast(page: Page, rootSelector: string, scheme: 'dark' | 'light') {
	return page.evaluate(
		({ rootSelector, scheme }) => {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 1;
			const g = canvas.getContext('2d', { willReadFrequently: true })!;
			const paint = (css: string) => {
				g.fillStyle = css;
				g.fillRect(0, 0, 1, 1);
			};
			const pixel = () => new Uint8ClampedArray(g.getImageData(0, 0, 1, 1).data);
			const lum = (p: Uint8ClampedArray) => {
				const [r, gg, b] = [p[0]!, p[1]!, p[2]!].map((v) => {
					const c = v / 255;
					return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!;
			};
			const ratio = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
				const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
				return (hi! + 0.05) / (lo! + 0.05);
			};
			const background = (el: Element) => {
				const chain: Element[] = [];
				for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
				paint(scheme === 'dark' ? '#121212' : '#ffffff');
				for (const n of chain) {
					const bg = getComputedStyle(n).backgroundColor;
					if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') paint(bg);
				}
				return pixel();
			};
			const root = document.querySelector(rootSelector);
			if (!root) return { checked: 0, bad: [`${rootSelector} not found`] };
			const bad: string[] = [];
			let checked = 0;
			for (const el of [root, ...root.querySelectorAll('*')]) {
				if (!(el instanceof HTMLElement) || !el.checkVisibility() || el.classList.contains('sr-only')) continue;
				const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim() !== '').map((n) => n.textContent!.trim()).join(' ');
				if (!own || /^[\p{Extended_Pictographic}\uFE0F\s]+$/u.test(own)) continue; // emoji glyphs carry their own colours
				const bg = background(el);
				paint(`rgb(${bg[0]} ${bg[1]} ${bg[2]})`);
				paint(getComputedStyle(el).color);
				const r = ratio(pixel(), bg);
				checked++;
				if (r < 4.5) bad.push(`"${own.slice(0, 30)}" ${r.toFixed(2)}:1`);
			}
			return { checked, bad };
		},
		{ rootSelector, scheme }
	);
}
async function expectTextReadable(page: Page, rootSelector: string, scheme: 'dark' | 'light') {
	const { checked, bad } = await lowTextContrast(page, rootSelector, scheme);
	expect(checked, `${rootSelector}: something was checked`).toBeGreaterThan(0);
	expect(bad, `${rootSelector}: unreadable text`).toEqual([]);
}

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('page controls, menus and dialogs are readable', async ({ app }) => {
			const t = uniq('Colours');
			const parent = await newPage(me, { kind: 'doc', title: `Parent ${t}`, icon: '📚' } as never);
			const created = await newPage(me, { kind: 'doc', title: `Colours ${t}`, parent_id: parent.id } as never);
			await save(me, created.id, { content: doc(h(1, 'First heading'), p('Some body text for the page.'), h(2, 'Second heading')) });
			await save(me, created.id, { content: doc(h(1, 'First heading'), p('Edited body text.'), h(2, 'Second heading')) }, EVERY_SAVE);
			await go(app, `/p/${created.id}`);
			await expect(app.locator('.tiptap h2')).toBeVisible();
			const bg = await app.evaluate(() => getComputedStyle(document.body).backgroundColor);
			expect(bg === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme); // really the scheme under test

			// The page chrome itself: breadcrumbs, header buttons, outline, footer.
			await expect(app.getByTestId('breadcrumbs')).toBeVisible();
			await expect(app.getByTestId('outline')).toBeVisible();
			await expect(app.getByTestId('page-stats')).toBeVisible();
			await expectTextReadable(app, '[data-testid=page-body]', scheme);
			await expectReadable(app, scheme);

			// Emoji picker with a typed search (an input) and results.
			await app.getByTestId('icon-button').click();
			await app.getByTestId('emoji-search').fill('heart');
			await expectReadable(app, scheme);
			await expectTextReadable(app, '[data-testid=emoji-picker]', scheme);
			await app.getByTestId('emoji-search').fill('qqqq'); // the empty state too
			await expectTextReadable(app, '[data-testid=emoji-picker]', scheme);
			await app.keyboard.press('Escape');

			// Cover menu, page options menu.
			await app.getByTestId('add-cover').click();
			await expectTextReadable(app, '[data-testid=cover-menu]', scheme);
			await app.keyboard.press('Escape');
			await (await openMenu(app)).getByRole('menuitemcheckbox', { name: 'Small text' }).hover();
			await expectTextReadable(app, '[data-testid=page-options]', scheme);
			await expectReadable(app, scheme);

			// Version history with a preview, then the confirmation on top of it.
			await app.getByTestId('open-history').click();
			const panel = historyPanel(app);
			await expect(panel.getByTestId('version-preview-body')).toContainText('Some body text');
			await expectTextReadable(app, '[data-testid=version-history]', scheme);
			await expectReadable(app, scheme);
			await panel.getByTestId('restore-version').click();
			await expect(app.getByTestId('confirm-dialog')).toBeVisible();
			await expectTextReadable(app, '[data-testid=confirm-dialog]', scheme);
			await app.keyboard.press('Escape');
			await app.keyboard.press('Escape');
			await expect(panel).toHaveCount(0);

			// The trashed banner and a preset cover.
			await app.getByTestId('add-cover').click();
			await app.getByTestId('cover-preset-sunset').click();
			await expect(app.getByTestId('cover-preset')).toBeVisible();
			await app.getByTestId('cover-preset').hover();
			await expectTextReadable(app, '[data-testid=remove-cover]', scheme);
		});
	});
}
