import type { APIRequestContext, Page as PwPage } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { BASE, ME, OTHER, signedIn, uniq } from './helpers';

// Databases inside pages: the `databaseView` block ("/Database (new)", "/Database (linked)"), its states (loading, ready,
// unavailable, read-only, error), what walks documents (Markdown, HTML / text export, backlinks, duplicate) and the
// security rules (a second user sees "unavailable"; ids are validated). Every test creates uniquely named pages through
// the API and removes them afterwards; the workspace is shared with other specs and is never assumed to be empty.

test.describe.configure({ timeout: 90_000 });

let me: APIRequestContext;
let other: APIRequestContext;
const made: { id: string; ctx: () => APIRequestContext }[] = [];

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});
test.afterAll(async () => {
	test.setTimeout(180_000); // the shared local database can be slow
	for (const { id, ctx } of made.reverse()) {
		await ctx().delete(`/api/pages/${id}`).catch(() => {});
		await ctx().delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	await me.dispose();
	await other.dispose();
});

// ---------------------------------------------------------------------------------------------- helpers

type Json = { type?: string; attrs?: Record<string, unknown>; text?: string; content?: Json[] };
type P = { id: string; parent_id: string | null; kind: string; title: string; trashed_at: number | null; content: Json | null; schema: { views: { id: string; type: string; name: string }[] } | null; locked?: boolean };
type Row = { id: string; props: Record<string, unknown> };

const para = (t?: string): Json => (t ? { type: 'paragraph', content: [{ type: 'text', text: t }] } : { type: 'paragraph' });
const embedNode = (id: string, view?: string): Json => ({ type: 'databaseView', attrs: view ? { id, view } : { id } });
const docOf = (...content: Json[]): Json => ({ type: 'doc', content });
const walk = (node: Json | undefined | null, type: string, out: Json[] = []): Json[] => {
	if (!node) return out;
	if (node.type === type) out.push(node);
	for (const c of node.content ?? []) walk(c, type, out);
	return out;
};

async function ok<T = any>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201, 204]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}
const track = (id: string, ctx = me) => void made.push({ id, ctx: () => ctx });

const SCHEMA = {
	properties: [
		{ id: 'title', name: 'Name', type: 'title' },
		{ id: 'note', name: 'Note', type: 'text' }
	],
	views: [
		{ id: 't1', type: 'table', name: 'Table' },
		{ id: 'l1', type: 'list', name: 'List' }
	]
};

/** A database with `rows` rows named "<title> row N", the two-view schema above, owned by `ctx`. */
async function newDb(rows = 3, title = uniq('embed-db'), ctx = me) {
	const db = await ok<P>(await ctx.post('/api/pages', { data: { kind: 'database', title } }));
	track(db.id, ctx);
	await ok(await ctx.patch(`/api/pages/${db.id}`, { data: { schema: SCHEMA } }));
	for (let i = 1; i <= rows; i++) await ok(await ctx.post(`/api/pages/${db.id}/rows`, { data: { props: { title: `${title} row ${i}` } } }));
	return { id: db.id, title };
}
async function newDoc(content?: Json, title = uniq('embed-doc'), ctx = me) {
	const doc = await ok<P>(await ctx.post('/api/pages', { data: { kind: 'doc', title } }));
	track(doc.id, ctx);
	if (content) await ok(await ctx.patch(`/api/pages/${doc.id}`, { data: { content } }));
	return { id: doc.id, title };
}
const getPage = async (id: string, ctx = me) => ok<P>(await ctx.get(`/api/pages/${id}`));
const rowsOf = async (id: string, ctx = me) => ok<Row[]>(await ctx.get(`/api/pages/${id}/rows`));

/** Polls the server until the saved document satisfies `ok`; returns it. */
async function savedDoc(id: string, accept: (doc: Json) => boolean): Promise<Json> {
	let last: Json = {};
	await expect
		.poll(
			async () => {
				last = (await getPage(id)).content ?? {};
				return accept(last);
			},
			{ timeout: 10_000, message: `saved document of ${id}` }
		)
		.toBe(true);
	return last;
}

const editorOf = (page: PwPage) => page.locator('.tiptap');
const embedsOf = (page: PwPage) => editorOf(page).locator('[data-testid="db-embed"]');
const embedFor = (page: PwPage, dbId: string) => editorOf(page).locator(`[data-testid="db-embed"][data-database-id="${dbId}"]`);
const readyEmbed = (page: PwPage, dbId: string) => editorOf(page).locator(`[data-testid="db-embed"][data-state="ready"][data-database-id="${dbId}"]`);
async function openDoc(page: PwPage, id: string) {
	await go(page, `/p/${id}`);
	await expect(editorOf(page)).toBeVisible();
}
const noPageOverflow = (page: PwPage) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Types at the end of the document and picks a slash item by its title. */
async function slash(page: PwPage, query: string, item: string) {
	await editorOf(page).locator(':scope > p').last().click(); // the last line: a click in the middle could land inside an embed
	await page.keyboard.press('Control+End');
	await page.keyboard.type(`/${query}`);
	await expect(page.getByTestId('slash-menu')).toBeVisible();
	await page.getByTestId('slash-item').filter({ hasText: item }).click();
	await expect(page.getByTestId('slash-menu')).toHaveCount(0);
}

// ====================================================================================================== slash menu
test.describe('inserting a database', () => {
	test('"/Database (new)" creates a child database of the page, shows it, and it survives a reload', async ({ app }) => {
		const doc = await newDoc();
		await openDoc(app, doc.id);

		await slash(app, 'data', 'Database (new)');
		const embed = embedsOf(app);
		await expect(embed).toHaveCount(1);
		await expect(embed).toHaveAttribute('data-state', 'ready');
		const dbId = (await embed.getAttribute('data-database-id'))!;
		track(dbId);
		await expect(app).toHaveURL(new RegExp(`/p/${doc.id}$`)); // the reader stays on the page

		// server: a database page that is a child of this page, saved in the document
		const db = await getPage(dbId);
		expect(db).toMatchObject({ kind: 'database', parent_id: doc.id, trashed_at: null });
		const saved = await savedDoc(doc.id, (d) => walk(d, 'databaseView').length === 1);
		expect(walk(saved, 'databaseView')[0]!.attrs).toMatchObject({ id: dbId });
		// the embed shows the real database: its own views, an empty table, "New" works and is saved to THAT database
		await expect(embed.getByTestId('db-embed-title')).toHaveText('Untitled');
		await expect(embed.getByTestId('db-embed-rows')).toHaveText('0 rows');
		await embed.getByTestId('db-new-row').click();
		await expect.poll(async () => (await rowsOf(dbId)).length).toBe(1);

		await reload(app);
		await expect(readyEmbed(app, dbId)).toHaveCount(1);
		await expect(embedFor(app, dbId).getByTestId('db-embed-rows')).toHaveText('1 row');
	});

	test('"/Database (linked)" lists only databases; picking one shows it, and editing a cell inside the embed is saved', async ({ app }) => {
		const db = await newDb(3);
		const noise = await newDoc(undefined, `${db.title} (a document, not a database)`);
		const doc = await newDoc();
		await openDoc(app, doc.id);
		await expect(app.getByTestId('tree-item').first()).toBeAttached({ timeout: 15_000 }); // the sidebar list the picker reads has arrived

		await slash(app, 'linked', 'Database (linked)');
		const picker = app.getByTestId('db-picker');
		await expect(picker).toBeVisible();
		await expect(app.getByTestId('db-picker-input')).toBeFocused();
		await app.getByTestId('db-picker-input').fill(db.title);
		const items = app.getByTestId('db-picker-item');
		await expect(items).toHaveCount(1); // the document with a similar title is not offered
		await expect(items.first()).toContainText(db.title);
		expect(noise.id).not.toBe(db.id);
		await app.keyboard.press('Enter');
		await expect(picker).toHaveCount(0);

		const embed = readyEmbed(app, db.id);
		await expect(embed).toHaveCount(1);
		await expect(embed.getByTestId('db-embed-title')).toHaveText(db.title);
		await expect(embed.getByTestId('db-embed-rows')).toHaveText('3 rows');
		await expect(embed.getByTestId('db-embed-open')).toHaveAttribute('href', `/p/${db.id}`);
		await savedDoc(doc.id, (d) => walk(d, 'databaseView').some((n) => n.attrs?.id === db.id));

		// edit a cell inside the embed: it is saved to the database through the API
		const first = embed.getByTestId('cell-title').first();
		await expect(first).toHaveValue(`${db.title} row 1`);
		await first.fill('Edited in the embed');
		await first.press('Tab');
		await expect.poll(async () => (await rowsOf(db.id)).map((r) => r.props.title)).toContain('Edited in the embed');

		await reload(app);
		await expect(embedFor(app, db.id).getByTestId('cell-title').first()).toHaveValue('Edited in the embed');
	});

	test('the picker closes with Escape (focus back in the editor) and with a click elsewhere, and says so when nothing matches', async ({ app }) => {
		const doc = await newDoc();
		await openDoc(app, doc.id);
		await expect(app.getByTestId('tree-item').first()).toBeAttached({ timeout: 15_000 });
		await slash(app, 'linked', 'Database (linked)');
		await app.getByTestId('db-picker-input').fill('zzzz-no-such-database');
		await expect(app.getByTestId('db-picker-empty')).toContainText('No database matches');
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-picker')).toHaveCount(0);
		await expect(editorOf(app)).toBeFocused();
		expect(walk((await getPage(doc.id)).content, 'databaseView')).toHaveLength(0);

		await slash(app, 'linked', 'Database (linked)');
		await expect(app.getByTestId('db-picker')).toBeVisible();
		await app.getByTestId('title').click();
		await expect(app.getByTestId('db-picker')).toHaveCount(0);
	});
});

// ====================================================================================================== views, rows
test.describe('inside the embed', () => {
	test('switching the view tab shows that layout, is remembered by the document, and a reload keeps it', async ({ app }) => {
		const db = await newDb(3);
		const doc = await newDoc(docOf(para('intro'), embedNode(db.id), para('outro')));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await expect(embed.getByTestId('table-view')).toBeVisible();
		await embed.getByTestId('db-tab-l1').click();
		await expect(embed.getByTestId('list-view')).toBeVisible();
		await expect(embed.getByTestId('table-view')).toHaveCount(0);
		await expect(embed.getByTestId('db-tab-l1')).toHaveAttribute('aria-selected', 'true');
		await savedDoc(doc.id, (d) => walk(d, 'databaseView')[0]?.attrs?.view === 'l1');

		await reload(app);
		await expect(readyEmbed(app, db.id).getByTestId('list-view')).toBeVisible();
		await expect(readyEmbed(app, db.id).getByTestId('db-tab-l1')).toHaveAttribute('aria-selected', 'true');
		// The tab choice belongs to the document: the database's own page still opens on its first view.
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('db-tab-t1')).toHaveAttribute('aria-selected', 'true');
		await expect(app.getByTestId('table-view')).toBeVisible();
	});

	test('a row opens in a peek without touching the page address, and Escape closes it', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(embedNode(db.id), para()));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		const row = embed.getByTestId('row').first();
		await row.hover();
		await row.getByTestId('open-row').click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		expect(new URL(app.url()).search).toBe(''); // the address is the page's, not the row's
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-row-peek')).toHaveCount(0);
		await expect(embed).toHaveCount(1);
	});

	test('about ten rows are visible; "Show all" lifts the limit and "Show fewer" brings it back', async ({ app }) => {
		const db = await newDb(14);
		const doc = await newDoc(docOf(embedNode(db.id), para()));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await expect(embed.getByTestId('row')).toHaveCount(14);
		const panel = embed.getByTestId('db-panel');
		await expect(panel).toHaveAttribute('data-capped', '');
		expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true); // it scrolls inside
		const all = embed.getByTestId('db-embed-showall');
		await expect(all).toHaveText('Show all 14');
		await all.click();
		await expect(panel).not.toHaveAttribute('data-capped', '');
		expect(await panel.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
		await expect(all).toHaveText('Show fewer');
		await all.click();
		await expect(panel).toHaveAttribute('data-capped', '');

		const few = await newDb(3);
		const doc2 = await newDoc(docOf(embedNode(few.id), para()));
		await openDoc(app, doc2.id);
		await expect(readyEmbed(app, few.id)).toHaveCount(1);
		await expect(embedFor(app, few.id).getByTestId('db-embed-showall')).toHaveCount(0); // nothing to show
	});
});

// ====================================================================================================== states
test.describe('states', () => {
	test('while the data loads a skeleton shows, then the database', async ({ app }) => {
		const db = await newDb(1);
		const doc = await newDoc(docOf(embedNode(db.id)));
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		await app.route(`**/api/pages/${db.id}/rows`, async (route) => {
			await gate;
			await route.continue();
		});
		await openDoc(app, doc.id);
		await expect(embedFor(app, db.id)).toHaveAttribute('data-state', 'loading');
		await expect(embedFor(app, db.id)).toHaveAttribute('aria-busy', 'true');
		release();
		await expect(embedFor(app, db.id)).toHaveAttribute('data-state', 'ready');
	});

	test('a trashed database reads "Database unavailable"; Remove takes the block out of the page and keeps the database in the trash', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(para('keep me'), embedNode(db.id), para('and me')));
		await ok(await me.delete(`/api/pages/${db.id}`));
		await openDoc(app, doc.id);
		const embed = embedFor(app, db.id);
		await expect(embed).toHaveAttribute('data-state', 'unavailable');
		await expect(embed).toHaveAttribute('data-reason', 'trashed');
		await expect(embed.getByTestId('db-embed-title')).toHaveText('Database unavailable');
		await expect(embed.getByTestId('db-embed-reason')).toContainText('trash');
		await expect(embed.getByTestId('table-view')).toHaveCount(0);

		await embed.getByTestId('db-embed-remove').click();
		await expect(embedsOf(app)).toHaveCount(0);
		await expect(editorOf(app)).toContainText('keep me');
		const saved = await savedDoc(doc.id, (d) => walk(d, 'databaseView').length === 0);
		expect(JSON.stringify(saved)).toContain('keep me');
		expect((await getPage(db.id)).trashed_at).not.toBeNull(); // the database itself was not touched
	});

	test('a deleted database and an id that is not a database are unavailable too', async ({ app }) => {
		const db = await newDb(1);
		const asDoc = await newDoc();
		const doc = await newDoc(docOf(embedNode(db.id), embedNode(asDoc.id)));
		await ok(await me.delete(`/api/pages/${db.id}`));
		await ok(await me.delete(`/api/pages/${db.id}?permanent=1`));
		await openDoc(app, doc.id);
		await expect(embedFor(app, db.id)).toHaveAttribute('data-state', 'unavailable');
		await expect(embedFor(app, db.id)).toHaveAttribute('data-reason', 'missing');
		await expect(embedFor(app, asDoc.id)).toHaveAttribute('data-state', 'unavailable');
		await expect(embedFor(app, asDoc.id)).toHaveAttribute('data-reason', 'not-database');
	});

	test('a failed request is an inline error with "Try again", not a broken page', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(embedNode(db.id)));
		let fail = true;
		await app.route(`**/api/pages/${db.id}/rows`, (route) => (fail ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }) : route.continue()));
		await openDoc(app, doc.id);
		const embed = embedFor(app, db.id);
		await expect(embed).toHaveAttribute('data-state', 'error');
		await expect(embed.getByTestId('db-embed-reason')).toHaveText('boom');
		await expect(editorOf(app)).toBeVisible(); // the rest of the page works
		fail = false;
		await embed.getByTestId('db-embed-retry').click();
		await expect(embedFor(app, db.id)).toHaveAttribute('data-state', 'ready');
		await expect(embedFor(app, db.id).getByTestId('row')).toHaveCount(2);
	});

	test('a locked host page shows the database read-only: no edits, no New, no Remove, and the tab is not saved', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(embedNode(db.id, 'l1')));
		await ok(await me.put(`/api/pages/${doc.id}/settings`, { data: { locked: true } }));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await expect(embed).toHaveAttribute('data-readonly', '');
		await expect(embed.getByTestId('db-embed-readonly')).toContainText('this page is locked');
		await expect(embed.getByTestId('db-new-row')).toHaveCount(0);
		await expect(embed.getByTestId('db-embed-remove')).toHaveCount(0);
		await expect(embed.getByTestId('db-embed-handle')).toHaveCount(0);

		await embed.getByTestId('db-tab-t1').click(); // looking around is fine ...
		await expect(embed.getByTestId('table-view')).toBeVisible();
		await expect(embed.getByTestId('cell-title').first()).toHaveAttribute('readonly', '');
		await app.waitForTimeout(1500); // ... but nothing is written (the document would answer 423)
		expect(walk((await getPage(doc.id)).content, 'databaseView')[0]!.attrs).toMatchObject({ id: db.id, view: 'l1' });
		expect((await rowsOf(db.id)).map((r) => r.props.title)).toEqual([`${db.title} row 1`, `${db.title} row 2`]);

		// unlocking the page makes the same embed editable again
		await ok(await me.put(`/api/pages/${doc.id}/settings`, { data: { locked: false } }));
		await reload(app);
		await expect(readyEmbed(app, db.id)).not.toHaveAttribute('data-readonly', '');
		await expect(readyEmbed(app, db.id).getByTestId('db-new-row')).toBeVisible();
	});

	test('a locked database is read-only inside an editable page, and says it is the database', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(embedNode(db.id)));
		await ok(await me.put(`/api/pages/${db.id}/settings`, { data: { locked: true } }));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await expect(embed.getByTestId('db-embed-readonly')).toContainText('this database is locked');
		await expect(embed.getByTestId('db-new-row')).toHaveCount(0);
		await expect(embed.getByTestId('cell-title').first()).toHaveAttribute('readonly', '');
		await expect(embed.getByTestId('db-embed-remove')).toBeVisible(); // the block can still be removed from the (unlocked) page
	});
});

// ====================================================================================================== security
test.describe('another user', () => {
	test('cannot see a database through an embed: the block reads "unavailable" and none of its data reaches the page', async ({ app, browser }) => {
		const db = await newDb(2, uniq('secret-db'));
		const theirs = await newDb(1, uniq('their-db'), other);
		// the other user's document embeds BOTH a database of mine and one of their own (the control)
		const doc = await newDoc(docOf(embedNode(db.id), embedNode(theirs.id)), uniq('their-doc'), other);

		// the server refuses: 404, exactly like an id that does not exist
		expect((await other.get(`/api/pages/${db.id}`)).status()).toBe(404);
		expect((await other.get(`/api/pages/${db.id}/rows`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${db.id}/rows`)).status()).toBe(200);

		const jar = await signedIn(OTHER);
		const context = await browser.newContext({ baseURL: BASE, storageState: await jar.storageState() });
		await jar.dispose();
		const page = await context.newPage();
		const problems: string[] = [];
		page.on('pageerror', (e) => problems.push(e.message));
		await go(page, `/p/${doc.id}`);
		await expect(editorOf(page)).toBeVisible();
		await expect(embedFor(page, theirs.id)).toHaveAttribute('data-state', 'ready'); // control: their own database works
		const mine = embedFor(page, db.id);
		await expect(mine).toHaveAttribute('data-state', 'unavailable');
		await expect(mine).toHaveAttribute('data-reason', 'missing');
		await expect(mine.getByTestId('db-embed-title')).toHaveText('Database unavailable');
		expect(await page.content()).not.toContain(db.title); // not its title, not a row
		expect(problems).toEqual([]);
		await context.close();

		// mutation 1: answer the other user's two requests with MY database (as a server without the owner check would).
		// The embed then shows it, so "unavailable" above really comes from the server's 404 and is not hard-coded.
		const leaked = await browser.newContext({ baseURL: BASE, storageState: await (await signedIn(OTHER)).storageState() });
		const spy = await leaked.newPage();
		const pageBody = await (await me.get(`/api/pages/${db.id}`)).text();
		const rowsBody = await (await me.get(`/api/pages/${db.id}/rows`)).text();
		await spy.route(`**/api/pages/${db.id}`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: pageBody }));
		await spy.route(`**/api/pages/${db.id}/rows`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: rowsBody }));
		await go(spy, `/p/${doc.id}`);
		await expect(embedFor(spy, db.id)).toHaveAttribute('data-state', 'ready');
		await expect(embedFor(spy, db.id).getByTestId('db-embed-title')).toHaveText(db.title);
		await leaked.close();

		// mutation 2: the very same block in MY document works, so the owner check is the only difference
		const mineDoc = await newDoc(docOf(embedNode(db.id)));
		await openDoc(app, mineDoc.id);
		await expect(embedFor(app, db.id)).toHaveAttribute('data-state', 'ready');
	});

	test('a document that embeds somebody else\u2019s database never appears in "Linked from" of that database', async () => {
		const db = await newDb(1);
		const theirDoc = await newDoc(docOf(embedNode(db.id)), uniq('their-link'), other);
		expect((await ok<{ id: string }[]>(await me.get(`/api/pages/${db.id}/backlinks`))).map((l) => l.id)).not.toContain(theirDoc.id);
		expect((await other.get(`/api/pages/${db.id}/backlinks`)).status()).toBe(404);
	});

	test('a malformed id in a stored document is unavailable, makes no request and never becomes markup', async ({ app }) => {
		const bad = '"><img src=x onerror=alert(1)>';
		const doc = await newDoc();
		// the server stores whatever document it is given; the editor must still refuse the id
		await ok(await me.patch(`/api/pages/${doc.id}`, { data: { content: docOf(para('safe'), { type: 'databaseView', attrs: { id: bad, view: '<b>' } }) } }));
		const requests: string[] = [];
		app.on('request', (r) => r.url().includes('/api/pages/') && requests.push(r.url()));
		await openDoc(app, doc.id);
		await expect(editorOf(app)).toContainText('safe');
		expect(await editorOf(app).locator('img[src="x"]').count()).toBe(0);
		expect(requests.filter((u) => u.includes('onerror') || u.includes('%3E'))).toEqual([]);
		await expect(editorOf(app).locator('[data-testid="db-embed"]')).toHaveAttribute('data-reason', 'invalid');
	});
});

// ====================================================================================================== walks documents
test.describe('Markdown, exports, backlinks, duplicate', () => {
	test('Markdown writes [[database:<id>]] on a line of its own and importing it brings the embed back', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(para('before'), embedNode(db.id, 'l1'), para('after')));
		const md = await (await me.get(`/api/pages/${doc.id}/export?format=md`)).text();
		expect(md).toContain(`before\n\n[[database:${db.id}]]\n\nafter`);

		const r = await me.post('/api/import/markdown', { multipart: { file: { name: 'embed.md', mimeType: 'text/markdown', buffer: Buffer.from(md) } } });
		const imported = await ok<P>(r);
		track(imported.id);
		const copy = await getPage(imported.id);
		expect(walk(copy.content, 'databaseView').map((n) => n.attrs)).toEqual([{ id: db.id }]);
		// and the importing page really shows the database
		await openDoc(app, imported.id);
		await expect(readyEmbed(app, db.id)).toHaveCount(1);
		expect(await (await me.get(`/api/pages/${imported.id}/export?format=md`)).text()).toContain(`[[database:${db.id}]]`);
	});

	test('HTML and text exports show one readable line, never markup or rows', async () => {
		const db = await newDb(2, uniq('exp-db'));
		const doc = await newDoc(docOf(para('hello'), embedNode(db.id)));
		const html = await (await me.get(`/api/pages/${doc.id}/export?format=html`)).text();
		expect(html).toMatch(/<span class="chip">Database: (\[database\]|[^<]+)<\/span>/);
		expect(html).not.toContain(`${db.title} row 1`);
		expect(html).not.toContain(db.id);
		const txt = await (await me.get(`/api/pages/${doc.id}/export?format=txt`)).text();
		expect(txt).toMatch(/hello\n\nDatabase: .+\n/);
		expect(txt).not.toContain(`${db.title} row 1`);
	});

	test('"Linked from" on the database lists the pages that embed it, follows trash and restore, and is absent when there are none', async ({ app }) => {
		const db = await newDb(1);
		const lonely = await newDb(1);
		const doc = await newDoc(docOf(embedNode(db.id)), uniq('embedding'));
		expect((await ok<{ id: string }[]>(await me.get(`/api/pages/${db.id}/backlinks`))).map((l) => l.id)).toEqual([doc.id]);

		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('backlinks')).toHaveAttribute('data-state', 'ready');
		await expect(app.getByTestId('backlink')).toHaveCount(1);
		await expect(app.getByTestId('backlink')).toHaveAttribute('data-page-id', doc.id);
		await app.getByTestId('backlink').click();
		await expect(app).toHaveURL(new RegExp(`/p/${doc.id}$`));
		await expect(readyEmbed(app, db.id)).toHaveCount(1);

		await go(app, `/p/${lonely.id}`);
		await expect(app.getByTestId('title')).toBeVisible();
		await expect(app.getByTestId('backlinks')).toHaveCount(0); // nothing links here: no block at all

		await ok(await me.delete(`/api/pages/${doc.id}`));
		expect(await ok<unknown[]>(await me.get(`/api/pages/${db.id}/backlinks`))).toEqual([]);
		await ok(await me.post(`/api/pages/${doc.id}/restore`));
		expect((await ok<{ id: string }[]>(await me.get(`/api/pages/${db.id}/backlinks`))).map((l) => l.id)).toEqual([doc.id]);
	});

	test('duplicating a page keeps the embed pointing at the same database', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(para('dup'), embedNode(db.id, 'l1')));
		const copy = await ok<P>(await me.post(`/api/pages/${doc.id}/duplicate`, { data: {} }));
		track(copy.id);
		const saved = await getPage(copy.id);
		expect(walk(saved.content, 'databaseView').map((n) => n.attrs)).toEqual([{ id: db.id, view: 'l1' }]);
		await openDoc(app, copy.id);
		await expect(readyEmbed(app, db.id)).toHaveCount(1);
		await expect.poll(async () => (await ok<{ id: string }[]>(await me.get(`/api/pages/${db.id}/backlinks`))).map((l) => l.id).sort()).toEqual([doc.id, copy.id].sort());
	});

	test('the embedded database stays out of the page\u2019s own search text', async () => {
		const db = await newDb(1, uniq('srch-db'));
		const needle = uniq('needleembed');
		const doc = await newDoc(docOf(para(needle), embedNode(db.id)));
		const hits = await ok<{ id: string }[]>(await me.get(`/api/search?q=${encodeURIComponent(db.title)}`));
		expect(hits.map((h) => h.id)).not.toContain(doc.id); // the embed's database title is not part of the page's own text
		const own = await ok<{ id: string }[]>(await me.get(`/api/search?q=${encodeURIComponent(needle)}`));
		expect(own.map((h) => h.id)).toContain(doc.id);
	});
});

// ====================================================================================================== keyboard, drag
test.describe('keyboard and dragging', () => {
	test('arrow keys select the block, Backspace removes it (the database is kept), and Tab moves in and out of it', async ({ app }) => {
		const db = await newDb(2);
		const doc = await newDoc(docOf(para('above'), embedNode(db.id), para('below')));
		await openDoc(app, doc.id);
		await expect(readyEmbed(app, db.id)).toHaveCount(1);

		// Tab from the text goes into the embed (not trapped), Shift+Tab comes back
		await editorOf(app).locator('p').first().click();
		await app.keyboard.press('End');
		await app.keyboard.press('Tab');
		await expect(embedFor(app, db.id).locator(':focus')).toHaveCount(1);
		await app.keyboard.press('Shift+Tab');
		await expect(editorOf(app)).toBeFocused();

		await app.keyboard.press('ArrowDown'); // the caret steps onto the block: it is selected, not entered
		await expect(app.locator('.db-embed-host.ProseMirror-selectednode')).toHaveCount(1);
		await app.keyboard.press('Backspace');
		await expect(embedsOf(app)).toHaveCount(0);
		await expect(editorOf(app)).toContainText('above');
		await expect(editorOf(app)).toContainText('below');
		await savedDoc(doc.id, (d) => walk(d, 'databaseView').length === 0);
		expect((await getPage(db.id)).trashed_at).toBeNull();
		expect(await rowsOf(db.id)).toHaveLength(2);
	});

	test('the title selects the block and the Remove button takes it out', async ({ app }) => {
		const db = await newDb(1);
		const doc = await newDoc(docOf(embedNode(db.id), para('after')));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await embed.getByTestId('db-embed-title').click();
		await expect(app.locator('.db-embed-host.ProseMirror-selectednode')).toHaveCount(1);
		await embed.getByTestId('db-embed-remove').click();
		await expect(embedsOf(app)).toHaveCount(0);
		await savedDoc(doc.id, (d) => walk(d, 'databaseView').length === 0);
		expect((await getPage(db.id)).trashed_at).toBeNull();
	});

	test('the handle drags the block below the next paragraph', async ({ app }) => {
		const db = await newDb(1);
		const doc = await newDoc(docOf(embedNode(db.id), para('first'), para('second')));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await expect(embed).toHaveCount(1);
		const handle = embed.getByTestId('db-embed-handle');
		const target = editorOf(app).locator('p', { hasText: 'second' });
		await handle.dragTo(target, { targetPosition: { x: 20, y: 18 } });
		await savedDoc(doc.id, (d) => (d.content ?? []).map((n) => n.type).join(',') === 'paragraph,paragraph,databaseView' || (d.content ?? []).map((n) => n.type).join(',') === 'paragraph,databaseView,paragraph');
		const types = ((await getPage(doc.id)).content?.content ?? []).map((n) => n.type);
		expect(types.indexOf('databaseView')).toBeGreaterThan(0); // it moved down from the top
		expect(types.filter((t) => t === 'databaseView')).toHaveLength(1);
	});
});

// ====================================================================================================== phone, colours
test.describe('phone width', () => {
	test('at 375 px the embed fits: no horizontal scroll of the page, controls reachable', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 800 });
		const db = await newDb(12);
		const doc = await newDoc(docOf(para('top'), embedNode(db.id), para('bottom')));
		await openDoc(app, doc.id);
		const embed = readyEmbed(app, db.id);
		await expect(embed).toHaveCount(1);
		await expect(embed.getByTestId('table-view')).toBeVisible();
		expect(await noPageOverflow(app)).toBe(true);
		const box = (await embed.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		await embed.getByTestId('db-embed-showall').click();
		await embed.getByTestId('db-tab-l1').click();
		await expect(embed.getByTestId('list-view')).toBeVisible();
		expect(await noPageOverflow(app)).toBe(true);
		await embed.getByTestId('db-filter').click();
		await expect(app.getByTestId('db-filter-popover')).toBeVisible();
		expect(await noPageOverflow(app)).toBe(true);
	});

	test('"Database (linked)" stays inside the screen at 375 px', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 700 });
		const doc = await newDoc();
		await openDoc(app, doc.id);
		await expect(app.getByTestId('tree-item').first()).toBeAttached({ timeout: 15_000 });
		await slash(app, 'linked', 'Database (linked)');
		const box = (await app.getByTestId('db-picker').boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.y + box.height).toBeLessThanOrEqual(700);
		expect(await noPageOverflow(app)).toBe(true);
	});
});

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('the embed (ready, with a toolbar menu open), its unavailable state and the picker are readable', async ({ app }) => {
			const db = await newDb(4);
			const gone = await newDb(1);
			const doc = await newDoc(docOf(embedNode(db.id), embedNode(gone.id), para()));
			await ok(await me.delete(`/api/pages/${gone.id}`));
			await openDoc(app, doc.id);
			const embed = readyEmbed(app, db.id);
			await expect(embed.getByTestId('table-view')).toBeVisible();
			await expect(embedFor(app, gone.id)).toHaveAttribute('data-state', 'unavailable');
			await expectTextReadable(app, scheme, '[data-testid="db-embed"][data-state="ready"]', 5);
			await expectTextReadable(app, scheme, '[data-testid="db-embed"][data-state="unavailable"]', 1);

			await embed.getByTestId('db-filter').click();
			await expect(app.getByTestId('db-filter-popover')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="db-filter-popover"]', 1);
			await expectReadable(app, scheme);
			await app.keyboard.press('Escape');

			// the embed's surface really is the colour scheme under test
			const bright = await embed.evaluate((el) => {
				const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
				g.fillStyle = getComputedStyle(el).backgroundColor;
				g.fillRect(0, 0, 1, 1);
				const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
				return (r! + gg! + b!) / 3;
			});
			expect(bright > 128 ? 'light' : 'dark').toBe(scheme);

			await slash(app, 'linked', 'Database (linked)');
			await expect(app.getByTestId('db-picker')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="db-picker"]', 1);
			await expectReadable(app, scheme);
		});

		test('a read-only embed (locked page) is readable', async ({ app }) => {
			const db = await newDb(2);
			const doc = await newDoc(docOf(embedNode(db.id)));
			await ok(await me.put(`/api/pages/${doc.id}/settings`, { data: { locked: true } }));
			await openDoc(app, doc.id);
			await expect(readyEmbed(app, db.id).getByTestId('db-embed-readonly')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="db-embed"]', 5);
		});
	});
}
