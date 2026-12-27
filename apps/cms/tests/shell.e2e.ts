import type { APIRequestContext, Locator, Page as PwPage } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect as baseExpect, go, reload, test } from './fixtures';
import { anonymous, ME, OTHER, signedIn, uniq } from './helpers';

// The shared dev workspace holds thousands of pages and other suites run against it at the same time, so a page create or
// open can take several seconds: this file waits longer than the 5 s / 30 s defaults (it still fails if nothing happens).
const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });

// Navigation / shell: favorites order, recents (opened pages), visits, sidebar chrome, shortcuts, home.
// The workspace is shared with other tests and is never assumed to be empty: every assertion looks at MY pages only.

let me: APIRequestContext;
let other: APIRequestContext;

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});
// Every page a test makes is removed again (trash, then delete forever, one page at a time: the workspace is shared).
const made: { ctx: APIRequestContext; id: string }[] = [];
test.afterAll(async () => {
	test.setTimeout(180_000); // the shared dev workspace can be slow when other suites run at the same time
	for (const { ctx, id } of made) {
		await ctx.delete(`/api/pages/${id}`).catch(() => {});
		await ctx.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	await me.dispose();
	await other.dispose();
});

type P = { id: string; title: string; kind: string; icon: string | null; favorite: boolean; updated_at: number; parent_id: string | null };
type Recent = P & { opened_at: number };

const mkPage = async (title: string, ctx = me, extra: object = {}): Promise<P> => {
	const r = await ctx.post('/api/pages', { data: { kind: 'doc', title, ...extra } });
	expect(r.status(), await r.text()).toBe(201);
	const page = (await r.json()) as P;
	made.push({ ctx, id: page.id });
	return page;
};
const star = async (id: string, favorite = true, ctx = me) => {
	const r = await ctx.patch(`/api/pages/${id}`, { data: { favorite } });
	expect(r.status(), await r.text()).toBe(200);
};
const favorites = async (ctx = me): Promise<P[]> => {
	const r = await ctx.get('/api/favorites');
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
/** Titles of MY favorites (the given pages only), in the order the server lists them. */
const favOrder = async (mine: P[], ctx = me) => {
	const ids = new Set(mine.map((p) => p.id));
	return (await favorites(ctx)).filter((p) => ids.has(p.id)).map((p) => p.title);
};
const putOrder = (ids: string[], ctx = me, data: unknown = { ids }) => ctx.put('/api/favorites/order', { data });
const visit = async (id: string, ctx = me) => {
	const r = await ctx.post(`/api/pages/${id}/visit`);
	expect(r.status(), await r.text()).toBe(200);
	return ((await r.json()) as { opened_at: number | null }).opened_at;
};
const recents = async (ctx = me, limit = 50): Promise<Recent[]> => {
	const r = await ctx.get(`/api/recents?limit=${limit}`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const recentTitles = async (mine: P[], ctx = me) => {
	const ids = new Set(mine.map((p) => p.id));
	return (await recents(ctx)).filter((p) => ids.has(p.id)).map((p) => p.title);
};

test.describe('favorites order API', () => {
	test('new favorites append; PUT re-orders; unfavorite drops out and re-favoriting appends; trash keeps the place', async () => {
		const t = uniq('fav');
		const [a, b, c, d] = [await mkPage(`${t}-a`), await mkPage(`${t}-b`), await mkPage(`${t}-c`), await mkPage(`${t}-d`)];
		const mine = [a, b, c, d];
		expect(await favOrder(mine)).toEqual([]);
		for (const p of [c, a, d, b]) {
			await star(p.id);
			expect(await favorites()).toEqual(expect.arrayContaining([expect.objectContaining({ id: p.id, favorite: true })])); // the list is read after each, so the order is "when first seen"
		}
		expect(await favOrder(mine)).toEqual([c.title, a.title, d.title, b.title]); // appended in the order they were favorited

		let r = await putOrder([d.id, b.id]);
		expect(r.status(), await r.text()).toBe(200);
		const returned = ((await r.json()) as P[]).filter((p) => mine.some((m) => m.id === p.id)).map((p) => p.title);
		expect(returned).toEqual([d.title, b.title, c.title, a.title]); // the rest follow in their old order
		expect(await favOrder(mine)).toEqual(returned); // and it is what a fresh GET says

		r = await putOrder([a.id, b.id, c.id, d.id]);
		expect(r.status()).toBe(200);
		expect(await favOrder(mine)).toEqual([a.title, b.title, c.title, d.title]);

		await star(b.id, false);
		expect(await favOrder(mine)).toEqual([a.title, c.title, d.title]);
		await star(b.id, true);
		expect(await favOrder(mine)).toEqual([a.title, c.title, d.title, b.title]); // re-favoriting appends, it does not remember

		expect((await me.delete(`/api/pages/${c.id}`)).status()).toBe(204);
		expect(await favOrder(mine)).toEqual([a.title, d.title, b.title]); // trashed pages are not listed
		expect((await me.post(`/api/pages/${c.id}/restore`)).status()).toBe(200);
		expect(await favOrder(mine)).toEqual([a.title, c.title, d.title, b.title]); // ...and come back where they were

		const listed = (await favorites()).find((p) => p.id === a.id)!;
		expect(listed).toMatchObject({ id: a.id, kind: 'doc', favorite: true, parent_id: null });
		expect(listed).not.toHaveProperty('content');
	});

	test('rejects bad input and leaves the order alone', async () => {
		const t = uniq('favbad');
		const [a, b] = [await mkPage(`${t}-a`), await mkPage(`${t}-b`)];
		await star(a.id);
		await star(b.id);
		const plain = await mkPage(`${t}-plain`);
		const before = await favOrder([a, b]);
		expect((await putOrder([], me, { ids: [a.id, a.id] })).status()).toBe(400); // duplicates
		expect((await putOrder([], me, { ids: ['nope'] })).status()).toBe(400); // not a uuid
		expect((await putOrder([], me, { ids: 'x' })).status()).toBe(400);
		expect((await putOrder([], me, { ids: [], extra: 1 })).status()).toBe(400); // strict
		expect((await putOrder([], me, {})).status()).toBe(400);
		expect((await me.put('/api/favorites/order', { data: 'not json', headers: { 'content-type': 'application/json' } })).status()).toBe(400);
		expect((await putOrder([crypto.randomUUID()])).status()).toBe(404); // unknown page
		expect((await putOrder([plain.id])).status()).toBe(404); // a page that is not a favorite
		expect((await putOrder([b.id, plain.id])).status()).toBe(404); // one bad id rejects the whole request
		expect(await favOrder([a, b])).toEqual(before);
		expect((await putOrder([])).status()).toBe(200); // an empty list changes nothing
		expect(await favOrder([a, b])).toEqual(before);
		expect((await me.get('/api/favorites/order')).status()).toBe(405);
	});

	test('database pages can be favorites too', async () => {
		const t = uniq('favdb');
		const db = await me.post('/api/pages', { data: { kind: 'database', title: `${t}-db` } });
		const page = (await db.json()) as P;
		made.push({ ctx: me, id: page.id });
		await star(page.id);
		expect((await favorites()).find((p) => p.id === page.id)).toMatchObject({ kind: 'database', title: `${t}-db` });
	});
});

test.describe('recents (opened pages) API', () => {
	test('visits order the list newest first; revisiting moves a page up; editing does not', async () => {
		const t = uniq('rec');
		const [a, b, c] = [await mkPage(`${t}-a`), await mkPage(`${t}-b`), await mkPage(`${t}-c`)];
		const mine = [a, b, c];
		expect(await recentTitles(mine)).toEqual([]); // creating a page is not opening it
		const stamps = [await visit(a.id), await visit(b.id), await visit(c.id)];
		expect(stamps.every((s) => typeof s === 'number')).toBe(true);
		expect(stamps[0]!).toBeLessThan(stamps[1]!);
		expect(stamps[1]!).toBeLessThan(stamps[2]!);
		expect(await recentTitles(mine)).toEqual([c.title, b.title, a.title]);

		await visit(a.id);
		await visit(a.id); // twice: still one entry
		expect(await recentTitles(mine)).toEqual([a.title, c.title, b.title]);

		const edit = await me.patch(`/api/pages/${b.id}`, { data: { title: `${t}-b2` } }); // editing is not opening
		expect(edit.status()).toBe(200);
		expect(await recentTitles(mine)).toEqual([a.title, c.title, `${t}-b2`]);
		const row = (await recents()).find((p) => p.id === b.id)!;
		expect(row).toMatchObject({ id: b.id, kind: 'doc', title: `${t}-b2`, icon: null, favorite: false });
		expect(row).not.toHaveProperty('content');
		expect(typeof row.opened_at).toBe('number');
	});

	test('limit: default 10, 1..50, anything else is a 400', async () => {
		const t = uniq('lim');
		const pages = [await mkPage(`${t}-1`), await mkPage(`${t}-2`), await mkPage(`${t}-3`)];
		for (const p of pages) await visit(p.id);
		const r = await me.get('/api/recents');
		expect(r.status()).toBe(200);
		expect(((await r.json()) as Recent[]).length).toBeLessThanOrEqual(10);
		const one = await recents(me, 1);
		expect(one.map((p) => p.title)).toEqual([`${t}-3`]);
		const two = await recents(me, 2);
		expect(two.map((p) => p.title)).toEqual([`${t}-3`, `${t}-2`]);
		for (const bad of ['0', '51', '-1', 'abc', '1.5', '']) expect((await me.get(`/api/recents?limit=${bad}`)).status(), `limit=${bad}`).toBe(400);
		expect((await me.get('/api/recents?limit=50')).status()).toBe(200);
	});

	test('trashed pages leave the list and are not recorded; restoring brings them back', async () => {
		const t = uniq('rectr');
		const [a, b] = [await mkPage(`${t}-a`), await mkPage(`${t}-b`)];
		await visit(a.id);
		await visit(b.id);
		expect(await recentTitles([a, b])).toEqual([b.title, a.title]);
		expect((await me.delete(`/api/pages/${b.id}`)).status()).toBe(204);
		expect(await recentTitles([a, b])).toEqual([a.title]);
		expect(await visit(b.id)).toBeNull(); // opening a trashed page records nothing
		expect(await recentTitles([a, b])).toEqual([a.title]);
		expect((await me.post(`/api/pages/${b.id}/restore`)).status()).toBe(200);
		expect(await recentTitles([a, b])).toEqual([b.title, a.title]); // its old visit is still there

		const child = await mkPage(`${t}-child`, me, { parent_id: a.id });
		await visit(child.id);
		expect((await me.delete(`/api/pages/${a.id}`)).status()).toBe(204); // the subtree goes with it
		expect(await recentTitles([a, b, child])).toEqual([b.title]);
		expect((await me.delete(`/api/pages/${a.id}?permanent=1`)).status()).toBe(204); // gone for good: no dangling visit rows
		expect((await recents()).some((p) => p.id === a.id || p.id === child.id)).toBe(false);
	});

	test('visit validation: unknown or malformed ids are 404', async () => {
		expect((await me.post(`/api/pages/${crypto.randomUUID()}/visit`)).status()).toBe(404);
		expect((await me.post('/api/pages/not-a-uuid/visit')).status()).toBe(404);
		expect((await me.get(`/api/pages/${crypto.randomUUID()}/visit`)).status()).toBe(405);
	});
});

test.describe('navigation API: authentication and tenant isolation', () => {
	test('anonymous callers get 401 everywhere', async () => {
		const anon = await anonymous();
		const id = crypto.randomUUID();
		expect((await anon.get('/api/favorites')).status()).toBe(401);
		expect((await anon.put('/api/favorites/order', { data: { ids: [] } })).status()).toBe(401);
		expect((await anon.get('/api/recents')).status()).toBe(401);
		expect((await anon.post(`/api/pages/${id}/visit`)).status()).toBe(401);
		await anon.dispose();
	});

	test('a second user never sees, orders or visits my pages (and I never touch theirs)', async () => {
		const t = uniq('iso');
		const mineA = await mkPage(`${t}-mine-a`);
		const mineB = await mkPage(`${t}-mine-b`);
		const theirs = await mkPage(`${t}-theirs`, other);
		await star(mineA.id);
		await star(mineB.id);
		await star(theirs.id, true, other);
		await visit(mineA.id);
		await visit(theirs.id, other);

		// reading
		expect((await favorites(other)).map((p) => p.title)).toContain(`${t}-theirs`);
		expect((await favorites(other)).map((p) => p.title)).not.toContain(`${t}-mine-a`);
		expect((await favorites()).map((p) => p.title)).not.toContain(`${t}-theirs`);
		expect((await recents(other)).map((p) => p.title)).toEqual(expect.arrayContaining([`${t}-theirs`]));
		expect((await recents(other)).map((p) => p.title)).not.toContain(`${t}-mine-a`);
		expect((await recents()).map((p) => p.title)).not.toContain(`${t}-theirs`);

		// writing: 404 and no effect
		const mineBefore = await favOrder([mineA, mineB]);
		const theirBefore = (await favorites(other)).map((p) => p.id);
		expect((await putOrder([theirs.id])).status()).toBe(404);
		expect((await putOrder([mineA.id, theirs.id])).status()).toBe(404);
		expect((await putOrder([mineA.id], other)).status()).toBe(404);
		expect((await me.post(`/api/pages/${theirs.id}/visit`)).status()).toBe(404);
		expect((await other.post(`/api/pages/${mineA.id}/visit`)).status()).toBe(404);
		expect(await favOrder([mineA, mineB])).toEqual(mineBefore);
		expect((await favorites(other)).map((p) => p.id)).toEqual(theirBefore);
		expect((await recents()).map((p) => p.title)).not.toContain(`${t}-theirs`);
		expect((await recents(other)).map((p) => p.title)).not.toContain(`${t}-mine-a`);

		// each user orders their own list independently
		expect((await putOrder([mineB.id, mineA.id])).status()).toBe(200);
		expect(await favOrder([mineA, mineB])).toEqual([mineB.title, mineA.title]);
		expect((await favorites(other)).map((p) => p.id)).toEqual(theirBefore);
	});
});

// ------------------------------------------------------------------------------------------------ browser: sidebar chrome

const pane = (app: PwPage) => app.getByTestId('sidebar-pane');
const widthOf = async (loc: Locator) => Math.round((await loc.boundingBox())!.width);
const stored = (app: PwPage, key: string) => app.evaluate((k) => localStorage.getItem(k), key);
/** The server-rendered HTML of `/` for this browser's cookies: what the very first paint shows, before any script runs. */
const ssrHome = async (app: PwPage) => (await app.request.get('/')).text();
const paneTag = (html: string) => /<div[^>]*data-testid="sidebar-pane"[^>]*>/.exec(html)?.[0] ?? null;

async function dragHandle(app: PwPage, toX: number) {
	const box = (await app.getByTestId('sidebar-resizer').boundingBox())!;
	const y = box.y + box.height / 2;
	await app.mouse.move(box.x + box.width / 2, y);
	await app.mouse.down();
	await app.mouse.move(toX, y, { steps: 6 });
	await app.mouse.up();
}

test.describe('resizable and collapsible sidebar', () => {
	test('drag the edge: 220..480 px, kept across a reload, and the server renders it before any script runs', async ({ app }) => {
		await go(app, '/');
		await expect(pane(app)).toBeVisible();
		expect(await widthOf(pane(app))).toBe(256); // the default
		const handle = app.getByTestId('sidebar-resizer');
		await expect(handle).toHaveAttribute('role', 'separator');
		await expect(handle).toHaveAttribute('aria-orientation', 'vertical');
		await expect(handle).toHaveAttribute('aria-valuemin', '220');
		await expect(handle).toHaveAttribute('aria-valuemax', '480');
		await expect(handle).toHaveAttribute('aria-valuenow', '256');

		await dragHandle(app, 356);
		await expect.poll(() => widthOf(pane(app))).toBe(356);
		await expect(handle).toHaveAttribute('aria-valuenow', '356');
		expect(await stored(app, 'flow:sidebar:width')).toBe('356');
		const mainBox = (await app.locator('main').boundingBox())!;
		expect(Math.round(mainBox.x)).toBe(356); // the content follows the edge

		await dragHandle(app, 1000); // far past the limit
		await expect.poll(() => widthOf(pane(app))).toBe(480);
		await dragHandle(app, 10);
		await expect.poll(() => widthOf(pane(app))).toBe(220);
		await dragHandle(app, 333);
		await expect.poll(() => widthOf(pane(app))).toBe(333);

		// the server already knows the width (a cookie mirrors localStorage), so the first paint has it: no jump after hydration
		expect(paneTag(await ssrHome(app))).toContain('width: 333px');
		await reload(app);
		expect(await widthOf(pane(app))).toBe(333);
		expect(await stored(app, 'flow:sidebar:width')).toBe('333');

		// without the cookie, localStorage still restores it once the app is up
		await app.context().clearCookies({ name: 'flow_sidebar' });
		expect(paneTag(await ssrHome(app))).toContain('width: 256px');
		await reload(app);
		await expect.poll(() => widthOf(pane(app))).toBe(333);
		expect(paneTag(await ssrHome(app))).toContain('width: 333px'); // and the cookie is written again
	});

	test('the separator works from the keyboard: arrows, Shift, Home, End, double click', async ({ app }) => {
		await go(app, '/');
		const handle = app.getByTestId('sidebar-resizer');
		await handle.focus();
		await expect(handle).toBeFocused();
		await app.keyboard.press('ArrowRight');
		await expect(handle).toHaveAttribute('aria-valuenow', '272');
		await app.keyboard.press('ArrowRight');
		await expect(handle).toHaveAttribute('aria-valuenow', '288');
		await app.keyboard.press('ArrowLeft');
		await expect(handle).toHaveAttribute('aria-valuenow', '272');
		await app.keyboard.press('Shift+ArrowRight');
		await expect(handle).toHaveAttribute('aria-valuenow', '336');
		await app.keyboard.press('Shift+ArrowLeft'); // 272
		await app.keyboard.press('Shift+ArrowLeft'); // 208 would be too narrow: stops at the minimum
		await expect(handle).toHaveAttribute('aria-valuenow', '220');
		await app.keyboard.press('ArrowLeft');
		await expect(handle).toHaveAttribute('aria-valuenow', '220');
		await app.keyboard.press('End');
		await expect(handle).toHaveAttribute('aria-valuenow', '480');
		expect(await widthOf(pane(app))).toBe(480);
		await app.keyboard.press('ArrowRight');
		await expect(handle).toHaveAttribute('aria-valuenow', '480');
		await app.keyboard.press('Home');
		await expect(handle).toHaveAttribute('aria-valuenow', '220');
		expect(await widthOf(pane(app))).toBe(220);
		expect(await stored(app, 'flow:sidebar:width')).toBe('220');
		await app.keyboard.press('Tab'); // it is a normal tab stop: focus moves on, and nothing else changed
		await expect(handle).not.toBeFocused();

		await handle.dblclick();
		await expect(handle).toHaveAttribute('aria-valuenow', '256');
		expect(await widthOf(pane(app))).toBe(256);

		await expect(handle).toBeFocused(); // clicking the separator focuses it, so the arrows work right after
		await app.keyboard.press('ArrowRight');
		await expect(handle).toHaveAttribute('aria-valuenow', '272');
		await reload(app);
		await expect(app.getByTestId('sidebar-resizer')).toHaveAttribute('aria-valuenow', '272');
		await app.getByTestId('sidebar-resizer').focus();
		await app.keyboard.press('ArrowLeft');
	});

	test('the narrow sidebar still fits its contents; the page keeps room at the widest', async ({ app }) => {
		await go(app, '/');
		await app.getByTestId('sidebar-resizer').focus();
		await app.keyboard.press('Home');
		const aside = pane(app).locator('aside');
		const scroll = await aside.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
		expect(scroll.sw).toBeLessThanOrEqual(scroll.cw); // no horizontal overflow at 220
		for (const id of ['new-page', 'new-database', 'search-open', 'templates-link', 'trash-link', 'settings-link', 'shortcuts-open', 'sign-out']) {
			const box = (await pane(app).getByTestId(id).boundingBox())!;
			expect(box.x + box.width, id).toBeLessThanOrEqual(221);
		}
		await app.setViewportSize({ width: 800, height: 700 });
		await app.keyboard.press('End');
		expect(await widthOf(pane(app))).toBeLessThanOrEqual(400); // never more than half of a small window
		await app.setViewportSize({ width: 1280, height: 720 });
	});

	test('collapse to a rail and back; Ctrl+\\ does the same; the choice survives a reload and is in the server HTML', async ({ app }) => {
		await go(app, '/');
		await expect(app.getByTestId('sidebar-rail')).toHaveCount(0);
		const button = app.getByTestId('sidebar-collapse');
		await expect(button).toBeVisible();
		await expect(button).toHaveAccessibleName('Collapse sidebar');
		await button.click();
		await expect(pane(app)).toHaveCount(0);
		await expect(app.getByTestId('sidebar-rail')).toBeVisible();
		await expect(app.getByTestId('sidebar-expand')).toHaveAccessibleName('Expand sidebar');
		expect(await widthOf(app.getByTestId('sidebar-rail'))).toBeLessThan(60);
		expect(await stored(app, 'flow:sidebar:collapsed')).toBe('1');
		await expect(app.getByTestId('greeting')).toBeVisible(); // the page took the room

		const html = await ssrHome(app);
		expect(html).toContain('data-testid="sidebar-rail"');
		expect(paneTag(html)).toBeNull();
		await reload(app);
		await expect(app.getByTestId('sidebar-rail')).toBeVisible();
		await expect(pane(app)).toHaveCount(0);

		// the rail keeps search and "new page"
		await app.getByTestId('rail-search').click();
		await expect(app.getByTestId('search-dialog')).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('rail-search')).toBeFocused();

		await app.getByTestId('sidebar-expand').click();
		await expect(pane(app)).toBeVisible();
		await expect(app.getByTestId('sidebar-rail')).toHaveCount(0);
		expect(await stored(app, 'flow:sidebar:collapsed')).toBe('0');
		expect(paneTag(await ssrHome(app))).not.toBeNull();

		await app.keyboard.press('Control+\\');
		await expect(app.getByTestId('sidebar-rail')).toBeVisible();
		await app.keyboard.press('Control+\\');
		await expect(pane(app)).toBeVisible();
	});

	test('the width is remembered while collapsed, and Ctrl+\\ also works from inside the editor', async ({ app }) => {
		const t = uniq('coll');
		const p = await mkPage(`${t}`);
		await go(app, `/p/${p.id}`);
		await app.getByTestId('sidebar-resizer').focus();
		await app.keyboard.press('Shift+ArrowRight'); // 320
		await expect.poll(() => widthOf(pane(app))).toBe(320);
		await app.locator('.tiptap').click();
		await app.keyboard.type('hello');
		await app.keyboard.press('Control+\\');
		await expect(app.getByTestId('sidebar-rail')).toBeVisible();
		await expect(app.locator('.tiptap')).toContainText('hello'); // nothing typed into the page by the shortcut
		await expect(app.locator('.tiptap')).not.toContainText('\\');
		await app.keyboard.press('Control+\\');
		await expect(pane(app)).toBeVisible();
		expect(await widthOf(pane(app))).toBe(320);
		await app.getByTestId('sidebar-resizer').dblclick(); // default again for the next tests
	});

	test('on a phone the sidebar is still a drawer: no resizer, no collapse button, Ctrl+\\ opens it', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 812 });
		await go(app, '/');
		await expect(pane(app)).toBeHidden();
		await expect(app.getByTestId('sidebar-resizer')).toBeHidden();
		await app.getByRole('button', { name: 'Open menu' }).click();
		const drawer = app.locator('aside:visible');
		await expect(drawer).toHaveCount(1);
		const box = (await drawer.boundingBox())!;
		expect(box.x).toBe(0);
		expect(box.width).toBeLessThanOrEqual(288);
		await expect(drawer.getByTestId('sidebar-collapse')).toHaveCount(0);
		await expect(drawer.getByTestId('sidebar-resizer')).toHaveCount(0);
		await expect(drawer.getByTestId('templates-link')).toBeVisible();
		await app.getByRole('button', { name: 'Close menu' }).click();
		await expect(app.locator('aside:visible')).toHaveCount(0);
		await app.keyboard.press('Control+\\');
		await expect(app.locator('aside:visible')).toHaveCount(1);
		await app.keyboard.press('Control+\\');
		await expect(app.locator('aside:visible')).toHaveCount(0);
		expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
	});

	test('a collapsed desktop sidebar does not take the phone drawer away', async ({ app }) => {
		await go(app, '/');
		await app.getByTestId('sidebar-collapse').click();
		await expect(app.getByTestId('sidebar-rail')).toBeVisible();
		await app.setViewportSize({ width: 375, height: 812 });
		await expect(app.getByTestId('sidebar-rail')).toBeHidden(); // desktop-only
		await app.getByRole('button', { name: 'Open menu' }).click();
		await expect(app.locator('aside:visible')).toHaveCount(1);
		await app.setViewportSize({ width: 1280, height: 720 });
		await app.getByTestId('sidebar-expand').click(); // leave the next tests an open sidebar
		await expect(pane(app)).toBeVisible();
	});
});

// ------------------------------------------------------------------------------------------------ browser: collapse all / expand all

const rowOf = (app: PwPage, id: string) => app.locator(`[data-testid="tree-item"][data-page-id="${id}"]`);
const openFlag = (app: PwPage, id: string) => app.evaluate((k) => localStorage.getItem(`flow:open:${k}`), id);

test.describe('collapse all / expand all', () => {
	test('collapse every branch, keep it across a reload, expand every branch again', async ({ app }) => {
		const t = uniq('ca');
		const top = await mkPage(`${t}-top`);
		const mid = await mkPage(`${t}-mid`, me, { parent_id: top.id });
		const leaf = await mkPage(`${t}-leaf`, me, { parent_id: mid.id });
		const other2 = await mkPage(`${t}-other`);
		const kid2 = await mkPage(`${t}-kid`, me, { parent_id: other2.id });

		await go(app, `/p/${leaf.id}`);
		await expect(rowOf(app, leaf.id)).toBeVisible(); // opening a page reveals it
		const collapse = app.getByRole('button', { name: 'Collapse all pages' });
		const expand = app.getByRole('button', { name: 'Expand all pages' });
		await expect(collapse).toBeEnabled();
		await collapse.click();
		await expect(rowOf(app, leaf.id)).toHaveCount(0);
		await expect(rowOf(app, mid.id)).toHaveCount(0);
		await expect(rowOf(app, kid2.id)).toHaveCount(0);
		await expect(rowOf(app, top.id)).toBeVisible();
		await expect(rowOf(app, top.id)).toHaveAttribute('data-page-id', top.id);
		await expect(app.locator(`[data-tree-id="${top.id}"]`)).toHaveAttribute('aria-expanded', 'false');
		for (const id of [top.id, mid.id, other2.id]) expect(await openFlag(app, id), id).toBe('0'); // the existing per-page storage

		await go(app, '/'); // reload on a page that is not in the branch: the choice sticks
		await expect(rowOf(app, top.id)).toBeVisible();
		await expect(rowOf(app, mid.id)).toHaveCount(0);
		await expect(rowOf(app, kid2.id)).toHaveCount(0);

		await app.getByRole('button', { name: 'Expand all pages' }).click();
		await expect(rowOf(app, leaf.id)).toBeVisible();
		await expect(rowOf(app, mid.id)).toBeVisible();
		await expect(rowOf(app, kid2.id)).toBeVisible();
		for (const id of [top.id, mid.id, other2.id]) expect(await openFlag(app, id), id).toBe('1');
		await reload(app);
		await expect(rowOf(app, leaf.id)).toBeVisible();

		// each branch still opens and closes by itself afterwards
		await rowOf(app, top.id).getByTestId('tree-toggle').click();
		await expect(rowOf(app, mid.id)).toHaveCount(0);
		await expect(rowOf(app, kid2.id)).toBeVisible();
		await expect(expand).toBeVisible();
	});

	test('the buttons are real buttons with names and tooltips, reachable by keyboard', async ({ app }) => {
		const t = uniq('cb');
		const top = await mkPage(t);
		await mkPage(`${t}-kid`, me, { parent_id: top.id }); // something to collapse: the buttons are disabled in a tree without branches
		await go(app, '/');
		const collapse = app.getByTestId('tree-collapse-all');
		await expect(collapse).toBeEnabled();
		await expect(collapse).toHaveAttribute('title', 'Collapse all');
		await expect(app.getByTestId('tree-expand-all')).toHaveAttribute('title', 'Expand all');
		await collapse.focus();
		await expect(collapse).toBeFocused();
		await app.keyboard.press('Enter'); // no throw, no console error, nothing else moves
		await app.keyboard.press('Tab');
		await expect(app.getByTestId('tree-expand-all')).toBeFocused();
	});
});

// ------------------------------------------------------------------------------------------------ browser: favorites

const favItem = (app: PwPage, id: string) => app.locator(`[data-testid="favorite-item"][data-fav-id="${id}"]`);
/** Ids of my favorites in the order the sidebar shows them (those in the visible list only). */
const favOnScreen = (app: PwPage, mine: P[]) =>
	app.getByTestId('favorite-item').evaluateAll(
		(els, ids) => els.map((e) => (e as HTMLElement).dataset.favId!).filter((id) => ids.includes(id)),
		mine.map((p) => p.id)
	);
/** Server order of my favorites, as ids. */
const favIds = async (mine: P[]) => {
	const ids = new Set(mine.map((p) => p.id));
	return (await favorites()).filter((p) => ids.has(p.id)).map((p) => p.id);
};
/** n new favorite pages, put in front of every other favorite so the first six slots of the sidebar are mine. */
async function myFavorites(tag: string, n: number): Promise<P[]> {
	const pages: P[] = [];
	for (let i = 1; i <= n; i++) pages.push(await mkPage(`${tag}-${i}`));
	for (const p of pages) await star(p.id);
	const r = await putOrder(pages.map((p) => p.id));
	expect(r.status(), await r.text()).toBe(200);
	return pages;
}

test.describe('favorites in the sidebar', () => {
	test('drag a favorite to a new place: the order is saved and survives a reload', async ({ app }) => {
		const [a, b, c] = await myFavorites(uniq('fd'), 3);
		const mine = [a!, b!, c!];
		await go(app, '/');
		await expect(favItem(app, c!.id)).toBeVisible();
		expect(await favOnScreen(app, mine)).toEqual([a!.id, b!.id, c!.id]);

		await favItem(app, a!.id).dragTo(favItem(app, c!.id), { targetPosition: { x: 40, y: 22 } }); // bottom half of C: after it
		await expect.poll(() => favIds(mine)).toEqual([b!.id, c!.id, a!.id]);
		expect(await favOnScreen(app, mine)).toEqual([b!.id, c!.id, a!.id]);

		await favItem(app, a!.id).dragTo(favItem(app, b!.id), { targetPosition: { x: 40, y: 3 } }); // top half of B: before it
		await expect.poll(() => favIds(mine)).toEqual([a!.id, b!.id, c!.id]);

		await reload(app);
		await expect(favItem(app, c!.id)).toBeVisible();
		expect(await favOnScreen(app, mine)).toEqual([a!.id, b!.id, c!.id]);
		await expect(app.getByTestId('favorites-notice')).toHaveCount(0);
	});

	test('dropping a favorite on itself, or dragging a page row onto the list, changes nothing', async ({ app }) => {
		const [a, b] = await myFavorites(uniq('fn'), 2);
		await go(app, '/');
		await favItem(app, a!.id).dragTo(favItem(app, a!.id), { targetPosition: { x: 40, y: 22 } });
		expect(await favIds([a!, b!])).toEqual([a!.id, b!.id]);
		const treeRow = app.locator(`[data-testid="tree-item"][data-page-id="${b!.id}"]`);
		await treeRow.scrollIntoViewIfNeeded();
		await treeRow.dragTo(favItem(app, a!.id), { targetPosition: { x: 40, y: 3 } });
		expect(await favIds([a!, b!])).toEqual([a!.id, b!.id]);
		const parent = ((await (await me.get(`/api/pages/${b!.id}`)).json()) as P).parent_id;
		expect(parent).toBeNull(); // and the tree did not move the page either
	});

	test('keyboard: the "…" menu has Move up / Move down, and Alt+Arrow works on the link', async ({ app }) => {
		const [a, b, c] = await myFavorites(uniq('fk'), 3);
		const mine = [a!, b!, c!];
		await go(app, '/');
		await expect(favItem(app, c!.id)).toBeVisible();

		const menuButton = (id: string) => favItem(app, id).getByTestId('favorite-menu-button');
		// open B's menu from the keyboard
		await menuButton(b!.id).focus();
		await app.keyboard.press('Enter');
		const menu = app.getByTestId('favorite-menu');
		await expect(menu).toBeVisible();
		await expect(menu).toHaveAttribute('role', 'menu');
		await expect(menu.getByRole('menuitem')).toHaveText(['Move up', 'Move down', 'Remove from favorites']);
		await expect(app.getByTestId('favorite-move-up')).toBeFocused(); // first item has focus
		await app.keyboard.press('ArrowDown');
		await expect(app.getByTestId('favorite-move-down')).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(menu).toHaveCount(0);
		await expect.poll(() => favIds(mine)).toEqual([a!.id, c!.id, b!.id]);
		expect(await favOnScreen(app, mine)).toEqual([a!.id, c!.id, b!.id]);
		await expect(menuButton(b!.id)).toBeFocused(); // focus follows the moved favorite

		// the same favorite, one step up via Move up
		await app.keyboard.press('Enter');
		await app.keyboard.press('Enter'); // Move up is the first item
		await expect.poll(() => favIds(mine)).toEqual([a!.id, b!.id, c!.id]);
		await expect(menuButton(b!.id)).toBeFocused();

		// Escape closes the menu and gives focus back
		await app.keyboard.press('Enter');
		await expect(menu).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(menuButton(b!.id)).toBeFocused();

		// the first favorite cannot go up
		await menuButton(a!.id).click();
		await expect(app.getByTestId('favorite-move-up')).toBeDisabled();
		await expect(app.getByTestId('favorite-move-down')).toBeEnabled();
		await app.keyboard.press('Escape');

		// Alt+Arrow on the link itself
		const link = (id: string) => favItem(app, id).getByTestId('favorite-link');
		await link(c!.id).focus();
		await app.keyboard.press('Alt+ArrowUp');
		await expect.poll(() => favIds(mine)).toEqual([a!.id, c!.id, b!.id]);
		await expect(link(c!.id)).toBeFocused();
		await app.keyboard.press('Alt+ArrowDown');
		await expect.poll(() => favIds(mine)).toEqual([a!.id, b!.id, c!.id]);
		await expect(link(c!.id)).toBeFocused();
		await reload(app);
		await expect(favItem(app, c!.id)).toBeVisible();
		expect(await favOnScreen(app, mine)).toEqual([a!.id, b!.id, c!.id]);
	});

	test('Remove from favorites takes it out of the list and off the server flag; starring again appends it', async ({ app }) => {
		const [a, b] = await myFavorites(uniq('fr'), 2);
		await go(app, '/');
		await favItem(app, a!.id).getByTestId('favorite-menu-button').click();
		await app.getByTestId('favorite-remove').click();
		await expect(favItem(app, a!.id)).toHaveCount(0);
		await expect(favItem(app, b!.id)).toBeVisible();
		await expect.poll(async () => ((await (await me.get(`/api/pages/${a!.id}`)).json()) as P).favorite).toBe(false);
		await expect(favItem(app, b!.id).getByTestId('favorite-link')).toBeFocused(); // focus moves to the neighbour
		expect(await favIds([a!, b!])).toEqual([b!.id]);

		// star it again from the page's own header button (not the sidebar): it joins at the END of the whole list
		await go(app, `/p/${a!.id}`);
		await app.getByTestId('favorite').click();
		await expect.poll(() => favIds([a!, b!])).toEqual([b!.id, a!.id]);
		const all = (await favorites()).map((p) => p.id);
		expect(all.at(-1)).toBe(a!.id); // after every other favorite, not just mine
		await reload(app);
		await expect(favItem(app, b!.id)).toBeVisible();
		await expect(favItem(app, a!.id)).toHaveCount(0); // so it is behind "More" now
		await app.getByTestId('favorites-more').click();
		await app.getByTestId('favorites-filter').fill(a!.title);
		await expect(app.getByTestId('favorite-more-link')).toHaveCount(1);
	});

	test('a trashed favorite leaves the list and comes back to its place on restore', async ({ app }) => {
		const [a, b, c] = await myFavorites(uniq('ft'), 3);
		const mine = [a!, b!, c!];
		await go(app, '/');
		await expect(favItem(app, b!.id)).toBeVisible();
		expect((await me.delete(`/api/pages/${b!.id}`)).status()).toBe(204);
		await reload(app);
		await expect(favItem(app, c!.id)).toBeVisible();
		await expect(favItem(app, b!.id)).toHaveCount(0);
		expect(await favOnScreen(app, mine)).toEqual([a!.id, c!.id]);
		expect((await me.post(`/api/pages/${b!.id}/restore`)).status()).toBe(200);
		await reload(app);
		await expect(favItem(app, c!.id)).toBeVisible();
		expect(await favOnScreen(app, mine)).toEqual([a!.id, b!.id, c!.id]);
	});

	test('more than six: six are listed and "More" opens a filterable popover grouped Today / This week / Earlier', async ({ app }) => {
		const tag = uniq('fm').replace(/-/g, '');
		const pages = await myFavorites(tag, 9); // 1..6 are shown, 7..9 are behind More
		const [p7, p8, p9] = [pages[6]!, pages[7]!, pages[8]!];
		const day = 24 * 3600 * 1000;
		// the groups follow the last edit: show the three hidden favorites as edited now, 3 days ago and 30 days ago
		await app.route('**/api/pages', async (route) => {
			if (route.request().method() !== 'GET') return route.fallback();
			const res = await route.fetch();
			const list = (await res.json()) as P[];
			const age: Record<string, number> = { [p7.id]: 0, [p8.id]: 3 * day, [p9.id]: 30 * day };
			await route.fulfill({ response: res, json: list.map((p) => (p.id in age ? { ...p, updated_at: Date.now() - age[p.id]! } : p)) });
		});
		await go(app, '/');
		await expect(favItem(app, pages[5]!.id)).toBeVisible();
		await expect(app.getByTestId('favorite-item')).toHaveCount(6); // never more than six rows
		expect(await favOnScreen(app, pages)).toEqual(pages.slice(0, 6).map((p) => p.id));
		const more = app.getByTestId('favorites-more');
		await expect(more).toBeVisible();
		const count = Number(await app.getByTestId('favorites-more-count').textContent());
		expect(count).toBeGreaterThanOrEqual(3);

		await more.click();
		const pop = app.getByTestId('favorites-popover');
		await expect(pop).toBeVisible();
		await expect(more).toHaveAttribute('aria-expanded', 'true');
		await expect(app.getByTestId('favorites-filter')).toBeFocused();
		// narrow to my three, then check the groups and their order
		await app.getByTestId('favorites-filter').fill(tag);
		await expect(app.getByTestId('favorite-more-link')).toHaveText([new RegExp(`${tag}-7`), new RegExp(`${tag}-8`), new RegExp(`${tag}-9`)]);
		const groups = app.getByTestId('favorites-group');
		await expect(groups).toHaveCount(3);
		await expect(groups.nth(0)).toHaveAttribute('data-group', 'today');
		await expect(groups.nth(0)).toContainText('Today');
		await expect(groups.nth(0)).toContainText(`${tag}-7`);
		await expect(groups.nth(1)).toHaveAttribute('data-group', 'week');
		await expect(groups.nth(1)).toContainText('This week');
		await expect(groups.nth(1)).toContainText(`${tag}-8`);
		await expect(groups.nth(2)).toHaveAttribute('data-group', 'earlier');
		await expect(groups.nth(2)).toContainText('Earlier');
		await expect(groups.nth(2)).toContainText(`${tag}-9`);
		await expect(pop.getByRole('group', { name: 'Earlier' })).toHaveCount(1);

		// filtering: a word, case-insensitive, and an empty result
		await app.getByTestId('favorites-filter').fill(`${tag.toUpperCase()}-8`);
		await expect(app.getByTestId('favorite-more-link')).toHaveCount(1);
		await expect(app.getByTestId('favorites-group')).toHaveCount(1);
		await app.getByTestId('favorites-filter').fill(`${tag} nothing-like-this`);
		await expect(app.getByTestId('favorites-empty')).toBeVisible();
		await expect(app.getByTestId('favorite-more-link')).toHaveCount(0);
		await app.getByTestId('favorites-filter').fill(tag);

		// keyboard: Down from the filter box to the first link; Enter opens it and closes the popover
		await app.keyboard.press('ArrowDown');
		await expect(app.getByTestId('favorite-more-link').first()).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${p7.id}$`));
		await expect(pop).toHaveCount(0);

		// Escape closes it and gives focus back to the button; a click outside closes it too
		await more.click();
		await expect(pop).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(pop).toHaveCount(0);
		await expect(more).toBeFocused();
		await more.click();
		await app.locator('main').click({ position: { x: 300, y: 400 } });
		await expect(pop).toHaveCount(0);
	});

	test('a favorite behind More can be brought to the top, with the mouse or the keyboard', async ({ app }) => {
		const tag = uniq('ft').replace(/-/g, '');
		const pages = await myFavorites(tag, 8);
		const [p7, p8] = [pages[6]!, pages[7]!];
		await go(app, '/');
		await expect(favItem(app, pages[5]!.id)).toBeVisible();
		await expect(favItem(app, p8.id)).toHaveCount(0); // behind More
		await app.getByTestId('favorites-more').click();
		await app.getByTestId('favorites-filter').fill(tag);
		const item = (p: P) => app.getByTestId('favorite-more-item').filter({ hasText: p.title });
		await item(p8).hover();
		const top = item(p8).getByTestId('favorite-more-top');
		await expect(top).toHaveAccessibleName(`Move ${p8.title} to the top of the favorites`);
		await top.click();
		await expect(app.getByTestId('favorites-popover')).toHaveCount(0);
		await expect.poll(() => favIds(pages)).toEqual([p8.id, ...pages.slice(0, 7).map((p) => p.id)]);
		await expect(app.getByTestId('favorite-item').first()).toHaveAttribute('data-fav-id', p8.id);
		await expect(favItem(app, p8.id).getByTestId('favorite-link')).toBeFocused();
		await expect(favItem(app, pages[5]!.id)).toHaveCount(0); // the sixth was pushed behind More

		// keyboard: Tab to the button inside the popover
		await app.getByTestId('favorites-more').click();
		await app.getByTestId('favorites-filter').fill(p7.title);
		await item(p7).getByTestId('favorite-more-link').focus();
		await app.keyboard.press('Tab');
		await expect(item(p7).getByTestId('favorite-more-top')).toBeFocused();
		await app.keyboard.press('Enter');
		await expect.poll(() => favIds(pages)).toEqual([p7.id, p8.id, ...pages.slice(0, 6).map((p) => p.id)]);
	});

	test('with six or fewer favorites there is no More button', async ({ app }) => {
		await app.route('**/api/pages', async (route) => {
			if (route.request().method() !== 'GET') return route.fallback();
			const res = await route.fetch();
			const list = (await res.json()) as P[];
			await route.fulfill({ response: res, json: list.map((p, i) => ({ ...p, favorite: i < 4 })) }); // exactly four favorites
		});
		await app.route('**/api/favorites', (route) => route.fulfill({ json: [] }));
		await go(app, '/');
		await expect(app.getByTestId('favorite-item')).toHaveCount(4);
		await expect(app.getByTestId('favorites-more')).toHaveCount(0);
	});

	test('the Favorites section is gone when nothing is starred', async ({ app }) => {
		await app.route('**/api/pages', async (route) => {
			if (route.request().method() !== 'GET') return route.fallback();
			const res = await route.fetch();
			const list = (await res.json()) as P[];
			await route.fulfill({ response: res, json: list.map((p) => ({ ...p, favorite: false })) });
		});
		await go(app, '/');
		await expect(app.getByTestId('tree-item').first()).toBeVisible();
		await expect(app.getByTestId('favorites')).toHaveCount(0);
		await expect(app.getByTestId('home-favorites')).toContainText('Star a page');
	});
});

// ------------------------------------------------------------------------------------------------ browser: recents (opened pages)

const UUID_URL = /\/p\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Position of each of `titles` in the list of elements' texts (-1 when absent). */
async function positions(loc: Locator, titles: string[]): Promise<number[]> {
	const texts = await loc.allTextContents();
	return titles.map((t) => texts.findIndex((x) => x.includes(t)));
}
const ascending = (xs: number[]) => xs.every((x, i) => x >= 0 && (i === 0 || x > xs[i - 1]!));
/**
 * Other tests (and other people at the keyboard) open pages as the same user at the same time, so the real list is not
 * under this test's control. Tests that need an exact list show the browser exactly the given pages, newest first.
 */
async function showRecents(app: PwPage, list: P[]) {
	await app.route('**/api/recents*', (route) => route.fulfill({ json: list.map((p, i) => ({ ...p, opened_at: Date.now() - i })) }));
}
/** Shows the browser what the server says right now about MY pages only (their real order and times), nothing else. */
async function showMyRecents(app: PwPage, mine: P[]) {
	const real = (await (await me.get('/api/recents?limit=50')).json()) as Recent[];
	const ids = new Set(mine.map((p) => p.id));
	const list = real.filter((p) => ids.has(p.id));
	await app.route('**/api/recents*', (route) => route.fulfill({ json: list }));
	return list;
}
/** Waits until the server has recorded a visit to `p` (the browser reports it a moment after the page opens). */
const opened = (p: P, mine: P[]) => expect.poll(() => recentTitles(mine), { timeout: 10_000 }).toContain(p.title);

test.describe('recent pages (what you opened)', () => {
	test('opening pages lists them newest first in the sidebar, on the home screen and in Ctrl+K', async ({ app }) => {
		const t = uniq('rb');
		const [a, b, c] = [await mkPage(`${t}-a`), await mkPage(`${t}-b`), await mkPage(`${t}-c`)];
		const mine = [a, b, c];
		expect(await recentTitles(mine)).toEqual([]);
		for (const p of mine) {
			await go(app, `/p/${p.id}`);
			await opened(p, mine);
		}
		expect(await recentTitles(mine)).toEqual([c.title, b.title, a.title]);
		const wanted = [c.title, b.title, a.title];

		await showMyRecents(app, mine); // other tests open pages as this user at the same time: look at my three only
		await go(app, '/');
		const sideLinks = app.getByTestId('recent-link');
		await expect(sideLinks.first()).toBeVisible();
		expect(ascending(await positions(sideLinks, wanted))).toBe(true);
		expect(await app.getByTestId('recent-link').count()).toBeLessThanOrEqual(5);
		await expect(app.getByTestId('recent-section').getByTestId('page-icon').first()).toBeVisible(); // drawn through PageIcon

		const homeLinks = app.getByTestId('home-recent-link');
		await expect(app.getByTestId('home-recent').getByRole('heading', { name: 'Recent', exact: true })).toBeVisible();
		expect(ascending(await positions(homeLinks, wanted))).toBe(true);
		await expect(app.getByTestId('home-recent').getByTestId('page-icon').first()).toBeVisible();

		await app.keyboard.press('Control+k');
		await expect(app.getByTestId('search-dialog')).toBeVisible();
		await expect(app.getByTestId('search-heading').first()).toHaveText('Recent');
		expect(ascending(await positions(app.getByTestId('search-hit'), wanted))).toBe(true);
		await expect(app.getByRole('listbox')).toHaveAttribute('aria-label', 'Recent pages');
		await app.getByTestId('search-hit').filter({ hasText: c.title }).click();
		await expect(app).toHaveURL(new RegExp(`/p/${c.id}$`));

		// opening a page again moves it to the top
		await go(app, `/p/${a.id}`);
		await expect.poll(() => recentTitles(mine), { timeout: 10_000 }).toEqual([a.title, c.title, b.title]);
		await showMyRecents(app, mine);
		await go(app, '/');
		await expect(app.getByTestId('recent-link').first()).toContainText(a.title);
		await expect(app.getByTestId('home-recent-link').first()).toContainText(a.title);
	});

	test('only the page you stop on counts: flicking through pages is not "opening" them', async ({ app }) => {
		const t = uniq('rf');
		const [a, b, c] = [await mkPage(`${t}-a`), await mkPage(`${t}-b`), await mkPage(`${t}-c`)];
		const mine = [a, b, c];
		await go(app, '/');
		for (const p of mine) await expect(rowOf(app, p.id)).toBeVisible();
		const visits: string[] = [];
		app.on('request', (r) => {
			if (r.method() === 'POST' && /\/api\/pages\/[^/]+\/visit$/.test(r.url())) visits.push(r.url().split('/').at(-2)!);
		});
		// three navigations in one go (no time to settle on the first two)
		await app.evaluate(
			(ids) => {
				for (const id of ids) document.querySelector<HTMLAnchorElement>(`[data-testid="tree-item"][data-page-id="${id}"] a`)!.click();
			},
			mine.map((p) => p.id)
		);
		await expect(app).toHaveURL(new RegExp(`/p/${c.id}$`));
		await opened(c, mine);
		await app.waitForTimeout(1200);
		expect(visits).toEqual([c.id]); // exactly one report, for the page it stopped on
		expect(await recentTitles(mine)).toEqual([c.title]);
	});

	test('one report per page you land on; not for the home screen, trash or settings', async ({ app }) => {
		const p = await mkPage(uniq('ro'));
		const visits: string[] = [];
		app.on('request', (r) => {
			if (/\/visit$/.test(r.url())) visits.push(`${r.method()} ${r.url().split('/').at(-2)}`);
		});
		await go(app, '/');
		await go(app, '/trash');
		await go(app, '/settings');
		await app.waitForTimeout(900);
		expect(visits).toEqual([]);
		await go(app, `/p/${p.id}`);
		await opened(p, [p]);
		// typing in the title re-renders the page but is not a new visit
		await app.getByTestId('title').fill('renamed while open');
		await app.waitForTimeout(1200);
		expect(visits).toEqual([`POST ${p.id}`]);
		await expect(app.getByTestId('save-state')).toHaveText('Saved');
	});

	test('a failing visit report is ignored: no error shown, no console noise', async ({ app }) => {
		const p = await mkPage(uniq('rx'));
		await app.route('**/api/pages/*/visit', (route) => route.fulfill({ status: 500, json: { message: 'boom' } }));
		await go(app, `/p/${p.id}`);
		await app.waitForTimeout(1200);
		await expect(app.getByTestId('title')).toBeVisible();
		await expect(app.getByTestId('tree-notice')).toHaveCount(0);
	});

	test('the Recent section shows five, collapses, and remembers it; trashed pages are not listed', async ({ app }) => {
		const t = uniq('r5');
		const pages: P[] = [];
		for (let i = 1; i <= 6; i++) pages.push(await mkPage(`${t}-${i}`));
		for (const p of pages) await visit(p.id);
		await showRecents(app, [...pages].reverse());
		await go(app, '/');
		const links = app.getByTestId('recent-link');
		await expect(links).toHaveCount(5);
		await expect(links.first()).toContainText(`${t}-6`);
		await expect(links.last()).toContainText(`${t}-2`); // the sixth-newest ("-1") is not shown

		const toggle = app.getByTestId('recent-toggle');
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(links).toHaveCount(0);
		expect(await stored(app, 'flow:recent-open')).toBe('0');
		await reload(app);
		await expect(app.getByTestId('recent-toggle')).toHaveAttribute('aria-expanded', 'false');
		await expect(links).toHaveCount(0);
		await app.getByTestId('recent-toggle').click();
		await expect(links).toHaveCount(5);
		expect(await stored(app, 'flow:recent-open')).toBe('1');

		// trash the newest: it leaves the list, and the sixth-newest moves up
		expect((await me.delete(`/api/pages/${pages[5]!.id}`)).status()).toBe(204);
		await reload(app);
		await expect(links.first()).toContainText(`${t}-5`);
		await expect(links.last()).toContainText(`${t}-1`);
		expect(await app.getByTestId('recent-section').textContent()).not.toContain(`${t}-6`);
	});

	test('the Recent section works from the keyboard and marks the open page', async ({ app }) => {
		const p = await mkPage(uniq('rk'));
		await visit(p.id);
		await go(app, `/p/${p.id}`);
		const link = app.getByTestId('recent-link').filter({ hasText: p.title });
		await expect(link).toHaveAttribute('aria-current', 'page');
		await link.focus();
		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${p.id}$`));
		await app.getByTestId('recent-toggle').focus();
		await app.keyboard.press('Space');
		await expect(app.getByTestId('recent-toggle')).toHaveAttribute('aria-expanded', 'false');
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('recent-toggle')).toHaveAttribute('aria-expanded', 'true');
	});

	test('Ctrl+K with nothing typed also offers recently edited pages after the opened ones, and typing still searches', async ({ app }) => {
		const t = uniq('rs');
		const opened1 = await mkPage(`${t}-opened`);
		const edited = await mkPage(`${t}-edited`); // never opened, but the most recently edited
		await visit(opened1.id);
		await showRecents(app, [opened1]);
		await go(app, '/');
		await app.keyboard.press('Control+k');
		const hits = app.getByTestId('search-hit');
		await expect(hits.first()).toBeVisible();
		expect(await hits.count()).toBeLessThanOrEqual(8);
		const texts = await hits.allTextContents();
		expect(texts.findIndex((x) => x.includes(opened1.title))).toBeGreaterThanOrEqual(0);
		expect(texts.findIndex((x) => x.includes(edited.title))).toBeGreaterThan(texts.findIndex((x) => x.includes(opened1.title)));
		await expect(app.getByTestId('search-heading')).toHaveText(['Recent', 'Recently edited']);
		await expect(hits.first()).toContainText(opened1.title);
		await app.getByTestId('search-input').fill(`${t}-edited`);
		await expect(hits).toHaveCount(1);
		await expect(app.getByTestId('search-heading')).toHaveCount(0);
	});
});

// ------------------------------------------------------------------------------------------------ browser: keyboard shortcuts

/** The page a new-page shortcut created: read it from the URL, remember it for clean-up, return it from the server. */
async function createdFromUrl(app: PwPage) {
	await expect(app).toHaveURL(UUID_URL, { timeout: 20_000 }); // create + open on a busy shared dev server can take several seconds
	const id = app.url().split('/').at(-1)!;
	made.push({ ctx: me, id });
	const r = await me.get(`/api/pages/${id}`);
	expect(r.status()).toBe(200);
	return (await r.json()) as P & { created_at: number };
}
const countPosts = (app: PwPage) => {
	const posts: string[] = [];
	app.on('request', (r) => {
		if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/pages') posts.push(r.url());
	});
	return posts;
};

test.describe('keyboard shortcuts', () => {
	test('Alt+N makes a page, Alt+Shift+N a database; a held key makes only one', async ({ app }) => {
		await go(app, '/');
		const posts = countPosts(app);
		await app.keyboard.press('Alt+n');
		const doc = await createdFromUrl(app);
		expect(doc).toMatchObject({ kind: 'doc', title: '', parent_id: null });
		await expect(app.getByTestId('title')).toBeVisible();

		await app.keyboard.press('Alt+Shift+N');
		await expect(app).not.toHaveURL(new RegExp(`/p/${doc.id}$`));
		const db = await createdFromUrl(app);
		expect(db.kind).toBe('database');
		await expect(app.getByTestId('table-view')).toBeVisible();
		expect(posts.length).toBe(2);

		// a key held down repeats: still one page
		await go(app, '/');
		const before = posts.length;
		await app.keyboard.down('Alt');
		await app.keyboard.down('KeyN');
		await app.keyboard.down('KeyN');
		await app.keyboard.down('KeyN');
		await app.keyboard.up('KeyN');
		await app.keyboard.up('Alt');
		await createdFromUrl(app);
		await app.waitForTimeout(500);
		expect(posts.length - before).toBe(1);
	});

	test('the chorded shortcuts also work while typing in the title and in the editor', async ({ app }) => {
		const p = await mkPage(uniq('sc'));
		await go(app, `/p/${p.id}`);
		await app.getByTestId('title').click();
		await app.keyboard.type('typing');
		await app.keyboard.press('Alt+n');
		await expect(app).not.toHaveURL(new RegExp(`/p/${p.id}$`));
		const first = await createdFromUrl(app);

		await go(app, `/p/${p.id}`);
		await app.locator('.tiptap').click();
		await app.keyboard.type('body');
		await app.keyboard.press('Alt+Shift+N');
		await expect(app).not.toHaveURL(new RegExp(`/p/${p.id}$`));
		const second = await createdFromUrl(app);
		expect(second.kind).toBe('database');
		expect(second.id).not.toBe(first.id);
		const saved = (await (await me.get(`/api/pages/${p.id}`)).json()) as P & { content: unknown };
		expect(saved.title).toBe(`${p.title}typing`); // what was typed was saved (the navigation flushed it); nothing else touched the page
		expect(JSON.stringify(saved.content)).toContain('body');
	});

	test('F2 puts the cursor in the title of the open page, from the page or from inside the editor', async ({ app }) => {
		const p = await mkPage(uniq('f2'));
		await go(app, `/p/${p.id}`);
		const title = app.getByTestId('title');
		await expect(title).not.toBeFocused();
		await app.keyboard.press('F2');
		await expect(title).toBeFocused();
		expect(await title.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length])).toEqual([0, p.title.length, p.title.length]); // selected, ready to type over
		await app.locator('.tiptap').click();
		await expect(title).not.toBeFocused();
		await app.keyboard.press('F2');
		await expect(title).toBeFocused();
		await app.keyboard.type('Renamed');
		await expect(title).toHaveValue('Renamed');
		await expect.poll(async () => ((await (await me.get(`/api/pages/${p.id}`)).json()) as P).title).toBe('Renamed');
		await expect(app.getByTestId('tree-item').filter({ hasText: 'Renamed' }).first()).toBeVisible(); // the sidebar follows
	});

	test('F2 on the home screen does nothing; F2 on a focused tree row renames that row, not the open page', async ({ app }) => {
		const t = uniq('f2t');
		const open = await mkPage(`${t}-open`);
		const row = await mkPage(`${t}-row`);
		await go(app, '/');
		await app.keyboard.press('F2');
		expect(await app.evaluate(() => document.activeElement === document.body)).toBe(true);

		await go(app, `/p/${open.id}`);
		const treeRow = app.locator(`[data-tree-id="${row.id}"]`);
		await treeRow.scrollIntoViewIfNeeded();
		await treeRow.focus();
		await app.keyboard.press('F2');
		const input = treeRow.locator('input');
		await expect(input).toBeFocused(); // the tree's own rename
		await expect(app.getByTestId('title')).not.toBeFocused();
		await app.keyboard.press('Escape');
		await expect(input).toHaveCount(0);
	});

	test('? opens the shortcuts list when you are not typing, and stays a character when you are', async ({ app }) => {
		const p = await mkPage(uniq('q'));
		await go(app, `/p/${p.id}`);
		await app.getByTestId('title').click();
		await app.keyboard.press('Shift+Slash');
		await expect(app.getByTestId('title')).toHaveValue(`${p.title}?`);
		await app.locator('.tiptap').click();
		await app.keyboard.press('Shift+Slash');
		await expect(app.locator('.tiptap')).toContainText('?');
		await app.keyboard.press('Control+k');
		await app.getByTestId('search-input').fill('a');
		await app.keyboard.press('Shift+Slash');
		await expect(app.getByTestId('search-input')).toHaveValue('a?');
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('shortcuts-dialog')).toHaveCount(0);

		await app.locator('main h1, main [data-testid="save-state"]').first().click().catch(() => {});
		await app.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await app.keyboard.press('Shift+Slash');
		await expect(app.getByTestId('shortcuts-dialog')).toBeVisible();
	});

	test('the shortcuts dialog lists app and editor shortcuts, traps focus, closes with Esc and gives focus back', async ({ app }) => {
		await go(app, '/');
		const opener = app.getByTestId('shortcuts-open');
		await expect(opener).toBeVisible();
		await opener.click();
		const dialog = app.getByTestId('shortcuts-dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toHaveAttribute('role', 'dialog');
		await expect(dialog).toHaveAttribute('aria-modal', 'true');
		await expect(app.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();

		const groups = app.getByTestId('shortcut-group');
		await expect(groups.locator('h3')).toHaveText(['Anywhere in the app', 'In the page tree', 'Editor: text', 'Editor: blocks']);
		const row = (id: string) => dialog.locator(`[data-shortcut="${id}"]`);
		const caps = (id: string) => row(id).locator('kbd').allTextContents();
		expect(await caps('new-page')).toEqual(['Alt', 'N']);
		expect(await caps('new-database')).toEqual(['Alt', 'Shift', 'N']);
		expect(await caps('toggle-sidebar')).toEqual(['Ctrl', '\\']);
		expect(await caps('rename')).toEqual(['F2']);
		expect(await caps('shortcuts')).toEqual(['?']);
		expect(await caps('search')).toEqual(['Ctrl', 'K']);
		expect(await caps('bold')).toEqual(['Ctrl', 'B']);
		expect(await caps('italic')).toEqual(['Ctrl', 'I']);
		expect(await caps('underline')).toEqual(['Ctrl', 'U']);
		expect(await caps('slash')).toEqual(['/']);
		expect(await caps('move-block')).toEqual(['Alt', 'Shift', '↑', 'Alt', 'Shift', '↓']);
		expect(await caps('table-cell')).toEqual(['Tab', 'Shift', 'Tab']);
		expect(await caps('escape')).toEqual(['Esc']);
		await expect(row('bold')).toContainText('Bold');
		await expect(row('slash')).toContainText('block menu');
		await expect(app.getByTestId('shortcuts-note')).toContainText('Ctrl+N and Ctrl+P'); // why it is Alt+N
		await expect(row('new-page').getByRole('group')).toHaveAccessibleName('Alt plus N');

		// focus stays inside however often Tab is pressed
		for (let i = 0; i < 4; i++) {
			await app.keyboard.press(i % 2 ? 'Tab' : 'Shift+Tab');
			expect(await app.evaluate(() => !!document.activeElement?.closest('[data-testid="shortcuts-dialog"]'))).toBe(true);
		}
		// app shortcuts are paused while a dialog is open
		await app.keyboard.press('Alt+n');
		await app.waitForTimeout(300);
		await expect(app).toHaveURL(/localhost:5173\/$/);
		await app.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(opener).toBeFocused();

		// the backdrop closes it too
		await opener.click();
		await expect(dialog).toBeVisible();
		await app.getByRole('button', { name: 'Close shortcuts' }).click({ position: { x: 5, y: 5 } });
		await expect(dialog).toHaveCount(0);
		await opener.click();
		await app.getByTestId('shortcuts-close').click();
		await expect(dialog).toHaveCount(0);
	});

	test('on a Mac the dialog and the buttons show ⌘ and ⌥', async ({ app }) => {
		await app.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }));
		await go(app, '/');
		await expect(app.getByTestId('search-open').locator('kbd')).toHaveText('⌘ K');
		await expect(app.getByTestId('new-page')).toHaveAttribute('title', 'New page (⌥+N)');
		await app.getByTestId('shortcuts-open').click();
		const dialog = app.getByTestId('shortcuts-dialog');
		const caps = (id: string) => dialog.locator(`[data-shortcut="${id}"] kbd`).allTextContents();
		expect(await caps('search')).toEqual(['⌘', 'K']);
		expect(await caps('new-page')).toEqual(['⌥', 'N']);
		expect(await caps('new-database')).toEqual(['⌥', '⇧', 'N']);
		expect(await caps('bold')).toEqual(['⌘', 'B']);
		expect(await caps('move-block')).toEqual(['⌥', '⇧', '↑', '⌥', '⇧', '↓']);
		await expect(app.getByTestId('shortcuts-note')).toContainText('⌘N and ⌘P');
		await expect(dialog.locator('[data-shortcut="new-page"] [role=group]')).toHaveAccessibleName('⌥ plus N');
		await app.keyboard.press('Escape');
		await app.keyboard.press('Meta+\\'); // ⌘+\ toggles the sidebar
		await expect(app.getByTestId('sidebar-rail')).toBeVisible();
	});
});

// ------------------------------------------------------------------------------------------------ browser: home screen

/** Makes the browser see an empty workspace (every list the shell reads is empty; writes still reach the real server). */
async function showEmptyWorkspace(app: PwPage) {
	await app.route('**/api/pages', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.fallback()));
	await app.route('**/api/favorites', (route) => route.fulfill({ json: [] }));
	await app.route('**/api/recents*', (route) => route.fulfill({ json: [] }));
}
const allPages = async (): Promise<P[]> => (await me.get('/api/pages')).json();
const tours = async () => (await allPages()).filter((p) => p.title === 'Getting started');

test.describe('home screen', () => {
	test('Recent and Favorites cards list pages with their icons and open them', async ({ app }) => {
		const t = uniq('hm');
		const [a, b, c] = [await mkPage(`${t}-a`, me, { icon: '🚀' }), await mkPage(`${t}-b`), await mkPage(`${t}-c`)];
		await star(a.id);
		await star(b.id);
		expect((await putOrder([b.id, a.id])).status()).toBe(200);
		await visit(c.id);
		await showRecents(app, [c, a]);
		await go(app, '/');

		const favs = app.getByTestId('home-favorite-link');
		await expect(favs.first()).toBeVisible();
		await expect(favs).toHaveCount(6);
		await expect(favs.nth(0)).toContainText(b.title); // the manual order
		await expect(favs.nth(1)).toContainText(a.title);
		await expect(favs.nth(1).getByTestId('page-icon')).toHaveText('🚀'); // the page's own icon, drawn by PageIcon
		await expect(favs.nth(0).getByTestId('page-icon')).toHaveText('📄'); // the default for a document
		const recent = app.getByTestId('home-recent-link');
		await expect(recent).toHaveCount(2);
		await expect(recent.nth(0)).toContainText(c.title);
		await expect(recent.nth(1)).toContainText(a.title);
		await expect(app.getByTestId('home-recent').getByRole('heading', { name: 'Recent', exact: true })).toBeVisible();
		await expect(app.getByTestId('home-favorites').getByRole('heading', { name: 'Favorites' })).toBeVisible();
		await expect(app.getByTestId('home-empty')).toHaveCount(0);

		await favs.nth(1).click();
		await expect(app).toHaveURL(new RegExp(`/p/${a.id}$`));
	});

	test('databases get their own icon, and before anything was opened the card says "Recently edited"', async ({ app }) => {
		const t = uniq('hd');
		const dbRes = await me.post('/api/pages', { data: { kind: 'database', title: `${t}-db` } });
		const db = (await dbRes.json()) as P;
		made.push({ ctx: me, id: db.id });
		await showRecents(app, []);
		await go(app, '/');
		const card = app.getByTestId('home-recent');
		await expect(card.getByRole('heading', { name: 'Recently edited' })).toBeVisible();
		await expect(app.getByTestId('home-recent-link').filter({ hasText: `${t}-db` }).getByTestId('page-icon')).toHaveText('🗂️');
	});

	test('an empty workspace shows two primary actions and an opt-in tour; nothing is created by looking', async ({ app }) => {
		const before = (await tours()).length;
		await go(app, '/');
		await app.waitForTimeout(500);
		await reload(app);
		expect((await tours()).length).toBe(before); // never seeded by opening the app

		await showEmptyWorkspace(app);
		await reload(app);
		const empty = app.getByTestId('home-empty');
		await expect(empty).toBeVisible();
		await expect(empty.getByRole('heading', { name: 'Your workspace is empty' })).toBeVisible();
		await expect(empty.getByTestId('home-new-page')).toBeVisible();
		await expect(empty.getByTestId('home-new-database')).toBeVisible();
		await expect(empty.getByTestId('home-getting-started')).toHaveText('Create a Getting started page');
		await expect(app.getByTestId('home-recent')).toHaveCount(0);
		await expect(app.getByTestId('home-favorites')).toHaveCount(0);
		await expect(app.getByText('No pages yet.')).toBeVisible(); // the sidebar says so too
		expect((await tours()).length).toBe(before); // still nothing
		expect(await empty.getByTestId('home-new-page').evaluate((el) => getComputedStyle(el).cursor)).not.toBe('');

		await empty.getByTestId('home-new-page').click();
		const doc = await createdFromUrl(app);
		expect(doc.kind).toBe('doc');
		await go(app, '/');
		await showEmptyWorkspace(app);
		await reload(app);
		await app.getByTestId('home-new-database').click();
		expect((await createdFromUrl(app)).kind).toBe('database');
	});

	test('"Create a Getting started page" makes an ordinary page with headings, a checklist, a callout and a table', async ({ app }) => {
		const before = new Set((await tours()).map((p) => p.id));
		await showEmptyWorkspace(app);
		await go(app, '/');
		await app.getByTestId('home-getting-started').click();
		await expect(app).toHaveURL(UUID_URL);
		const id = app.url().split('/').at(-1)!;
		made.push({ ctx: me, id });
		expect(before.has(id)).toBe(false);
		expect((await tours()).length).toBe(before.size + 1);

		const stored = (await (await me.get(`/api/pages/${id}`)).json()) as P & { content: { content: { type: string }[] } };
		expect(stored).toMatchObject({ kind: 'doc', title: 'Getting started', icon: '👋', parent_id: null });
		const kinds = new Set(stored.content.content.map((n) => n.type));
		for (const k of ['heading', 'paragraph', 'taskList', 'callout', 'bulletList', 'table']) expect(kinds.has(k), k).toBe(true);

		await expect(app.getByTestId('title')).toHaveValue('Getting started');
		const editor = app.locator('.tiptap');
		await expect(editor.locator('h2')).toHaveCount(4);
		await expect(editor.locator('ul[data-type="taskList"] > li')).toHaveCount(6);
		await expect(editor.locator('ul[data-type="taskList"] > li[data-checked="true"]')).toHaveCount(1);
		await expect(editor.locator('[data-type="callout"]')).toContainText('saved automatically');
		await expect(editor.locator('table tr')).toHaveCount(4);
		await expect(editor.locator('table th')).toHaveText(['Keys', 'What they do']);
		await expect(editor).toContainText('Happy writing');
		// it is searchable like any page
		await app.keyboard.press('Control+k');
		await app.getByTestId('search-input').fill('block menu');
		await expect(app.getByTestId('search-hit').filter({ hasText: 'Getting started' }).first()).toBeVisible();
	});

	test('a failing create shows a message on the home screen instead of failing silently', async ({ app }) => {
		await app.route('**/api/pages', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { message: 'boom' } }) : route.fallback()));
		await go(app, '/');
		await app.getByTestId('home-new-page').click();
		await expect(app.getByTestId('home-error')).toBeVisible();
		await expect(app.getByTestId('home-new-page')).toBeEnabled(); // and it can be tried again
	});
});

// ------------------------------------------------------------------------------------------------ browser: phone layout

test.describe('phone layout', () => {
	test.use({ viewport: { width: 375, height: 812 } });

	test('home: nothing sticks out, the cards stack, the empty state fits', async ({ app }) => {
		const [a] = await myFavorites(uniq('ph'), 1);
		await go(app, '/');
		await expect(app.getByTestId('home-favorites')).toBeVisible();
		expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
		const [recent, favs, tile] = await Promise.all([app.getByTestId('home-recent').boundingBox(), app.getByTestId('home-favorites').boundingBox(), app.getByTestId('home-new-page').boundingBox()]);
		expect(favs!.y).toBeGreaterThan(recent!.y + recent!.height - 1); // stacked, not side by side
		for (const box of [recent!, favs!, tile!]) {
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(375);
		}
		await expect(app.getByTestId('home-favorite-link').first()).toContainText(a!.title);

		await showEmptyWorkspace(app);
		await reload(app);
		await expect(app.getByTestId('home-empty')).toBeVisible();
		for (const id of ['home-new-page', 'home-new-database', 'home-getting-started']) {
			const box = (await app.getByTestId(id).boundingBox())!;
			expect(box.x, id).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, id).toBeLessThanOrEqual(375);
		}
		expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
	});

	test('drawer: favorites menu, the More popover and the shortcuts dialog all stay on screen', async ({ app }) => {
		const tag = uniq('pd').replace(/-/g, '');
		const pages = await myFavorites(tag, 8);
		await go(app, '/');
		await app.getByRole('button', { name: 'Open menu' }).click();
		const visible = (id: string) => app.locator(`[data-testid="${id}"]:visible`);
		await expect(visible('favorite-item')).toHaveCount(6);
		const inside = async (loc: Locator, what: string) => {
			const box = (await loc.boundingBox())!;
			expect(box.x, `${what} left`).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, `${what} right`).toBeLessThanOrEqual(375);
			expect(box.y, `${what} top`).toBeGreaterThanOrEqual(0);
			expect(box.y + box.height, `${what} bottom`).toBeLessThanOrEqual(812);
		};
		await visible('favorite-item').first().getByTestId('favorite-menu-button').click();
		await expect(visible('favorite-menu')).toBeVisible();
		await inside(visible('favorite-menu'), 'favorite menu');
		await app.keyboard.press('Escape');

		await visible('favorites-more').click();
		await expect(visible('favorites-popover')).toBeVisible();
		await inside(visible('favorites-popover'), 'More popover');
		await visible('favorites-filter').fill(tag);
		await expect(visible('favorite-more-link')).toHaveCount(2); // pages 7 and 8
		await expect(visible('favorite-more-link').first()).toContainText(`${tag}-8`); // newest edit first inside a group
		await visible('favorite-more-link').first().click();
		await expect(app).toHaveURL(new RegExp(`/p/${pages[7]!.id}$`));
		await expect(app.locator('aside:visible')).toHaveCount(0); // following a link closes the drawer

		await app.getByRole('button', { name: 'Open menu' }).click();
		await visible('shortcuts-open').click();
		await expect(visible('shortcuts-dialog')).toBeVisible();
		await inside(visible('shortcuts-dialog'), 'shortcuts dialog');
		await expect(visible('shortcut-group')).toHaveCount(4);
		await visible('shortcuts-close').click();
		await expect(visible('shortcuts-dialog')).toHaveCount(0);
	});
});

// ------------------------------------------------------------------------------------------------ browser: dark and light

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('sidebar, home, favorites popover and menu, shortcuts dialog and search are readable', async ({ app }) => {
			const pages = await myFavorites(uniq('cs'), 8);
			await visit(pages[0]!.id);
			await go(app, '/');
			await expect(app.getByTestId('favorites-more')).toBeVisible();
			const bg = await app.evaluate(() => getComputedStyle(document.body).backgroundColor);
			expect(bg === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme); // the scheme under test is the one in use
			await expectTextReadable(app, scheme, 'aside', 12);
			await expectTextReadable(app, scheme, 'main', 8);

			await app.getByTestId('favorites-more').click();
			await expect(app.getByTestId('favorites-popover')).toBeVisible();
			await expectReadable(app, scheme); // the filter box
			await expectTextReadable(app, scheme, '[data-testid="favorites-popover"]', 3);
			await app.keyboard.press('Escape');

			await app.getByTestId('favorite-menu-button').first().click();
			await expectTextReadable(app, scheme, '[data-testid="favorite-menu"]', 1);
			await app.keyboard.press('Escape');

			await app.getByTestId('recent-toggle').focus();
			await app.getByTestId('shortcuts-open').click();
			await expectTextReadable(app, scheme, '[data-testid="shortcuts-dialog"]', 25);
			await app.keyboard.press('Escape');

			await app.keyboard.press('Control+k');
			await expectTextReadable(app, scheme, '[role=dialog]', 3);
			await app.keyboard.press('Escape');

			await app.getByTestId('sidebar-collapse').click(); // the rail
			await expect(app.getByTestId('sidebar-rail')).toBeVisible();
			const rail = await app.getByTestId('sidebar-rail').evaluate((el) => getComputedStyle(el).backgroundColor);
			expect(rail).not.toBe('rgba(0, 0, 0, 0)');
		});

		test('the empty state is readable', async ({ app }) => {
			await showEmptyWorkspace(app);
			await go(app, '/');
			await expect(app.getByTestId('home-empty')).toBeVisible();
			await expectTextReadable(app, scheme, 'main', 6);
			await expectTextReadable(app, scheme, 'aside', 5);
		});
	});
}
