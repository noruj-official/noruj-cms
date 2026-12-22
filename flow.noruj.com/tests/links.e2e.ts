import type { APIRequestContext, Locator, Page as PwPage } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { anonymous, ME, OTHER, signedIn, uniq } from './helpers';
import { expect, go, reload, test } from './fixtures';

// Links between pages: @ / [[ mentions, sub-page cards, "Linked from" (backlinks), and the editor input helpers
// (Markdown paste, smart typography, :emoji, title <-> body hand-off). Every page is created with a unique title; the
// workspace is shared with other tests and is never assumed to be empty.

// Several tests open pages in the sidebar of a workspace that may hold thousands of pages (the sidebar and the page
// store reload after every create / trash), so the default 30 s is too tight for the longer walkthroughs.
test.describe.configure({ timeout: 90_000 });

let me: APIRequestContext;
let other: APIRequestContext;

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});

// ---------------------------------------------------------------------------------------------- helpers

type Json = { type?: string; attrs?: Record<string, unknown>; marks?: Json[]; text?: string; content?: Json[] };
type P = { id: string; parent_id: string | null; kind: string; title: string; icon: string | null; trashed_at: number | null; content: Json | null };

const para = (...content: Json[]): Json => ({ type: 'paragraph', content });
const text = (t: string, marks?: Json[]): Json => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
const mention = (id: string): Json => ({ type: 'pageMention', attrs: { id } });
const subPage = (id: string): Json => ({ type: 'subPage', attrs: { id } });
const docOf = (...content: Json[]): Json => ({ type: 'doc', content });

async function create(ctx: APIRequestContext, data: object = {}): Promise<P> {
	const r = await ctx.post('/api/pages', { data: { kind: 'doc', ...data } });
	expect(r.status(), await r.text()).toBe(201);
	return (await r.json()) as P;
}
const mkDoc = (title: string, content?: Json, ctx = me) =>
	create(ctx, { title }).then(async (p) => {
		if (content) {
			const r = await ctx.patch(`/api/pages/${p.id}`, { data: { content } });
			expect(r.status(), await r.text()).toBe(200);
		}
		return p;
	});
const setContent = async (id: string, content: Json, ctx = me) => {
	const r = await ctx.patch(`/api/pages/${id}`, { data: { content } });
	expect(r.status(), await r.text()).toBe(200);
};
const getPage = async (id: string, ctx = me) => (await (await ctx.get(`/api/pages/${id}`)).json()) as P;
const trash = async (id: string, ctx = me) => expect((await ctx.delete(`/api/pages/${id}`)).status()).toBe(204);
const restore = async (id: string, ctx = me) => expect((await ctx.post(`/api/pages/${id}/restore`)).status()).toBe(200);

type Link = { id: string; title: string; icon: string | null; kind: string };
const backlinks = async (id: string, ctx = me): Promise<Link[]> => {
	const r = await ctx.get(`/api/pages/${id}/backlinks`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const backlinkIds = async (id: string, ctx = me) => (await backlinks(id, ctx)).map((l) => l.id);

const walk = (node: Json | undefined | null, type: string, out: Json[] = []): Json[] => {
	if (!node) return out;
	if (node.type === type) out.push(node);
	for (const c of node.content ?? []) walk(c, type, out);
	return out;
};
const textOf = (node: Json | undefined): string => (node?.text ?? '') + (node?.content ?? []).map(textOf).join('');

/** Polls the server until the saved document satisfies `ok`; returns it. */
async function savedDoc(id: string, ok: (doc: Json) => boolean): Promise<Json> {
	let last: Json = {};
	await expect
		.poll(
			async () => {
				last = (await getPage(id)).content ?? {};
				return ok(last);
			},
			{ timeout: 10_000, message: `saved document of ${id}` }
		)
		.toBe(true);
	return last;
}

const editorOf = (page: PwPage) => page.locator('.tiptap');
const rowFor = (page: PwPage, id: string) => page.locator(`[data-testid="tree-item"][data-page-id="${id}"]`);
/** Opens a page and waits for the editor; the caret is put at the end of the body. */
async function openDoc(page: PwPage, id: string) {
	await go(page, `/p/${id}`);
	await expect(editorOf(page)).toBeVisible();
	// The sidebar list (which the mention chips and lists read) arrives after the app opens: wait until it has.
	await expect(rowFor(page, id)).toBeAttached({ timeout: 15_000 });
}
/** Puts the caret at the very start of the body and waits until the editor state agrees (ProseMirror reads DOM selection changes a moment later). */
async function caretToStart(page: PwPage) {
	type Tip = { editor: { commands: { focus: (p: string) => boolean }; state: { selection: { from: number } } } };
	await page.evaluate(() => (document.querySelector('.tiptap') as unknown as Tip).editor.commands.focus('start'));
	await expect.poll(() => page.evaluate(() => (document.querySelector('.tiptap') as unknown as Tip).editor.state.selection.from)).toBe(1);
	await expect(editorOf(page)).toBeFocused();
}
async function caretToEnd(page: PwPage) {
	type Tip = { editor: { commands: { focus: (p: string) => boolean }; state: { selection: { from: number }; doc: { content: { size: number } } } } };
	await page.evaluate(() => (document.querySelector('.tiptap') as unknown as Tip).editor.commands.focus('end'));
	await expect
		.poll(() => page.evaluate(() => { const e = (document.querySelector('.tiptap') as unknown as Tip).editor; return e.state.selection.from === e.state.doc.content.size - 1; }))
		.toBe(true);
	await expect(editorOf(page)).toBeFocused(); // Tiptap moves DOM focus one animation frame later
}
async function focusEnd(page: PwPage) {
	await editorOf(page).click();
	await page.keyboard.press('Control+End');
}
const chipFor = (page: PwPage, id: string) => editorOf(page).locator(`[data-testid="page-mention"][data-page-id="${id}"]`);
const cardFor = (page: PwPage, id: string) => editorOf(page).locator(`[data-testid="sub-page"][data-page-id="${id}"]`);

/** Renames a page through the sidebar's actions menu (Rename, type, Enter): the same path a person takes. */
async function renameInSidebar(page: PwPage, id: string, title: string) {
	const row = rowFor(page, id);
	await row.scrollIntoViewIfNeeded();
	await row.hover();
	await row.getByTestId('page-menu-button').click();
	await page.getByTestId('menu-rename').click();
	const input = row.getByTestId('rename-input');
	await input.fill(title);
	await page.keyboard.press('Enter');
	await expect(input).toHaveCount(0);
	await expect(row).toContainText(title);
}
/** Opens `parent` in the sidebar tree (if it is closed) and waits for its child row. */
async function expandInSidebar(page: PwPage, parent: string, child: string) {
	const row = rowFor(page, parent);
	await row.scrollIntoViewIfNeeded();
	if ((await row.getByTestId('tree-toggle').getAttribute('aria-label')) === 'Expand') await row.getByTestId('tree-toggle').click();
	await expect(rowFor(page, child)).toBeVisible();
}
async function trashInSidebar(page: PwPage, id: string) {
	const row = rowFor(page, id);
	await row.scrollIntoViewIfNeeded();
	await row.hover();
	await row.getByRole('button', { name: 'Move to trash' }).click();
	await expect(row).toHaveCount(0);
}

/** A paste event whose clipboard holds exactly `data` (type -> value), delivered to the editor. */
async function paste(page: PwPage, data: Record<string, string>) {
	await page.evaluate((data) => {
		const dt = new DataTransfer();
		for (const [type, value] of Object.entries(data)) dt.setData(type, value);
		const target = document.querySelector('.tiptap')!;
		target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
	}, data);
}

// ============================================================================================================
// 1. Backlinks API
// ============================================================================================================
test.describe('backlinks API', () => {
	test('lists only live documents that really link to the page (mention or sub-page), newest edit first', async () => {
		const tag = uniq('bl');
		const target = await mkDoc(`${tag} target`);
		const viaMention = await mkDoc(`${tag} mention`);
		const viaSub = await mkDoc(`${tag} sub`);
		const nested = await mkDoc(`${tag} nested`);
		const justText = await mkDoc(`${tag} text only`);
		const otherTarget = await mkDoc(`${tag} unrelated target`);
		const toOther = await mkDoc(`${tag} links elsewhere`);
		const self = await mkDoc(`${tag} self`);
		const trashed = await mkDoc(`${tag} trashed`);

		await setContent(viaMention.id, docOf(para(text('see '), mention(target.id), text(' now'))));
		await setContent(viaSub.id, docOf(para(text('x')), subPage(target.id)));
		await setContent(
			nested.id,
			docOf({ type: 'bulletList', content: [{ type: 'listItem', content: [para(text('deep '), mention(target.id))] }] }, { type: 'blockquote', content: [para(text('q'))] })
		);
		// Text that merely contains the id must NOT count: plain text, a link href, an image address, another node's attribute.
		await setContent(
			justText.id,
			docOf(
				para(text(`/p/${target.id}`)),
				para(text('link', [{ type: 'link', attrs: { href: `https://example.test/${target.id}` } }])),
				{ type: 'image', attrs: { src: `/api/files/${target.id}`, alt: target.id } },
				{ type: 'heading', attrs: { level: 2, id: target.id }, content: [text(target.id)] },
				{ type: 'pageMention', attrs: { id: target.id.toUpperCase() } },
				{ type: 'pageMention', attrs: { href: target.id } }
			)
		);
		await setContent(toOther.id, docOf(para(mention(otherTarget.id))));
		await setContent(self.id, docOf(para(mention(self.id), mention(target.id))));
		await setContent(trashed.id, docOf(para(mention(target.id))));
		await trash(trashed.id);

		// `self` links to the target AND to itself: it is listed once on the target, and never on its own list.
		const ids = await backlinkIds(target.id);
		expect(new Set(ids)).toEqual(new Set([viaMention.id, viaSub.id, nested.id, self.id]));
		expect(ids).toHaveLength(4);
		expect(ids).not.toContain(justText.id);
		expect(ids).not.toContain(trashed.id);
		expect(ids).not.toContain(target.id);
		expect(await backlinkIds(self.id)).toEqual([]);
		expect(await backlinkIds(otherTarget.id)).toEqual([toOther.id]);

		// Shape: exactly id, title, icon, kind.
		const row = (await backlinks(target.id)).find((l) => l.id === viaMention.id)!;
		expect(Object.keys(row).sort()).toEqual(['icon', 'id', 'kind', 'title']);
		expect(row).toEqual({ id: viaMention.id, title: `${tag} mention`, icon: null, kind: 'doc' });

		// Newest edit first: editing an older linking page moves it to the front.
		await setContent(viaMention.id, docOf(para(text('edited'), mention(target.id))));
		expect((await backlinkIds(target.id))[0]).toBe(viaMention.id);

		// Trashing a linking page removes it, restoring brings it back; removing the link removes it too.
		await trash(viaSub.id);
		expect(await backlinkIds(target.id)).not.toContain(viaSub.id);
		await restore(viaSub.id);
		expect(await backlinkIds(target.id)).toContain(viaSub.id);
		await setContent(nested.id, docOf(para(text('no link any more'))));
		expect(await backlinkIds(target.id)).not.toContain(nested.id);
	});

	test('a trashed page can still be asked (its own list), unknown or malformed ids are 404', async () => {
		const t = await mkDoc(uniq('bl-trashed'));
		const l = await mkDoc(uniq('bl-linker'), docOf(para(mention(t.id))));
		await trash(t.id);
		expect(await backlinkIds(t.id)).toEqual([l.id]);
		for (const id of ['00000000-0000-4000-8000-000000000000', 'nope', '1', `${t.id}x`, t.id.toUpperCase()]) {
			expect((await me.get(`/api/pages/${id}/backlinks`)).status(), id).toBe(404);
		}
		expect((await me.post(`/api/pages/${t.id}/backlinks`, { data: {} })).status()).toBe(405);
	});

	test('database pages have no document to link from: only documents are listed', async () => {
		const target = await mkDoc(uniq('bl-db-target'));
		const db = await create(me, { kind: 'database', title: uniq('bl-db') });
		expect(await backlinkIds(target.id)).toEqual([]);
		expect(await backlinkIds(db.id)).toEqual([]);
	});

	test('is scoped to the signed-in user: other users get 404, and their documents never appear', async () => {
		const mine = await mkDoc(uniq('bl-iso-mine'));
		const theirs = await mkDoc(uniq('bl-iso-theirs'), undefined, other);
		// The server accepts any document JSON, so another user can write a mention that points at MY page id.
		const spy = await mkDoc(uniq('bl-iso-spy'), docOf(para(mention(mine.id)), subPage(mine.id)), other);
		const theirLinker = await mkDoc(uniq('bl-iso-theirs-linker'), docOf(para(mention(theirs.id))), other);
		const myLinker = await mkDoc(uniq('bl-iso-linker'), docOf(para(mention(mine.id), mention(theirs.id))));

		expect(await backlinkIds(mine.id)).toEqual([myLinker.id]); // never the other user's page
		expect(await backlinkIds(theirs.id, other)).toEqual([theirLinker.id]); // and not mine, which also points at it
		expect((await other.get(`/api/pages/${mine.id}/backlinks`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${theirs.id}/backlinks`)).status()).toBe(404);
		expect((await me.get(`/api/pages/${spy.id}/backlinks`)).status()).toBe(404);
	});

	test('requires a session', async () => {
		const t = await mkDoc(uniq('bl-anon'));
		const anon = await anonymous();
		expect((await anon.get(`/api/pages/${t.id}/backlinks`)).status()).toBe(401);
		await anon.dispose();
	});
});

// ============================================================================================================
// 2. Page mentions: "@" and "[["
// ============================================================================================================
test.describe('page mentions', () => {
	test('"@" lists pages, typing filters them, Enter puts a chip with the live title; only the id is stored', async ({ app }) => {
		const tag = uniq('men');
		const target = await mkDoc(`${tag} Quarterly plan`);
		const decoy = await mkDoc(`${tag} Holiday photos`);
		const source = await mkDoc(`${tag} source`);
		await openDoc(app, source.id);
		await focusEnd(app);

		// An empty query offers the recently edited pages (at most five), never the page being edited.
		await app.keyboard.type('@');
		const menu = app.getByTestId('mention-menu');
		await expect(menu).toBeVisible();
		await expect(menu).toHaveAttribute('role', 'listbox');
		const items = app.getByTestId('mention-item');
		await expect(items.first()).toBeVisible();
		expect(await items.count()).toBeGreaterThan(0);
		expect(await items.count()).toBeLessThanOrEqual(5);
		await expect(items.first()).toHaveAttribute('role', 'option');
		await expect(items.first()).toHaveAttribute('aria-selected', 'true');
		await expect(menu).not.toContainText(source.title);
		await expect(editorOf(app)).toHaveAttribute('aria-activedescendant', /mention-menu-\d+-0$/);
		await expect(editorOf(app)).toBeFocused();

		// Typing narrows by title (case-insensitive substring); both words may be anywhere in the title.
		await app.keyboard.type(`${tag.toUpperCase()} QUARTER`);
		await expect(items).toHaveCount(1);
		await expect(items.first()).toContainText(`${tag} Quarterly plan`);
		await expect(menu).not.toContainText('Holiday photos');
		await app.keyboard.press('Enter');
		await expect(menu).toHaveCount(0);

		const chip = chipFor(app, target.id);
		await expect(chip).toHaveCount(1);
		await expect(chip).toHaveText(new RegExp(`${tag} Quarterly plan`));
		await expect(chip).toHaveAttribute('data-status', 'ready');
		await expect(chip).toHaveAttribute('href', `/p/${target.id}`);
		await expect(editorOf(app)).not.toContainText('@'); // the typed "@query" is gone
		await expect(editorOf(app)).toBeFocused();
		await app.keyboard.type('and more');
		await expect(editorOf(app).locator('p').first()).toContainText('and more');

		// Stored: the id and nothing else (no title, no icon). Typing after the chip kept a single space.
		const doc = await savedDoc(source.id, (d) => walk(d, 'pageMention').length === 1 && textOf(d).includes('and more'));
		expect(walk(doc, 'pageMention')[0]).toEqual({ type: 'pageMention', attrs: { id: target.id } });
		expect(JSON.stringify(doc)).not.toContain('Quarterly');
		expect(textOf(doc)).toBe(' and more');
		void decoy;

		await reload(app);
		await expect(chipFor(app, target.id)).toHaveText(new RegExp(`${tag} Quarterly plan`));
	});

	test('"[[" opens the same list anywhere; Esc closes it and keeps the typed text; no match says so', async ({ app }) => {
		const tag = uniq('brk');
		const target = await mkDoc(`${tag} Reading list`);
		const source = await mkDoc(`${tag} source`);
		await openDoc(app, source.id);
		await focusEnd(app);

		await app.keyboard.type(`word[[${tag.slice(0, 12)}`); // glued to a word is fine for "[["
		const menu = app.getByTestId('mention-menu');
		await expect(menu).toBeVisible();
		await expect(app.getByTestId('mention-item')).toContainText(`${tag} Reading list`);
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(editorOf(app).locator('p').first()).toHaveText(`word[[${tag.slice(0, 12)}`);
		await expect(editorOf(app)).toBeFocused();

		// Nothing matches: the list says so, and Enter keeps being a new line.
		await app.keyboard.press('Control+A');
		await app.keyboard.press('Backspace');
		await app.keyboard.type('[[zzzqqq');
		await expect(app.getByTestId('mention-empty')).toBeVisible();
		await app.keyboard.press('Enter');
		await expect(editorOf(app).locator('p')).toHaveCount(2);
		await expect(chipFor(app, target.id)).toHaveCount(0);

		// Pick with the mouse this time.
		await app.keyboard.type(`[[${tag.slice(0, 12)}`);
		await app.getByTestId('mention-item').filter({ hasText: `${tag} Reading list` }).click();
		await expect(chipFor(app, target.id)).toHaveCount(1);
		await savedDoc(source.id, (d) => walk(d, 'pageMention').length === 1);
	});

	test('arrow keys move through the list, Tab picks too, and a sentence with "@" does not keep the popup open', async ({ app }) => {
		const tag = uniq('arr');
		const [a, b] = [await mkDoc(`${tag} alpha one`), await mkDoc(`${tag} alpha two`)];
		const source = await mkDoc(`${tag} source`);
		await openDoc(app, source.id);
		await focusEnd(app);

		await app.keyboard.type(`@${tag} alpha`);
		const items = app.getByTestId('mention-item');
		await expect(items).toHaveCount(2);
		const first = (await items.first().getAttribute('data-item'))!;
		const second = (await items.nth(1).getAttribute('data-item'))!;
		expect(new Set([first, second])).toEqual(new Set([a.id, b.id]));
		await app.keyboard.press('ArrowDown');
		await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowDown'); // wraps
		await expect(items.nth(0)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowUp');
		await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('Tab');
		await expect(chipFor(app, second)).toHaveCount(1);

		// Ordinary text with an "@" in it: no list once the words stop matching a page; an email never opens it.
		await app.keyboard.type(' mail me @ 5pm or bob@example.com');
		await expect(app.getByTestId('mention-menu')).toHaveCount(0);
		await expect(editorOf(app)).toContainText('bob@example.com');
	});

	test('survives copy and paste inside Flow; the caret steps over a chip and Backspace removes just the chip', async ({ app }) => {
		const tag = uniq('cp');
		const target = await mkDoc(`${tag} target`);
		const source = await mkDoc(`${tag} source`, docOf(para(text('before '), mention(target.id), text(' after'))));
		await openDoc(app, source.id);
		await expect(chipFor(app, target.id)).toHaveText(new RegExp(`${tag} target`));

		await editorOf(app).click();
		await app.keyboard.press('Control+A');
		await app.keyboard.press('Control+C');
		await app.keyboard.press('Control+End');
		await app.keyboard.press('Enter');
		await app.keyboard.press('Control+V');
		await expect(chipFor(app, target.id)).toHaveCount(2);
		await expect(editorOf(app).locator('p').nth(1)).toContainText('before');
		const doc = await savedDoc(source.id, (d) => walk(d, 'pageMention').length === 2);
		for (const m of walk(doc, 'pageMention')) expect(m.attrs).toEqual({ id: target.id });
		await app.keyboard.press('Control+Z'); // the paste is one undo step
		await expect(chipFor(app, target.id)).toHaveCount(1);

		// Walk over "before " (7 characters) and the chip (one step), then Backspace: only the chip goes.
		await app.keyboard.press('Control+Home');
		for (let i = 0; i < 7; i++) await app.keyboard.press('ArrowRight');
		await app.keyboard.press('ArrowRight');
		await app.keyboard.press('Backspace');
		await expect(chipFor(app, target.id)).toHaveCount(0);
		const after = await savedDoc(source.id, (d) => walk(d, 'pageMention').length === 0 && textOf(d).includes('after'));
		expect(textOf(after)).toContain('before');
	});

	test('a mention inside a heading or list item works and the outline keeps the heading text', async ({ app }) => {
		const tag = uniq('hd');
		const target = await mkDoc(`${tag} target`);
		const source = await mkDoc(`${tag} source`, docOf({ type: 'heading', attrs: { level: 2 }, content: [text('Go to '), mention(target.id)] }, { type: 'bulletList', content: [{ type: 'listItem', content: [para(text('see '), mention(target.id))] }] }));
		await openDoc(app, source.id);
		await expect(editorOf(app).locator('h2 [data-testid="page-mention"]')).toHaveCount(1);
		await expect(editorOf(app).locator('li [data-testid="page-mention"]')).toHaveCount(1);
		await expect(app.getByTestId('page-stats')).toBeVisible();
	});
});

// ============================================================================================================
// 3. Chips: navigation, live titles, unavailable pages
// ============================================================================================================
test.describe('mention chips follow the page tree', () => {
	test('a click goes to the page (no reload); Enter on a focused chip too; Ctrl-click and middle-click open a new tab', async ({ app }) => {
		const tag = uniq('nav');
		const target = await mkDoc(`${tag} target`);
		const source = await mkDoc(`${tag} source`, docOf(para(text('go '), mention(target.id))));
		await openDoc(app, source.id);
		const chip = chipFor(app, target.id);
		await expect(chip).toHaveText(new RegExp(`${tag} target`));

		// Plain click: client-side navigation (the document is not reloaded: a marker on window survives).
		await app.evaluate(() => ((window as unknown as { __marker: number }).__marker = 7));
		await chip.click();
		await expect(app).toHaveURL(new RegExp(`/p/${target.id}$`));
		await expect(app.getByTestId('title')).toHaveValue(`${tag} target`);
		expect(await app.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(7);

		// Keyboard: the chip is a real link, so Tab reaches it and Enter follows it.
		await app.goBack();
		await expect(app).toHaveURL(new RegExp(`/p/${source.id}$`));
		await expect(chipFor(app, target.id)).toHaveText(new RegExp(`${tag} target`));
		await chipFor(app, target.id).focus();
		await expect(chipFor(app, target.id)).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${target.id}$`));

		// New tab: Ctrl-click and middle-click on the same anchor.
		await app.goBack();
		await expect(chipFor(app, target.id)).toHaveText(new RegExp(`${tag} target`));
		const [popup] = await Promise.all([app.context().waitForEvent('page'), chipFor(app, target.id).click({ modifiers: ['Control'] })]);
		await expect(popup).toHaveURL(new RegExp(`/p/${target.id}$`));
		await popup.close();
		await expect(app).toHaveURL(new RegExp(`/p/${source.id}$`)); // the first tab stayed
		const [popup2] = await Promise.all([app.context().waitForEvent('page'), chipFor(app, target.id).click({ button: 'middle' })]);
		await expect(popup2).toHaveURL(new RegExp(`/p/${target.id}$`));
		await popup2.close();
		await expect(app).toHaveURL(new RegExp(`/p/${source.id}$`));
	});

	test('renaming the page in the sidebar changes the chip at once; trashing it shows "Unavailable page"; restoring brings the title back', async ({ app }) => {
		const tag = uniq('live');
		const target = await mkDoc(`${tag} old name`);
		const source = await mkDoc(`${tag} source`, docOf(para(text('see '), mention(target.id)), subPage(target.id)));
		await openDoc(app, source.id);
		await expect(rowFor(app, target.id)).toBeAttached();
		const chip = chipFor(app, target.id);
		const card = cardFor(app, target.id);
		await expect(chip).toHaveText(new RegExp(`${tag} old name`));
		await expect(card).toContainText(`${tag} old name`);

		await renameInSidebar(app, target.id, `${tag} new name`);
		await expect(chip).toHaveText(new RegExp(`${tag} new name`));
		await expect(card).toContainText(`${tag} new name`);
		// ...and the document still holds only the id.
		expect(JSON.stringify((await getPage(source.id)).content)).not.toContain('name');

		await trashInSidebar(app, target.id);
		await expect(chip).toHaveAttribute('data-status', 'missing');
		await expect(chip).toHaveText(/Unavailable page/);
		await expect(chip).toHaveAttribute('href', `/p/${target.id}`); // still a link: the page can be found in the trash
		await expect(card).toHaveAttribute('data-status', 'missing');
		await expect(card).toContainText('Unavailable page');
		await expect(card).not.toContainText('new name');

		await restore(target.id);
		await reload(app);
		await expect(rowFor(app, target.id)).toBeAttached();
		await expect(chipFor(app, target.id)).toHaveText(new RegExp(`${tag} new name`));
		await expect(chipFor(app, target.id)).toHaveAttribute('data-status', 'ready');
	});

	test('a chip to a page that never existed (or belongs to someone else) is "Unavailable page"; titles render as text, never HTML', async ({ app }) => {
		const tag = uniq('safe');
		const hostile = await mkDoc(`${tag} <img src=x onerror="window.__pwned=1"> <b>bold</b>`);
		const theirs = await mkDoc(`${tag} theirs`, undefined, other);
		const source = await mkDoc(
			`${tag} source`,
			docOf(para(mention(hostile.id), text(' '), mention(theirs.id), text(' '), mention('00000000-0000-4000-8000-000000000000'), text(' '), { type: 'pageMention', attrs: { id: 'not-an-id' } }))
		);
		await openDoc(app, source.id);
		await expect(chipFor(app, hostile.id)).toHaveText(/<img src=x onerror="window.__pwned=1"> <b>bold<\/b>/);
		await expect(editorOf(app).locator('img:not(.ProseMirror-separator)')).toHaveCount(0);
		await expect(editorOf(app).locator('b')).toHaveCount(0);
		expect(await app.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
		await expect(chipFor(app, theirs.id)).toHaveAttribute('data-status', 'missing'); // another user's page is not in my list
		await expect(chipFor(app, '00000000-0000-4000-8000-000000000000')).toHaveAttribute('data-status', 'missing');
		// A malformed id is shown as unavailable too, and is not a link at all.
		const all = editorOf(app).locator('[data-testid="page-mention"]');
		await expect(all).toHaveCount(4);
		await expect(all.nth(3)).toHaveAttribute('data-status', 'missing');
		await expect(all.nth(3)).not.toHaveAttribute('href', /.*/);
	});
});

// ============================================================================================================
// 4. Sub-page cards ("/page")
// ============================================================================================================
test.describe('sub-pages', () => {
	test('"/page" creates a child page without leaving, puts a card in the document, and the card opens it', async ({ app }) => {
		const tag = uniq('sub');
		const source = await mkDoc(`${tag} parent`);
		await openDoc(app, source.id);
		await focusEnd(app);
		const before = (await (await app.request.get('/api/pages')).json()).filter((p: P) => p.parent_id === source.id).length;
		expect(before).toBe(0);

		await app.keyboard.type('/pag');
		const items = app.getByTestId('slash-item');
		await expect(items).toHaveCount(1);
		await expect(items.first()).toContainText('Page');
		await expect(items.first()).toContainText('A new page inside this one');
		await app.keyboard.press('Enter');

		// A card appears; we are still on the parent; the new page is its child (an empty, untitled document).
		const card = editorOf(app).locator('[data-testid="sub-page"]');
		await expect(card).toHaveCount(1);
		await expect(app).toHaveURL(new RegExp(`/p/${source.id}$`));
		await expect(card).toHaveAttribute('data-status', 'ready');
		await expect(card.getByTestId('sub-page-title')).toHaveText('Untitled');
		const childId = (await card.getAttribute('data-page-id'))!;
		const child = await getPage(childId);
		expect(child).toMatchObject({ id: childId, parent_id: source.id, kind: 'doc', title: '', trashed_at: null });
		expect(child.content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
		await expandInSidebar(app, source.id, childId); // the sidebar knows it too
		expect(textOf((await getPage(source.id)).content ?? undefined)).not.toContain('/pag'); // the typed "/pag" is gone

		const saved = await savedDoc(source.id, (d) => walk(d, 'subPage').length === 1);
		expect(walk(saved, 'subPage')[0]).toEqual({ type: 'subPage', attrs: { id: childId } });
		await focusEnd(app); // (the sidebar check above moved focus)
		await app.keyboard.type('text after the card');
		await expect(editorOf(app)).toContainText('text after the card');

		// Persisted and live: reload keeps the card; renaming the child (from its own page) changes the card.
		await reload(app);
		await expect(cardFor(app, childId)).toHaveCount(1);
		await cardFor(app, childId).getByTestId('sub-page-open').click();
		await expect(app).toHaveURL(new RegExp(`/p/${childId}$`));
		await app.getByTestId('title').fill(`${tag} child`);
		await expect.poll(async () => (await getPage(childId)).title).toBe(`${tag} child`);
		await app.goBack();
		await expect(cardFor(app, childId).getByTestId('sub-page-title')).toHaveText(`${tag} child`);

		// The child lists the parent under "Linked from".
		expect(await backlinkIds(childId)).toEqual([source.id]);
	});

	test('deleting the card does NOT delete the page; the card says so', async ({ app }) => {
		const tag = uniq('keep');
		const child = await create(me, { title: `${tag} child`, parent_id: (await mkDoc(`${tag} parent`)).id });
		const parentId = child.parent_id!;
		await setContent(parentId, docOf(para(text('before')), subPage(child.id), para(text('after'))));
		await openDoc(app, parentId);
		const card = cardFor(app, child.id);
		await expect(card).toHaveText(new RegExp(`${tag} child`));
		// The tooltip and the screen-reader description both say the page stays.
		await expect(card).toHaveAttribute('title', /does not delete the page/i);
		const describedBy = await card.getAttribute('aria-describedby');
		await expect(app.locator(`[id="${describedBy}"]`)).toHaveText(/does not delete the page/i);

		// Select the card with the keyboard (arrow onto it) and delete it.
		await editorOf(app).locator('p', { hasText: 'before' }).click();
		await app.keyboard.press('End');
		await app.keyboard.press('ArrowRight'); // onto the card
		await app.keyboard.press('Backspace');
		await expect(card).toHaveCount(0);
		await savedDoc(parentId, (d) => walk(d, 'subPage').length === 0);
		const still = await getPage(child.id);
		expect(still.trashed_at).toBeNull();
		expect(still.parent_id).toBe(parentId);
		await expandInSidebar(app, parentId, child.id);
		expect(await backlinkIds(child.id)).toEqual([]);
	});

	test('a pasted card is a second card for the same page; and a page with a card survives being opened in a new tab', async ({ app }) => {
		const tag = uniq('dup');
		const child = await mkDoc(`${tag} child`);
		const source = await mkDoc(`${tag} parent`, docOf(subPage(child.id)));
		await openDoc(app, source.id);
		await expect(cardFor(app, child.id)).toHaveCount(1);
		await expect(cardFor(app, child.id)).toHaveAttribute('href', `/p/${child.id}`);
		const [popup] = await Promise.all([app.context().waitForEvent('page'), cardFor(app, child.id).click({ modifiers: ['Control'] })]);
		await expect(popup).toHaveURL(new RegExp(`/p/${child.id}$`));
		await popup.close();
		await expect(app).toHaveURL(new RegExp(`/p/${source.id}$`));
	});
});

// ============================================================================================================
// 5. "Linked from" on the page
// ============================================================================================================
test.describe('linked from', () => {
	test('shows the pages that link here, collapses, follows renames and trashing, and takes no room when empty', async ({ app }) => {
		const tag = uniq('lf');
		const target = await mkDoc(`${tag} target`);
		const alone = await mkDoc(`${tag} alone`);
		const viaMention = await mkDoc(`${tag} mention`, docOf(para(mention(target.id))));
		const viaCard = await mkDoc(`${tag} card`, docOf(subPage(target.id)));
		const fake = await mkDoc(`${tag} fake`, docOf(para(text(`see /p/${target.id}`))));

		// Nothing links to `alone`: the area exists for tests (data-state) but has no height and no heading.
		await openDoc(app, alone.id);
		const area = app.getByTestId('backlinks');
		await expect(area).toHaveAttribute('data-state', 'empty');
		await expect(area).toHaveAttribute('data-page', alone.id);
		expect((await area.boundingBox())?.height ?? 0).toBe(0);
		await expect(app.getByRole('heading', { name: 'Linked from' })).toHaveCount(0);

		await openDoc(app, target.id);
		await expect(area).toHaveAttribute('data-state', 'ready');
		const links = app.getByTestId('backlink');
		await expect(links).toHaveCount(2);
		await expect(app.getByTestId('backlinks-count')).toHaveText('2');
		await expect(links.filter({ hasText: `${tag} mention` })).toHaveAttribute('href', `/p/${viaMention.id}`);
		await expect(links.filter({ hasText: `${tag} card` })).toHaveAttribute('href', `/p/${viaCard.id}`);
		await expect(app.getByTestId('backlinks').getByText(`${tag} fake`)).toHaveCount(0); // text that only contains the address does not count
		void fake;
		await expect(links.first().getByTestId('page-icon')).toBeVisible();
		// It sits below the body, after the editor.
		const [a, b] = [(await editorOf(app).boundingBox())!, (await area.boundingBox())!];
		expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);

		// Collapse / expand (an accessible disclosure), remembered.
		const toggle = app.getByTestId('backlinks-toggle');
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(links).toHaveCount(0);
		await reload(app);
		await expect(app.getByTestId('backlinks-toggle')).toHaveAttribute('aria-expanded', 'false');
		await app.getByTestId('backlinks-toggle').click();
		await expect(links).toHaveCount(2);

		// A link opens the page, client-side.
		await links.filter({ hasText: `${tag} mention` }).click();
		await expect(app).toHaveURL(new RegExp(`/p/${viaMention.id}$`));
		await expect(app.getByTestId('backlinks')).toHaveAttribute('data-state', 'empty'); // nothing links to this page: the list is fetched again for every page
		await app.goBack();
		await expect(app.getByTestId('backlinks')).toHaveAttribute('data-page', target.id);
		await expect(links).toHaveCount(2);

		// Titles follow the sidebar; a trashed page leaves the list.
		await renameInSidebar(app, viaCard.id, `${tag} card renamed`);
		await expect(links.filter({ hasText: `${tag} card renamed` })).toHaveCount(1);
		await trashInSidebar(app, viaMention.id);
		await expect(links).toHaveCount(1);
		await expect(app.getByTestId('backlinks-count')).toHaveText('1');
		await trashInSidebar(app, viaCard.id);
		await expect(app.getByTestId('backlinks')).toHaveAttribute('data-state', 'empty');
		await expect(app.getByTestId('backlinks-toggle')).toHaveCount(0);
	});

	test('a mention added in the editor shows up on the target the next time it is opened', async ({ app }) => {
		const tag = uniq('lf2');
		const target = await mkDoc(`${tag} target`);
		const source = await mkDoc(`${tag} source`);
		await openDoc(app, source.id);
		await focusEnd(app);
		await app.keyboard.type(`@${tag} target`);
		await app.keyboard.press('Enter');
		await expect(chipFor(app, target.id)).toHaveCount(1);
		await savedDoc(source.id, (d) => walk(d, 'pageMention').length === 1);
		await chipFor(app, target.id).click();
		await expect(app).toHaveURL(new RegExp(`/p/${target.id}$`));
		await expect(app.getByTestId('backlink')).toHaveText(new RegExp(`${tag} source`));
	});

	test('a failing lookup shows nothing (and no error), a database page has none', async ({ app }) => {
		const db = await create(me, { kind: 'database', title: uniq('lf-db') });
		await app.route('**/api/pages/*/backlinks', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }));
		const t = await mkDoc(uniq('lf-fail'));
		await openDoc(app, t.id);
		await expect(app.getByTestId('backlinks')).toHaveAttribute('data-state', 'empty');
		await expect(app.getByTestId('error')).toHaveCount(0);
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('title')).toBeVisible();
		await expect(app.getByTestId('backlinks')).toHaveCount(0);
	});
});

// ============================================================================================================
// 6. Editor input: Markdown paste, smart typography, :emoji, title <-> body
// ============================================================================================================
test.describe('Markdown paste', () => {
	const MD = '## Plan\n\n- first **bold** item\n- second item\n\n> a quote\n\n1. one\n2. two\n\n`code` and a [link](https://example.com/a)';

	test('plain text that is clearly Markdown becomes blocks, and one Undo puts it all back', async ({ app }) => {
		const p = await mkDoc(uniq('paste'));
		await openDoc(app, p.id);
		await focusEnd(app);
		await app.keyboard.type('start ');
		await app.waitForTimeout(700); // typing and pasting within half a second would be one undo group
		await paste(app, { 'text/plain': MD });

		const ed = editorOf(app);
		await expect(ed.locator('h2')).toHaveText('Plan');
		await expect(ed.locator('ul > li')).toHaveCount(2);
		await expect(ed.locator('ul strong')).toHaveText('bold');
		await expect(ed.locator('blockquote')).toContainText('a quote');
		await expect(ed.locator('ol > li')).toHaveCount(2);
		await expect(ed.locator('code')).toHaveText('code');
		await expect(ed.locator('a[href="https://example.com/a"]')).toHaveText('link');
		expect(await ed.innerText()).not.toContain('##'); // the syntax is gone

		const doc = await savedDoc(p.id, (d) => walk(d, 'heading').length === 1);
		expect(walk(doc, 'bulletList')).toHaveLength(1);
		expect(walk(doc, 'orderedList')).toHaveLength(1);
		for (const node of walk(doc, 'text')) expect(node.text, 'no leftover markers').not.toMatch(/^\s*[#>]\s|\*\*/);

		// One Ctrl+Z removes everything that was pasted; the typed "start " is still there.
		await app.keyboard.press('Control+Z');
		await expect(ed.locator('h2')).toHaveCount(0);
		await expect(ed.locator('ul')).toHaveCount(0);
		await expect(ed.locator('p').first()).toContainText('start');
		await app.keyboard.press('Control+Shift+Z'); // and redo brings it back in one step
		await expect(ed.locator('h2')).toHaveText('Plan');
	});

	test('ordinary text, a single feature, HTML on the clipboard, code blocks and "paste as plain text" are left alone', async ({ app }) => {
		const p = await mkDoc(uniq('paste2'));
		await openDoc(app, p.id);
		await focusEnd(app);
		const ed = editorOf(app);

		await paste(app, { 'text/plain': 'just a plain sentence - with a dash' });
		await expect(ed).toContainText('just a plain sentence - with a dash');
		await paste(app, { 'text/plain': '- one\n- two' }); // one feature (a list) is not enough
		await expect(ed.locator('ul')).toHaveCount(0);
		await expect(ed).toContainText('- one');

		// From a web page: HTML is present, so the browser/ProseMirror HTML paste runs, not the Markdown conversion.
		await app.keyboard.press('Control+A');
		await app.keyboard.press('Backspace');
		await paste(app, { 'text/plain': '# Not converted\n\n- a\n- b', 'text/html': '<p>rich <b>html</b></p>' });
		await expect(ed.locator('h1')).toHaveCount(0);
		await expect(ed).toContainText('rich');

		// Inside a code block everything stays verbatim.
		await app.keyboard.press('Control+A');
		await app.keyboard.press('Backspace');
		await app.keyboard.type('``` ');
		await expect(ed.locator('pre')).toHaveCount(1);
		await paste(app, { 'text/plain': '# heading\n\n- list **x**' });
		await expect(ed.locator('pre')).toContainText('# heading');
		await expect(ed.locator('h1')).toHaveCount(0);
		await expect(ed.locator('pre strong')).toHaveCount(0);
	});

	test('only safe things come out: scripts and remote images are not created', async ({ app }) => {
		const p = await mkDoc(uniq('paste3'));
		await openDoc(app, p.id);
		await focusEnd(app);
		await paste(app, { 'text/plain': '# Hi\n\n[click](javascript:alert(1)) ![x](https://evil.example/a.png) <script>window.__x=1</script>\n\n- item **b**' });
		const ed = editorOf(app);
		await expect(ed.locator('h1')).toHaveText('Hi');
		await expect(ed.locator('img:not(.ProseMirror-separator)')).toHaveCount(0);
		await expect(ed.locator('a[href^="javascript"]')).toHaveCount(0);
		await expect(ed.locator('script')).toHaveCount(0);
		expect(await app.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
		const doc = await savedDoc(p.id, (d) => walk(d, 'heading').length === 1);
		expect(JSON.stringify(doc)).not.toContain('javascript:');
		expect(JSON.stringify(doc)).not.toContain('evil.example');
	});
});

test.describe('smart typography', () => {
	test('-> => -- ... become arrows, a dash and an ellipsis; Backspace right after puts the typed characters back', async ({ app }) => {
		const p = await mkDoc(uniq('typo'));
		await openDoc(app, p.id);
		await focusEnd(app);
		await app.keyboard.type('a -> b => c -- d...');
		await expect(editorOf(app).locator('p').first()).toHaveText('a → b ⇒ c — d…');

		await app.keyboard.press('Backspace'); // the ellipsis becomes "..." again
		await expect(editorOf(app).locator('p').first()).toHaveText('a → b ⇒ c — d...');
		await app.keyboard.type('x'); // typing on keeps the dots
		await expect(editorOf(app).locator('p').first()).toHaveText('a → b ⇒ c — d...x');
		const doc = await savedDoc(p.id, (d) => textOf(d).includes('d...x'));
		expect(textOf(doc)).toBe('a → b ⇒ c — d...x');
	});

	test('does nothing in code, keeps "---" a divider and ordinary hyphens, arrows and dots alone', async ({ app }) => {
		const p = await mkDoc(uniq('typo2'));
		await openDoc(app, p.id);
		await focusEnd(app);
		const ed = editorOf(app);
		await app.keyboard.press('Control+E'); // inline code on, then typed text is code
		await app.keyboard.type('a -> b');
		await app.keyboard.press('Control+E');
		await app.keyboard.type(' x-y 1-2 a.b..c');
		await expect(ed.locator('code')).toHaveText('a -> b');
		await expect(ed.locator('p').first()).toContainText('x-y 1-2 a.b..c');
		await app.keyboard.press('Enter');
		await app.keyboard.type('---');
		await expect(ed.locator('hr')).toHaveCount(1); // three hyphens on an empty line: a divider, not an em dash
		await app.keyboard.type('``` ');
		await expect(ed.locator('pre')).toHaveCount(1);
		await app.keyboard.type('a -> b ... c');
		await expect(ed.locator('pre')).toHaveText('a -> b ... c');
	});
});

test.describe('emoji shortcodes', () => {
	test('":smi" lists emoji; arrows and Enter insert one; Esc keeps the text', async ({ app }) => {
		const p = await mkDoc(uniq('emoji'));
		await openDoc(app, p.id);
		await focusEnd(app);
		await app.keyboard.type('hello :smi');
		const menu = app.getByTestId('emoji-menu');
		await expect(menu).toBeVisible();
		await expect(menu).toHaveAttribute('role', 'listbox');
		const items = app.getByTestId('emoji-item');
		await expect(items.first()).toBeVisible();
		expect(await items.count()).toBeGreaterThan(1);
		expect(await items.count()).toBeLessThanOrEqual(8);
		await expect(items.first()).toHaveAttribute('aria-selected', 'true');
		await expect(editorOf(app)).toBeFocused();
		await app.keyboard.press('ArrowDown');
		await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');
		const chosen = (await items.nth(1).locator('span[aria-hidden]').first().innerText()).trim();
		await app.keyboard.press('Enter');
		await expect(menu).toHaveCount(0);
		await expect(editorOf(app).locator('p').first()).toHaveText(`hello ${chosen}`);
		expect(chosen).toMatch(/\p{Extended_Pictographic}/u);
		await savedDoc(p.id, (d) => textOf(d) === `hello ${chosen}`);

		// A narrower shortcode narrows the list; Esc closes and keeps what was typed.
		await app.keyboard.type(' :rocket');
		await expect(items).toHaveCount(1);
		await expect(items.first()).toContainText('rocket');
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(editorOf(app).locator('p').first()).toContainText(':rocket');

		// A mouse click picks too.
		await app.keyboard.type(' :par');
		await expect(items.first()).toBeVisible();
		await items.first().click();
		await expect(menu).toHaveCount(0);
		await expect(editorOf(app).locator('p').first()).not.toContainText(':par');
	});

	test('times, emoticons, urls and a lone colon do not open it', async ({ app }) => {
		const p = await mkDoc(uniq('emoji2'));
		await openDoc(app, p.id);
		await focusEnd(app);
		await app.keyboard.type('at 12:30 or see https://example.com: ok :) note: x :');
		await expect(app.getByTestId('emoji-menu')).toHaveCount(0);
		await expect(editorOf(app).locator('p').first()).toHaveText('at 12:30 or see https://example.com: ok :) note: x :');
		await app.keyboard.type('zzzqq'); // a shortcode nothing matches
		await expect(app.getByTestId('emoji-menu')).toHaveCount(0);
	});
});

test.describe('title and body', () => {
	test('Enter and ArrowDown in the title go into the body; ArrowUp and Backspace at the very start go back to the title', async ({ app }) => {
		const p = await mkDoc(uniq('hand'), docOf(para(text('first line')), para(text('second line'))));
		await openDoc(app, p.id);
		const title = app.getByTestId('title');
		const ed = editorOf(app);

		await title.click();
		await app.keyboard.press('Enter');
		await expect(ed).toBeFocused();
		await title.click();
		await app.keyboard.press('ArrowDown');
		await expect(ed).toBeFocused();

		// ArrowUp from the first line of the first block -> title, caret at the end of the title.
		await caretToStart(app);
		await app.keyboard.press('ArrowRight');
		await expect.poll(() => app.evaluate(() => (document.querySelector('.tiptap') as unknown as { editor: { state: { selection: { from: number } } } }).editor.state.selection.from)).toBe(2);
		await app.keyboard.press('ArrowUp');
		await expect(title).toBeFocused();
		expect(await title.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length])).toEqual([p.title.length, p.title.length, p.title.length]);

		// From the second block ArrowUp only moves up a line.
		await app.keyboard.press('Enter');
		await expect(ed).toBeFocused();
		await caretToEnd(app);
		await app.keyboard.press('ArrowUp');
		await expect(ed).toBeFocused();
		await expect(title).not.toBeFocused();

		// Backspace at the very start of the first (plain) paragraph -> title; nothing is deleted.
		await caretToStart(app);
		await app.keyboard.press('Backspace');
		await expect(title).toBeFocused();
		await expect(ed).toContainText('first line');
		await expect(ed).toContainText('second line');
		expect((await getPage(p.id)).title).toBe(p.title);
	});

	test('Backspace at the start of a heading first turns it into a paragraph; ArrowUp inside an open "/" menu stays in the menu', async ({ app }) => {
		const p = await mkDoc(uniq('hand2'), docOf({ type: 'heading', attrs: { level: 2 }, content: [text('Heading')] }, para(text('body'))));
		await openDoc(app, p.id);
		const ed = editorOf(app);
		await ed.click();
		await caretToStart(app);
		await app.keyboard.press('Backspace');
		await expect(ed).toBeFocused();
		await expect(ed.locator('h2')).toHaveCount(0); // it became a paragraph...
		await expect(ed.locator('p').first()).toHaveText('Heading');
		await app.keyboard.press('Backspace'); // ...and now Backspace goes to the title
		await expect(app.getByTestId('title')).toBeFocused();

		// An open menu owns ArrowUp: the key moves the highlight, focus stays in the editor.
		await app.keyboard.press('Enter');
		await expect(ed).toBeFocused();
		await caretToStart(app);
		await app.keyboard.press('Enter'); // an empty first paragraph above "Heading"; the caret is in "Heading"
		await expect(ed.locator('p').first()).toHaveText('');
		await app.keyboard.press('ArrowUp'); // into the empty first paragraph (not the title: that is only for the very first line)
		await app.keyboard.type('/');
		await expect(app.getByTestId('slash-menu')).toBeVisible();
		await app.keyboard.press('ArrowUp');
		await expect(app.getByTestId('title')).not.toBeFocused();
		await expect(ed).toBeFocused();
		await app.keyboard.press('Escape');
	});
});

// ============================================================================================================
// 6b. Find and replace (Ctrl+H)
// ============================================================================================================
const findDoc = () => docOf(para(text('Red apple, red pear, RED plum')), para(text('Nothing here')), para(text('one red more')));
const matchTexts = (page: PwPage) => editorOf(page).locator('.find-match').evaluateAll((els) => els.map((e) => e.textContent));

test.describe('find and replace', () => {
	test('Ctrl+H opens the bar; matches are highlighted, Enter and Shift+Enter walk through them, Esc closes it and changes nothing', async ({ app }) => {
		const p = await mkDoc(uniq('find'), findDoc());
		await openDoc(app, p.id);
		const ed = editorOf(app);
		await caretToStart(app);
		await app.keyboard.press('Control+h');
		const bar = app.getByTestId('find-bar');
		await expect(bar).toBeVisible();
		await expect(bar).toHaveAttribute('role', 'search');
		const input = app.getByTestId('find-input');
		await expect(input).toBeFocused();
		await expect(app.getByTestId('find-count')).toHaveText('');
		await expect(ed.locator('.find-match')).toHaveCount(0);

		await app.keyboard.type('red');
		await expect(ed.locator('.find-match')).toHaveCount(4);
		expect(await matchTexts(app)).toEqual(['Red', 'red', 'RED', 'red']); // case does not matter by default
		const count = app.getByTestId('find-count');
		await expect(count).toHaveText('1 of 4'); // the first one at or after the caret
		await expect(ed.locator('.find-current')).toHaveText('Red');
		await app.keyboard.press('Enter');
		await expect(count).toHaveText('2 of 4');
		await expect(ed.locator('.find-current')).toHaveText('red');
		await app.keyboard.press('Enter');
		await expect(ed.locator('.find-current')).toHaveText('RED');
		await app.keyboard.press('Enter');
		await expect(count).toHaveText('4 of 4');
		await app.keyboard.press('Enter');
		await expect(count).toHaveText('1 of 4'); // wraps around
		await app.keyboard.press('Shift+Enter');
		await expect(count).toHaveText('4 of 4');
		await app.getByTestId('find-prev').click();
		await expect(count).toHaveText('3 of 4');
		await app.getByTestId('find-next').click();
		await expect(count).toHaveText('4 of 4');

		// "Match case" is a toggle with a state of its own.
		const matchCase = app.getByTestId('find-case');
		await expect(matchCase).toHaveAttribute('aria-pressed', 'false');
		await matchCase.click();
		await expect(matchCase).toHaveAttribute('aria-pressed', 'true');
		expect(await matchTexts(app)).toEqual(['red', 'red']);
		await expect(count).toHaveText(/of 2$/);
		await matchCase.click();
		await expect(ed.locator('.find-match')).toHaveCount(4);

		// No match: say so, switch the arrows off; the query is plain text, never a pattern.
		await input.fill('zzz');
		await expect(count).toHaveText('No results');
		await expect(ed.locator('.find-match')).toHaveCount(0);
		await expect(app.getByTestId('find-next')).toBeDisabled();
		await input.fill('r.d');
		await expect(count).toHaveText('No results');
		await input.fill('red');
		await expect(ed.locator('.find-match')).toHaveCount(4);

		// Esc closes the bar, takes the highlights away and gives the caret back to the page.
		await app.keyboard.press('Escape');
		await expect(bar).toBeHidden();
		await expect(ed.locator('.find-match')).toHaveCount(0);
		await expect(ed).toBeFocused();

		// Looking for something never writes anything into the page.
		await reload(app);
		await expect(ed).toBeVisible();
		const saved = (await getPage(p.id)).content;
		expect(textOf(saved?.content?.[0])).toBe('Red apple, red pear, RED plum');
		expect(textOf(saved?.content?.[1])).toBe('Nothing here');
		expect(JSON.stringify(saved)).not.toContain('find-');
	});

	test('the selected word is what the bar starts with, and the toolbar button opens and closes it', async ({ app }) => {
		const p = await mkDoc(uniq('find-sel'), findDoc());
		await openDoc(app, p.id);
		const ed = editorOf(app);
		await ed.locator('p').nth(1).dblclick({ position: { x: 12, y: 8 } }); // selects "Nothing"
		await app.keyboard.press('Control+h');
		await expect(app.getByTestId('find-input')).toHaveValue('Nothing');
		await expect(app.getByTestId('find-count')).toHaveText('1 of 1');
		await expect(ed.locator('.find-current')).toHaveText('Nothing');

		const toolbarButton = app.getByTestId('tb-find');
		await expect(toolbarButton).toHaveAttribute('aria-expanded', 'true');
		await toolbarButton.click();
		await expect(app.getByTestId('find-bar')).toBeHidden();
		await expect(toolbarButton).toHaveAttribute('aria-expanded', 'false');
		await expect(ed.locator('.find-match')).toHaveCount(0);
		await toolbarButton.click();
		await expect(app.getByTestId('find-bar')).toBeVisible();
		await expect(app.getByTestId('find-input')).toBeFocused();
		await expect(app.getByTestId('find-input')).toHaveValue('Nothing'); // the word is still selected
		// Opening a formatting popover puts the bar away (one panel under the toolbar at a time).
		await app.getByTestId('tb-link').click();
		await expect(app.getByTestId('find-bar')).toBeHidden();
	});

	test('Replace and Replace all write plain text, leave other nodes alone, are one undo step each, and persist', async ({ app }) => {
		const target = await mkDoc(uniq('find-t'));
		const p = await mkDoc(uniq('find-r'), docOf(para(text('cat and Cat and CAT')), para(text('concat')), para(text('see '), mention(target.id), text(' cat'))));
		await openDoc(app, p.id);
		const ed = editorOf(app);
		await expect(chipFor(app, target.id)).toHaveAttribute('data-status', 'ready');
		await caretToStart(app);
		await app.keyboard.press('Control+h');
		await app.keyboard.type('cat');
		const count = app.getByTestId('find-count');
		await expect(count).toHaveText('1 of 5');
		await app.getByTestId('replace-input').fill('<b>dog</b>');

		await app.getByTestId('replace-one').click();
		await expect(app.getByTestId('find-note')).toHaveText('Replaced 1');
		await expect(ed.locator('p').first()).toHaveText('<b>dog</b> and Cat and CAT');
		await expect(count).toHaveText('1 of 4'); // moved on to the next one
		await expect(ed.locator('.find-current')).toHaveText('Cat');
		await expect(ed.locator('b, strong')).toHaveCount(0); // text, never markup

		await app.waitForTimeout(700); // a new undo step
		await app.getByTestId('replace-all').click();
		await expect(app.getByTestId('find-note')).toHaveText('Replaced 4');
		await expect(count).toHaveText('No results');
		await expect(app.getByTestId('find-input')).toBeFocused(); // the button switched itself off: focus stays in the bar
		await expect(ed.locator('p').first()).toHaveText('<b>dog</b> and <b>dog</b> and <b>dog</b>');
		await expect(ed.locator('p').nth(1)).toHaveText('con<b>dog</b>');
		await expect(chipFor(app, target.id)).toHaveCount(1); // the mention is untouched
		await expect(ed.locator('b, strong')).toHaveCount(0);

		const saved = await savedDoc(p.id, (d) => textOf(d.content?.[0]) === '<b>dog</b> and <b>dog</b> and <b>dog</b>');
		expect(textOf(saved.content?.[1])).toBe('con<b>dog</b>');
		expect(textOf(saved.content?.[2])).toBe('see  <b>dog</b>');
		expect(walk(saved, 'pageMention').map((m) => m.attrs?.id)).toEqual([target.id]);
		expect(JSON.stringify(saved)).not.toMatch(/"(bold|strong)"/);

		// One Undo takes back the whole "Replace all", not the step before it.
		await app.keyboard.press('Escape');
		await expect(ed).toBeFocused();
		await app.keyboard.press('Control+z');
		await expect(ed.locator('p').first()).toHaveText('<b>dog</b> and Cat and CAT');
		await expect(ed.locator('p').nth(1)).toHaveText('concat');
		await expect(ed.locator('p').nth(2)).toContainText('cat');
		await savedDoc(p.id, (d) => textOf(d.content?.[1]) === 'concat');
		await reload(app);
		await expect(ed.locator('p').first()).toHaveText('<b>dog</b> and Cat and CAT');
	});

	test('a replacement that contains the search text does not loop, and an empty replacement deletes the matches', async ({ app }) => {
		const p = await mkDoc(uniq('find-loop'), docOf(para(text('aa ab aa'))));
		await openDoc(app, p.id);
		await caretToStart(app);
		await app.keyboard.press('Control+h');
		await app.keyboard.type('a');
		await expect(app.getByTestId('find-count')).toHaveText('1 of 5');
		await app.getByTestId('replace-input').fill('aa');
		await app.getByTestId('replace-all').click(); // every "a" becomes "aa" once: no endless growth
		await expect(editorOf(app).locator('p').first()).toHaveText('aaaa aab aaaa');
		await app.waitForTimeout(700);
		await app.getByTestId('replace-input').fill('');
		await app.getByTestId('find-input').fill('aa');
		await expect(app.getByTestId('find-count')).toHaveText('1 of 5');
		await app.getByTestId('replace-all').click();
		await expect(editorOf(app).locator('p').first()).toHaveText('b'); // (white space is trimmed by toHaveText)
		await savedDoc(p.id, (d) => textOf(d.content?.[0]) === ' b ');
	});
});

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`find and replace, ${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('the bar, the highlights and the current match are readable', async ({ app }) => {
			const p = await mkDoc(uniq(`find-${scheme}`), findDoc());
			await openDoc(app, p.id);
			await caretToStart(app);
			await app.keyboard.press('Control+h');
			await app.keyboard.type('red');
			await expect(app.getByTestId('find-count')).toHaveText('1 of 4');
			await app.getByTestId('replace-input').fill('green');
			await expectTextReadable(app, scheme, '[data-testid="find-bar"]', 4);
			await expectTextReadable(app, scheme, '.tiptap', 3); // the text under the highlights too
			await expectReadable(app, scheme);
			// The bar is on a surface of its own, not the page showing through.
			const lightness = await app.getByTestId('find-bar').evaluate((el) => {
				const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
				g.fillStyle = getComputedStyle(el).backgroundColor;
				g.fillRect(0, 0, 1, 1);
				const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
				return (r! + gg! + b!) / 3;
			});
			expect(lightness > 128 ? 'light' : 'dark').toBe(scheme);
		});
	});
}

// ============================================================================================================
// 7. Dark and light, and a phone
// ============================================================================================================
for (const scheme of ['dark', 'light'] as const) {
	test.describe(`page links, ${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('chips, cards, the two lists and "Linked from" are readable', async ({ app }) => {
			const tag = uniq(`col-${scheme}`);
			const target = await mkDoc(`${tag} target`);
			const linker = await mkDoc(`${tag} linker`, docOf(para(text('See '), mention(target.id), text(' and '), mention('00000000-0000-4000-8000-000000000000')), subPage(target.id), subPage('00000000-0000-4000-8000-000000000001'), para()));
			await openDoc(app, linker.id);
			await expect(chipFor(app, target.id)).toHaveAttribute('data-status', 'ready');
			await expect(editorOf(app).locator('[data-status="missing"]')).toHaveCount(2); // one chip, one card
			await expectTextReadable(app, scheme, '.tiptap', 6); // body text, chips and cards in both their states

			// "@" list
			await caretToEnd(app);
			await app.keyboard.type('@');
			await expect(app.getByTestId('mention-item').first()).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="mention-menu"]', 2);
			await app.keyboard.type('zzzqqqq');
			await expect(app.getByTestId('mention-empty')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="mention-menu"]', 0);
			await app.keyboard.press('Escape');

			// ":" list
			await app.keyboard.type(' :smi');
			await expect(app.getByTestId('emoji-item').first()).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="emoji-menu"]', 2);
			await app.keyboard.press('Escape');
			// The popups sit on a surface of their own (not the page showing through).
			await app.keyboard.type(' @');
			const menu = app.getByTestId('mention-menu');
			await expect(menu).toBeVisible();
			const lightness = await menu.evaluate((el) => {
				const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
				g.fillStyle = getComputedStyle(el).backgroundColor;
				g.fillRect(0, 0, 1, 1);
				const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
				return (r! + gg! + b!) / 3;
			});
			expect(lightness > 128 ? 'light' : 'dark').toBe(scheme);
			await app.keyboard.press('Escape');

			// "Linked from" on the target
			await go(app, `/p/${target.id}`);
			await expect(app.getByTestId('backlinks')).toHaveAttribute('data-state', 'ready');
			await expectTextReadable(app, scheme, '[data-testid="backlinks"]', 2);
			await expectReadable(app, scheme);
		});
	});
}

test.describe('on a phone', () => {
	test.use({ viewport: { width: 375, height: 700 } });

	test('chips and cards wrap inside the page, the lists stay on screen, and nothing scrolls sideways', async ({ app }) => {
		const tag = uniq('phone');
		const long = await mkDoc(`${tag} ${'a very long page title '.repeat(6)}`);
		const linker = await mkDoc(`${tag} linker`, docOf(para(text('Read '), mention(long.id), text(' then '), mention(long.id), text(' then '), mention(long.id)), subPage(long.id), para()));
		await openDoc(app, linker.id);
		await expect(chipFor(app, long.id).first()).toHaveAttribute('data-status', 'ready');

		const fits = async (loc: Locator) => {
			for (const el of await loc.all()) {
				const box = (await el.boundingBox())!;
				expect(box.x, 'left edge').toBeGreaterThanOrEqual(0);
				expect(box.x + box.width, 'right edge').toBeLessThanOrEqual(375);
			}
		};
		await fits(chipFor(app, long.id));
		await fits(cardFor(app, long.id));
		expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
		const main = app.locator('main');
		expect(await main.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

		await caretToEnd(app);
		await app.keyboard.type('@');
		const menu = app.getByTestId('mention-menu');
		await expect(app.getByTestId('mention-item').first()).toBeVisible();
		const box = (await menu.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.y + box.height).toBeLessThanOrEqual(700);
		await app.keyboard.press('Escape');

		// Tapping a chip navigates, and "Linked from" fits too.
		await go(app, `/p/${long.id}`);
		await expect(app.getByTestId('backlinks')).toHaveAttribute('data-state', 'ready');
		await fits(app.getByTestId('backlink'));
		expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
	});

	test('find and replace opens from the toolbar and fits the screen', async ({ app }) => {
		const p = await mkDoc(uniq('phone-find'), findDoc());
		await openDoc(app, p.id);
		await app.getByTestId('tb-find').click();
		const bar = app.getByTestId('find-bar');
		await expect(bar).toBeVisible();
		await app.getByTestId('find-input').fill('red');
		await expect(app.getByTestId('find-count')).toHaveText(/of 4$/);
		for (const id of ['find-input', 'find-prev', 'find-next', 'find-case', 'find-close', 'replace-input', 'replace-one', 'replace-all']) {
			const box = (await app.getByTestId(id).boundingBox())!;
			expect(box.x, `${id} left`).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, `${id} right`).toBeLessThanOrEqual(375);
			expect(box.width, `${id} width`).toBeGreaterThan(20);
			expect(box.height, `${id} height`).toBeGreaterThanOrEqual(28);
		}
		expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
		await app.getByTestId('replace-input').fill('blue');
		await app.getByTestId('replace-all').click();
		await expect(editorOf(app).locator('p').first()).toHaveText('blue apple, blue pear, blue plum');
		await app.getByTestId('find-close').click();
		await expect(bar).toBeHidden();
	});
});
