import type { APIRequestContext, Page } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { BASE, ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';
import { EMOJIS } from '../src/lib/components/page/emoji-data';

// Page-level features: page lock (enforced on the server), image icons, and the page header menu. API tests first
// (they are the contract), browser tests below.

const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };
const p = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const doc = (...content: object[]) => ({ type: 'doc', content });
const LOCKED = /locked/i;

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

type Created = { id: string; title: string; icon: string | null; locked?: boolean; content: unknown; parent_id: string | null; favorite: boolean };
async function newPage(ctx: APIRequestContext, data: object = { kind: 'doc' }): Promise<Created> {
	const r = await ctx.post('/api/pages', { data });
	expect(r.status(), await r.text()).toBe(201);
	return (await r.json()) as Created;
}
const getPage = async (ctx: APIRequestContext, id: string) => (await (await ctx.get(`/api/pages/${id}`)).json()) as Created & Record<string, unknown>;
const setLock = (ctx: APIRequestContext, id: string, locked: boolean) => ctx.put(`/api/pages/${id}/settings`, { data: { locked } });
async function lock(ctx: APIRequestContext, id: string) {
	const r = await setLock(ctx, id, true);
	expect(r.status(), await r.text()).toBe(200);
	expect((await r.json()).locked).toBe(true);
}
async function expect423(r: { status(): number; text(): Promise<string> }, what: string) {
	const text = await r.text();
	expect(r.status(), `${what}: ${text}`).toBe(423);
	expect(text, `${what} explains itself`).toMatch(LOCKED);
}
async function upload(ctx: APIRequestContext, bytes: Buffer = PNG_1PX, name = 'icon.png') {
	const r = await ctx.post('/api/files', { multipart: { file: { name, mimeType: 'image/png', buffer: bytes } } });
	expect(r.status(), await r.text()).toBe(201);
	return (await r.json()) as { key: string; url: string };
}
/** A valid PNG that is `bytes` long (the signature and the 1x1 image, then padding): passes the server's type sniffing. */
const bigPng = (bytes: number) => Buffer.concat([PNG_1PX, Buffer.alloc(bytes - PNG_1PX.length)]);

// ================================================================================================== API: page lock

test.describe('page lock API', () => {
	test('a new page is unlocked; locking is stored, reported by the page, the list and the settings, and survives', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('Lockable') });
		expect(page.locked).toBe(false);
		expect((await (await me.get(`/api/pages/${page.id}/settings`)).json()).locked).toBe(false);

		await lock(me, page.id);
		expect((await getPage(me, page.id)).locked).toBe(true);
		expect((await (await me.get(`/api/pages/${page.id}/settings`)).json()).locked).toBe(true);
		const list = (await (await me.get('/api/pages')).json()) as { id: string; locked?: boolean }[];
		expect(list.find((x) => x.id === page.id)?.locked).toBe(true);
		expect(list.filter((x) => x.locked === undefined)).toHaveLength(0); // every entry says it

		// Locking again is a no-op; unlocking works and everything is writable again.
		expect((await setLock(me, page.id, true)).status()).toBe(200);
		expect((await setLock(me, page.id, false)).status()).toBe(200);
		expect((await getPage(me, page.id)).locked).toBe(false);
		const r = await me.patch(`/api/pages/${page.id}`, { data: { title: 'after unlock' } });
		expect(r.status(), await r.text()).toBe(200);
	});

	test('every write to a locked document is refused with 423 and a readable message; nothing changes', async () => {
		const parent = await newPage(me, { kind: 'doc', title: uniq('LockedParent') });
		const doc1 = await newPage(me, { kind: 'doc', title: uniq('LockedDoc'), icon: '📌' });
		const cover = await upload(me);
		await me.patch(`/api/pages/${doc1.id}`, { data: { content: doc(p('original body')) } });
		const mover = await newPage(me, { kind: 'doc', title: uniq('Mover') });
		await lock(me, doc1.id);
		const before = await getPage(me, doc1.id);

		const patches: [string, object][] = [
			['title', { title: 'hacked' }],
			['content', { content: doc(p('hacked body')) }],
			['icon', { icon: '🔥' }],
			['icon removal', { icon: null }],
			['cover', { cover_key: cover.key }],
			['parent', { parent_id: parent.id }],
			['position', { position: 5 }],
			['title together with favorite', { title: 'x', favorite: true }]
		];
		for (const [what, data] of patches) await expect423(await me.patch(`/api/pages/${doc1.id}`, { data }), `PATCH ${what}`);

		await expect423(await me.post(`/api/pages/${doc1.id}/move`, { data: { parent_id: parent.id } }), 'move');
		await expect423(await me.post(`/api/pages/${doc1.id}/move`, { data: { parent_id: null } }), 'move to the top level');
		await expect423(await me.delete(`/api/pages/${doc1.id}`), 'trash');
		await expect423(await me.delete(`/api/pages/${doc1.id}?permanent=1`), 'delete forever');
		// Settings: everything except the lock itself.
		for (const data of [{ font: 'serif' }, { fullWidth: true }, { smallText: true }, { coverPreset: 'ocean' }, { locked: false, font: 'mono' }]) {
			await expect423(await me.put(`/api/pages/${doc1.id}/settings`, { data }), `settings ${JSON.stringify(data)}`);
		}
		// Moving another page INTO the locked page, and creating one in it, is refused too.
		await expect423(await me.post(`/api/pages/${mover.id}/move`, { data: { parent_id: doc1.id } }), 'move into a locked page');
		await expect423(await me.patch(`/api/pages/${mover.id}`, { data: { parent_id: doc1.id } }), 'PATCH parent into a locked page');
		await expect423(await me.post('/api/pages', { data: { kind: 'doc', parent_id: doc1.id } }), 'create inside a locked page');

		const after = await getPage(me, doc1.id);
		expect({ title: after.title, content: after.content, icon: after.icon, cover: after.cover_key, parent: after.parent_id, position: after.position, updated: after.updated_at }).toEqual({
			title: before.title,
			content: before.content,
			icon: before.icon,
			cover: before.cover_key,
			parent: before.parent_id,
			position: before.position,
			updated: before.updated_at
		});
		expect((await (await me.get(`/api/pages/${doc1.id}/settings`)).json())).toMatchObject({ locked: true, font: 'sans', fullWidth: false });
		expect((await getPage(me, mover.id)).parent_id).toBeNull();
	});

	test('what stays allowed on a locked page: reading, favoriting, exporting, saving a version, duplicating (the copy is unlocked)', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('StillReadable') });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('keep me')) } });
		await lock(me, page.id);

		expect((await me.get(`/api/pages/${page.id}`)).status()).toBe(200);
		const fav = await me.patch(`/api/pages/${page.id}`, { data: { favorite: true } });
		expect(fav.status(), await fav.text()).toBe(200);
		expect((await fav.json()).favorite).toBe(true);
		expect((await me.patch(`/api/pages/${page.id}`, { data: { favorite: false } })).status()).toBe(200);
		expect((await me.patch(`/api/pages/${page.id}`, { data: {} })).status()).toBe(200); // nothing to write

		const md = await me.get(`/api/pages/${page.id}/export?format=md`);
		expect(md.status()).toBe(200);
		expect(await md.text()).toContain('keep me');
		expect((await me.get('/api/export/backup')).status()).toBe(200);
		const saved = await me.post(`/api/pages/${page.id}/versions`);
		expect([200, 201]).toContain(saved.status());

		const dup = await me.post(`/api/pages/${page.id}/duplicate`, { data: {} });
		expect(dup.status(), await dup.text()).toBe(201);
		const copy = (await dup.json()) as Created;
		expect(copy.locked).toBe(false);
		expect((await (await me.get(`/api/pages/${copy.id}/settings`)).json()).locked).toBe(false);
		expect((await me.patch(`/api/pages/${copy.id}`, { data: { title: 'copy is editable' } })).status()).toBe(200);
		expect((await getPage(me, page.id)).locked).toBe(true); // the original is still locked
	});

	test('a locked database refuses row create/update/delete and schema changes, but its rows can still be read and exported', async () => {
		const db = await newPage(me, { kind: 'database', title: uniq('LockedDb') });
		const row = (await (await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'first', status: 'todo' } } })).json()) as { id: string };
		await lock(me, db.id);

		await expect423(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'second' } } }), 'row create');
		await expect423(await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'changed' } } }), 'row update');
		await expect423(await me.patch(`/api/rows/${row.id}`, { data: { position: 9 } }), 'row reorder');
		await expect423(await me.patch(`/api/rows/${row.id}`, { data: { content: null } }), 'row content');
		await expect423(await me.delete(`/api/rows/${row.id}`), 'row delete');
		const schema = (await getPage(me, db.id)).schema as { properties: object[]; views: object[] };
		await expect423(await me.patch(`/api/pages/${db.id}`, { data: { schema: { ...schema, properties: [...schema.properties, { id: 'extra', name: 'Extra', type: 'text' }] } } }), 'schema');

		const rows = await (await me.get(`/api/pages/${db.id}/rows`)).json();
		expect(rows).toHaveLength(1);
		expect(rows[0].props.title).toBe('first');
		const csv = await me.get(`/api/pages/${db.id}/export?format=csv`);
		expect(csv.status()).toBe(200);
		expect(await csv.text()).toContain('first');

		await setLock(me, db.id, false);
		expect((await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'second' } } })).status()).toBe(201);
		expect((await me.patch(`/api/rows/${row.id}`, { data: { props: { title: 'changed' } } })).status()).toBe(200);
		expect((await me.delete(`/api/rows/${row.id}`)).status()).toBe(204);
	});

	test('restoring a version of a locked page is refused and leaves no safety snapshot behind; saves leave none either', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('VersionLock') });
		const EVERY_SAVE = { 'x-flow-snapshot-interval-ms': '0' };
		for (const text of ['one', 'two', 'three']) {
			const r = await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p(text)) }, headers: EVERY_SAVE });
			expect(r.status(), await r.text()).toBe(200);
		}
		const listed = async () => ((await (await me.get(`/api/pages/${page.id}/versions`)).json()).versions as { id: string }[]);
		const versions = await listed();
		expect(versions.length).toBeGreaterThanOrEqual(2);
		await lock(me, page.id);

		await expect423(await me.post(`/api/pages/${page.id}/versions/${versions[versions.length - 1]!.id}/restore`), 'restore version');
		await expect423(await me.patch(`/api/pages/${page.id}`, { data: { title: 'nope', content: doc(p('nope')) }, headers: EVERY_SAVE }), 'save');
		expect((await listed()).map((v) => v.id)).toEqual(versions.map((v) => v.id)); // no snapshot was added by the refused calls
		expect(JSON.stringify((await getPage(me, page.id)).content)).toContain('three');

		await setLock(me, page.id, false);
		expect((await me.post(`/api/pages/${page.id}/versions/${versions[versions.length - 1]!.id}/restore`)).status()).toBe(200);
	});

	test('a locked page inside a trashed parent cannot be deleted forever; it can be restored and unlocked', async () => {
		const parent = await newPage(me, { kind: 'doc', title: uniq('TrashParent') });
		const child = await newPage(me, { kind: 'doc', title: uniq('TrashChild'), parent_id: parent.id });
		await lock(me, child.id);
		// Trashing the parent is the parent's own business (it is not locked); the locked child goes with it.
		expect((await me.delete(`/api/pages/${parent.id}`)).status()).toBe(204);
		await expect423(await me.delete(`/api/pages/${child.id}?permanent=1`), 'delete forever of a locked page in the trash');
		expect((await getPage(me, child.id)).trashed_at).not.toBeNull();
		expect((await me.post(`/api/pages/${child.id}/restore`)).status()).toBe(200);
		expect((await setLock(me, child.id, false)).status()).toBe(200);
		expect((await me.delete(`/api/pages/${child.id}`)).status()).toBe(204);
		expect((await me.delete(`/api/pages/${child.id}?permanent=1`)).status()).toBe(204);
		expect((await me.get(`/api/pages/${child.id}`)).status()).toBe(404);
	});

	test('a page cannot be moved into a locked page, and a page next to a locked parent cannot be duplicated into it', async () => {
		const folder = await newPage(me, { kind: 'doc', title: uniq('LockedFolder') });
		const child = await newPage(me, { kind: 'doc', title: uniq('InFolder'), parent_id: folder.id });
		const free = await newPage(me, { kind: 'doc', title: uniq('Free') });
		await lock(me, folder.id);
		await expect423(await me.post(`/api/pages/${free.id}/move`, { data: { parent_id: folder.id, before_id: child.id } }), 'move into the folder');
		await expect423(await me.post(`/api/pages/${child.id}/duplicate`, { data: {} }), 'duplicate a child of a locked page');
		// Moving OUT of a locked page, and trashing the (unlocked) child, is allowed: the lock protects the page itself.
		expect((await me.post(`/api/pages/${child.id}/move`, { data: { parent_id: null } })).status()).toBe(200);
		expect((await getPage(me, child.id)).parent_id).toBeNull();
		await setLock(me, folder.id, false);
		expect((await me.post(`/api/pages/${free.id}/move`, { data: { parent_id: folder.id } })).status()).toBe(200);
	});

	test('mistyped or unknown lock settings are rejected and leave the page unlocked', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('Settings') });
		for (const bad of [{ locked: 'yes' }, { locked: 1 }, { locked: null }, { lock: true }, { Locked: true }]) {
			expect((await me.put(`/api/pages/${page.id}/settings`, { data: bad })).status(), JSON.stringify(bad)).toBe(400);
		}
		expect((await getPage(me, page.id)).locked).toBe(false);
	});

	test('the lock is per user: another user gets 404 for every attempt to lock, unlock or read it, and nothing changes', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('Private') });
		await lock(me, page.id);
		expect((await setLock(other, page.id, false)).status()).toBe(404);
		expect((await other.put(`/api/pages/${page.id}/settings`, { data: { font: 'mono' } })).status()).toBe(404);
		expect((await other.get(`/api/pages/${page.id}/settings`)).status()).toBe(404);
		expect((await other.get(`/api/pages/${page.id}`)).status()).toBe(404);
		expect((await other.post(`/api/pages/${page.id}/duplicate`, { data: {} })).status()).toBe(404);
		expect((await getPage(me, page.id)).locked).toBe(true);

		const theirs = await newPage(other, { kind: 'doc', title: uniq('Theirs') });
		expect((await setLock(me, theirs.id, true)).status()).toBe(404);
		expect((await getPage(other, theirs.id)).locked).toBe(false);
		// the sidebar list of one user never reports another user's pages
		const mine = (await (await me.get('/api/pages')).json()) as { id: string }[];
		expect(mine.some((x) => x.id === theirs.id)).toBe(false);
		// a lock set by one user is not visible as "locked" to the other's own pages
		const ownList = (await (await other.get('/api/pages')).json()) as { id: string; locked?: boolean }[];
		expect(ownList.find((x) => x.id === theirs.id)?.locked).toBe(false);
	});
});

// ================================================================================================== API: image icons

test.describe('image icon API', () => {
	test('an uploaded image can be the icon of a page; it is stored as file:<key> and survives reading', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('ImgIcon') });
		const file = await upload(me);
		const r = await me.patch(`/api/pages/${page.id}`, { data: { icon: `file:${file.key}` } });
		expect(r.status(), await r.text()).toBe(200);
		expect((await r.json()).icon).toBe(`file:${file.key}`);
		expect((await getPage(me, page.id)).icon).toBe(`file:${file.key}`);
		const served = await me.get(`/api/files/${file.key}`);
		expect(served.status()).toBe(200);
		expect(served.headers()['content-type']).toBe('image/png');
		// the sidebar list carries it
		const list = (await (await me.get('/api/pages')).json()) as { id: string; icon: string | null }[];
		expect(list.find((x) => x.id === page.id)?.icon).toBe(`file:${file.key}`);
		// back to an emoji, and to nothing
		expect((await me.patch(`/api/pages/${page.id}`, { data: { icon: '🚀' } })).status()).toBe(200);
		expect((await me.patch(`/api/pages/${page.id}`, { data: { icon: null } })).status()).toBe(200);
		expect((await getPage(me, page.id)).icon).toBeNull();
	});

	test('a page can be created with an image icon, and a duplicate keeps it (same file, counted as in use by the copy)', async () => {
		const file = await upload(me);
		const page = await newPage(me, { kind: 'doc', title: uniq('CreatedWithIcon'), icon: `file:${file.key}` });
		expect(page.icon).toBe(`file:${file.key}`);
		const copy = (await (await me.post(`/api/pages/${page.id}/duplicate`, { data: {} })).json()) as Created;
		expect(copy.icon).toBe(`file:${file.key}`);
		expect((await me.get(`/api/files/${file.key}`)).status()).toBe(200);
	});

	test("someone else's file, a file that does not exist, and malformed values are refused", async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('IconOwner') });
		const theirs = await upload(other);
		const r = await me.patch(`/api/pages/${page.id}`, { data: { icon: `file:${theirs.key}` } });
		expect(r.status(), await r.text()).toBe(400);
		expect((await getPage(me, page.id)).icon).toBeNull();
		expect((await me.post('/api/pages', { data: { kind: 'doc', icon: `file:${theirs.key}` } })).status()).toBe(400);

		const ghost = `${theirs.key.split('/')[0]}/00000000-0000-4000-8000-000000000000`;
		for (const icon of [`file:${ghost}`, 'file:', 'file:abc', 'file:../../etc/passwd', `file:${theirs.key}/x`, 'file:https://evil.test/x.png', `x`.repeat(17)]) {
			expect((await me.patch(`/api/pages/${page.id}`, { data: { icon } })).status(), icon).toBe(400);
		}
		expect((await getPage(me, page.id)).icon).toBeNull();
		// a page of the other user cannot take my file either
		const mine = await upload(me);
		const theirPage = await newPage(other, { kind: 'doc', title: uniq('TheirIcon') });
		expect((await other.patch(`/api/pages/${theirPage.id}`, { data: { icon: `file:${mine.key}` } })).status()).toBe(400);
	});

	test('the icon image may be at most 2 MB (judged from the files table)', async () => {
		const page = await newPage(me, { kind: 'doc', title: uniq('IconSize') });
		const ok = await upload(me, bigPng(2 * 1024 * 1024), 'exactly-2mb.png');
		const fits = await me.patch(`/api/pages/${page.id}`, { data: { icon: `file:${ok.key}` } });
		expect(fits.status(), await fits.text()).toBe(200);

		const big = await upload(me, bigPng(2 * 1024 * 1024 + 1), 'over-2mb.png'); // accepted as a file (up to 10 MB), not as an icon
		const tooBig = await me.patch(`/api/pages/${page.id}`, { data: { icon: `file:${big.key}` } });
		expect(tooBig.status(), await tooBig.text()).toBe(413);
		expect(await tooBig.text()).toMatch(/2 MB/);
		expect((await getPage(me, page.id)).icon).toBe(`file:${ok.key}`); // unchanged
		expect((await me.post('/api/pages', { data: { kind: 'doc', icon: `file:${big.key}` } })).status()).toBe(413);
	});

	test('the icon of a locked page cannot be changed, but an emoji icon set before locking is kept', async () => {
		const file = await upload(me);
		const page = await newPage(me, { kind: 'doc', title: uniq('LockedIcon'), icon: `file:${file.key}` });
		await lock(me, page.id);
		await expect423(await me.patch(`/api/pages/${page.id}`, { data: { icon: null } }), 'icon removal');
		expect((await getPage(me, page.id)).icon).toBe(`file:${file.key}`);
	});
});

// ================================================================================================== browser helpers

const menuButton = (page: Page) => page.getByTestId('page-options-button');
const optionsMenu = (page: Page) => page.getByRole('menu', { name: 'Page options' });
async function openMenu(page: Page) {
	await menuButton(page).click();
	await expect(optionsMenu(page)).toBeVisible();
	return optionsMenu(page);
}
/** Wait until the server (not just the UI) holds the expected state. */
async function serverHas<T>(path: string, pick: (json: any) => T, expected: (v: T) => boolean, ctx: APIRequestContext = me) {
	let last: unknown;
	await expect
		.poll(
			async () => {
				last = pick(await (await ctx.get(path)).json());
				return expected(last as T);
			},
			{ timeout: 10_000, message: `server state at ${path}` }
		)
		.toBe(true);
	return last as T;
}
async function typeAtEnd(page: Page, text: string) {
	await page.locator('.tiptap').click();
	await page.keyboard.press('Control+End');
	await page.keyboard.type(text);
}
const bodyOf = async (id: string) => JSON.stringify((await getPage(me, id)).content);
const FILE_SRC = /^\/api\/files\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}$/;

// ================================================================================================== browser: page lock

test.describe('page lock (browser)', () => {
	test('locking a document: banner, read-only title and editor, nothing autosaves; unlocking brings editing back; it survives a reload', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('LockUi') });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('locked body')) } });
		await go(app, `/p/${page.id}`);
		await expect(app.locator('.tiptap')).toBeVisible();
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await expect(app.getByTestId('toolbar')).toBeVisible();

		// Typing right before locking is saved first (a locked page refuses saves), then the page locks.
		await typeAtEnd(app, ' typed just before');
		const menu = await openMenu(app);
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Lock page' })).toHaveAttribute('aria-checked', 'false');
		await menu.getByRole('menuitemcheckbox', { name: 'Lock page' }).click();
		const banner = app.getByTestId('locked-banner');
		await expect(banner).toBeVisible();
		await expect(banner).toContainText('Locked');
		await expect(banner.getByTestId('unlock')).toBeVisible();
		await expect(app.getByTestId('toast')).toHaveText('Page locked');
		await serverHas(`/api/pages/${page.id}/settings`, (j) => j.locked, (v) => v === true);
		expect(await bodyOf(page.id)).toContain('locked body typed just before');

		// Everything is read-only.
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', true);
		await expect(app.locator('.tiptap')).toHaveAttribute('contenteditable', 'false');
		await expect(app.getByTestId('toolbar')).toBeHidden();
		await expect(app.getByTestId('icon-button')).toBeDisabled();
		await expect(app.getByTestId('add-cover')).toHaveCount(0);
		await expect(app.getByTestId('trash')).toBeDisabled();
		await expect(app.getByTestId('favorite')).toBeEnabled(); // favoriting stays possible
		await expect(app.getByTestId('save-state')).toHaveText('Saved');

		// Trying anyway changes nothing, sends nothing.
		const patches: string[] = [];
		app.on('request', (r) => r.method() === 'PATCH' && r.url().includes(page.id) && patches.push(r.postData() ?? ''));
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.type(' NOPE-BODY');
		await app.getByTestId('title').click();
		await app.keyboard.type('NOPE-TITLE');
		await app.keyboard.press('Enter');
		await app.waitForTimeout(1500); // longer than both autosave delays
		expect(patches).toEqual([]);
		await expect(app.locator('.tiptap')).not.toContainText('NOPE');
		await expect(app.getByTestId('title')).not.toHaveValue(/NOPE/);
		expect(await bodyOf(page.id)).not.toContain('NOPE');

		// The appearance items are in the menu but do nothing; Move to trash is off too.
		const locked = await openMenu(app);
		await expect(locked.getByRole('menuitemcheckbox', { name: 'Lock page' })).toHaveAttribute('aria-checked', 'true');
		await expect(locked.getByTestId('menu-full-width')).toHaveAttribute('aria-disabled', 'true');
		await locked.getByTestId('menu-full-width').click({ force: true }); // aria-disabled: Playwright would wait forever for it to become enabled
		await locked.getByTestId('menu-font-mono').click({ force: true }); // aria-disabled: Playwright would wait forever for it to become enabled
		await expect(app.getByTestId('page-body')).toHaveAttribute('data-width', 'normal');
		await expect(app.getByTestId('page-body')).toHaveAttribute('data-font', 'sans');
		await expect(locked.getByTestId('menu-trash-page')).toHaveAttribute('aria-disabled', 'true');
		await locked.getByTestId('menu-trash-page').click({ force: true }); // aria-disabled: Playwright would wait forever for it to become enabled
		await expect(app).toHaveURL(new RegExp(`/p/${page.id}$`), { timeout: 20_000 });
		expect((await getPage(me, page.id)).trashed_at).toBeNull();
		await expect(locked).toBeVisible(); // a disabled item does not close the menu
		await app.keyboard.press('Escape');

		// A reload keeps it locked, and the server-rendered page already says so.
		expect(await (await app.request.get(`/p/${page.id}`)).text()).toContain('data-testid="locked-banner"');
		await reload(app);
		await expect(app.getByTestId('locked-banner')).toBeVisible();
		await expect(app.locator('.tiptap')).toHaveAttribute('contenteditable', 'false');
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', true);

		// Unlock from the banner: editable again, and edits are saved.
		await app.getByTestId('unlock').click();
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await expect(app.getByTestId('toast')).toHaveText('Page unlocked');
		await expect(app.locator('.tiptap')).toHaveAttribute('contenteditable', 'true');
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', false);
		await expect(app.getByTestId('toolbar')).toBeVisible();
		await typeAtEnd(app, ' after unlock');
		await serverHas(`/api/pages/${page.id}`, (j) => JSON.stringify(j.content), (v) => v.includes('after unlock'));
		await reload(app);
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await expect(app.locator('.tiptap')).toContainText('after unlock');
		expect((await (await me.get(`/api/pages/${page.id}/settings`)).json()).locked).toBe(false);
	});

	test('the menu toggle locks and unlocks, and focus goes back to the button that opened the menu', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('LockToggle') });
		await go(app, `/p/${page.id}`);
		await (await openMenu(app)).getByTestId('menu-lock').click();
		await expect(app.getByTestId('locked-banner')).toBeVisible();
		await expect(menuButton(app)).toBeFocused();
		await (await openMenu(app)).getByTestId('menu-lock').click();
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', false);
		expect((await getPage(me, page.id)).locked).toBe(false);
	});

	test('a locked database: cells, rows and the board are read-only; unlocking makes them editable again', async ({ app }) => {
		const db = await newPage(me, { kind: 'database', title: uniq('LockDb') });
		await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'row one', status: 'todo' } } });
		await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'row two', status: 'doing' } } });
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('add-row')).toBeVisible();
		await (await openMenu(app)).getByTestId('menu-lock').click();
		await expect(app.getByTestId('locked-banner')).toBeVisible();

		await expect(app.getByTestId('row')).toHaveCount(2);
		await expect(app.getByTestId('cell-title').first()).toHaveJSProperty('readOnly', true);
		await expect(app.getByTestId('cell-status').first()).toBeDisabled();
		await expect(app.getByTestId('add-row')).toHaveCount(0);
		await expect(app.getByRole('button', { name: 'Delete row' })).toHaveCount(0);
		await app.getByTestId('cell-title').first().click({ force: true });
		await app.keyboard.type('NOPE');
		await app.keyboard.press('Tab');
		const rows = (await (await me.get(`/api/pages/${db.id}/rows`)).json()) as { props: { title: string } }[];
		expect(rows.map((r) => r.props.title).sort()).toEqual(['row one', 'row two']);

		await app.getByRole('tab', { name: 'Board' }).click();
		for (const card of await app.getByTestId('card').all()) await expect(card).toHaveAttribute('draggable', 'false');

		await reload(app);
		await expect(app.getByTestId('locked-banner')).toBeVisible();
		await app.getByTestId('unlock').click();
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await app.getByRole('tab', { name: 'Table' }).click();
		await expect(app.getByTestId('add-row')).toBeVisible();
		await app.getByTestId('add-row').click();
		await serverHas(`/api/pages/${db.id}/rows`, (j) => j.length, (n) => n === 3);
	});

	test('a lock set elsewhere is noticed on the next save: the page turns read-only, says why, and does not retry forever', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('LockedElsewhere') });
		await go(app, `/p/${page.id}`);
		await expect(app.locator('.tiptap')).toBeVisible();
		await lock(me, page.id); // "another window"
		const patches: string[] = [];
		app.on('request', (r) => r.method() === 'PATCH' && r.url().includes(page.id) && patches.push(r.postData() ?? ''));
		await typeAtEnd(app, 'written after the lock');
		await expect(app.getByTestId('locked-banner')).toBeVisible({ timeout: 10_000 });
		await expect(app.getByTestId('error')).toContainText('locked in another window');
		await expect(app.locator('.tiptap')).toHaveAttribute('contenteditable', 'false');
		await expect(app.getByTestId('save-state')).not.toHaveText(/failed/i);
		const sent = patches.length;
		expect(sent).toBe(1);
		await app.waitForTimeout(6000); // longer than the autosave retry delay
		expect(patches.length).toBe(sent);
		expect(await bodyOf(page.id)).not.toContain('written after the lock');
	});

	test('if the latest edit cannot be saved the page is not locked, and says so', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('LockNeedsSave') });
		await go(app, `/p/${page.id}`);
		await expect(app.locator('.tiptap')).toBeVisible();
		await app.route('**/api/pages/*', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.continue()));
		await typeAtEnd(app, 'will not be saved');
		const menu = await openMenu(app);
		await menu.getByTestId('menu-lock').click();
		await expect(app.getByTestId('error')).toContainText('could not be saved yet');
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await expect(app.locator('.tiptap')).toHaveAttribute('contenteditable', 'true'); // still editable: nothing was lost
		expect((await getPage(me, page.id)).locked).toBe(false);
	});

	test('version history of a locked page can be read but not restored', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('LockHistory') });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('first')) } });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('second')) }, headers: { 'x-flow-snapshot-interval-ms': '0' } });
		await go(app, `/p/${page.id}`);
		await (await openMenu(app)).getByTestId('menu-lock').click();
		await expect(app.getByTestId('locked-banner')).toBeVisible();
		await (await openMenu(app)).getByTestId('open-history').click();
		const panel = app.getByTestId('version-history');
		await expect(panel.getByTestId('version-item').first()).toBeVisible();
		await expect(panel.getByTestId('version-preview-body')).toContainText('first');
		await expect(panel.getByTestId('restore-version')).toBeDisabled();
		await expect(panel.getByTestId('restore-locked')).toContainText('Unlock');
	});

	test('duplicating a locked page from the menu opens an unlocked, editable copy', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('LockDup') });
		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('to be copied')) } });
		await lock(me, page.id);
		await go(app, `/p/${page.id}`);
		await (await openMenu(app)).getByTestId('menu-duplicate-page').click();
		await expect(app).not.toHaveURL(new RegExp(`/p/${page.id}$`), { timeout: 20_000 });
		await expect(app.getByTestId('title')).toHaveValue(`${page.title} (copy)`);
		await expect(app.getByTestId('locked-banner')).toHaveCount(0);
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', false);
		await expect(app.locator('.tiptap')).toContainText('to be copied');
		await expect(app.locator('.tiptap')).toHaveAttribute('contenteditable', 'true');
		expect((await getPage(me, page.id)).locked).toBe(true);
	});
});

// ================================================================================================== browser: image icons

test.describe('image icons (browser)', () => {
	test('upload an image as the icon: header, sidebar and breadcrumbs show it; it survives a reload; replace, random and remove work', async ({ app }) => {
		const external: string[] = [];
		app.on('request', (r) => {
			const u = new URL(r.url());
			if (u.origin !== new URL(BASE).origin && u.protocol.startsWith('http')) external.push(r.url());
		});
		const parent = await newPage(me, { kind: 'doc', title: uniq('IconParent') });
		const child = await newPage(me, { kind: 'doc', title: uniq('IconChild'), parent_id: parent.id });
		await go(app, `/p/${parent.id}`);
		const button = app.getByTestId('icon-button');
		await expect(button).toHaveText('📄');

		await button.click();
		const picker = app.getByTestId('emoji-picker');
		await expect(picker).toBeVisible();
		await expect(picker.getByRole('tab', { name: 'Emoji' })).toHaveAttribute('aria-selected', 'true');
		await picker.getByRole('tab', { name: 'Upload' }).click();
		await expect(picker.getByRole('tab', { name: 'Upload' })).toHaveAttribute('aria-selected', 'true');
		await expect(picker.getByTestId('icon-upload-panel')).toContainText('up to 2 MB');
		await picker.getByTestId('icon-upload-input').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG_1PX });

		const img = button.locator('img');
		await expect(img).toBeVisible();
		await expect(picker).toHaveCount(0);
		const src = (await img.getAttribute('src'))!;
		expect(src).toMatch(FILE_SRC);
		await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { message: 'the icon image actually loads' }).toBe(true);
		const stored = await serverHas(`/api/pages/${parent.id}`, (j) => j.icon as string, (v) => /^file:/.test(v));
		expect(stored).toBe(`file:${src.replace('/api/files/', '')}`);
		await expect(app.getByTestId('tree-item').filter({ hasText: parent.title }).locator(`img[src="${src}"]`)).toBeVisible();

		await reload(app);
		await expect(button.locator('img')).toHaveAttribute('src', src);
		await expect(app.getByTestId('tree-item').filter({ hasText: parent.title }).locator(`img[src="${src}"]`)).toBeVisible();

		// A sub-page shows it in its breadcrumbs.
		await go(app, `/p/${child.id}`);
		await expect(app.getByTestId('breadcrumbs').locator(`img[src="${src}"]`)).toBeVisible();

		// Replace with another image, then a random emoji, then remove.
		await go(app, `/p/${parent.id}`);
		await button.click();
		await expect(picker.getByRole('tab', { name: 'Upload' })).toHaveAttribute('aria-selected', 'true'); // opens on the tab of the current icon
		await expect(picker.getByTestId('icon-upload')).toContainText('Replace the image');
		await picker.getByTestId('icon-upload-input').setInputFiles({ name: 'other.png', mimeType: 'image/png', buffer: Buffer.concat([PNG_1PX, Buffer.from([0, 1, 2])]) });
		const second = await serverHas(`/api/pages/${parent.id}`, (j) => j.icon as string, (v) => /^file:/.test(v) && v !== stored);
		expect(second).not.toBe(stored);
		await expect(button.locator('img')).toHaveAttribute('src', `/api/files/${second.slice(5)}`);

		await button.click();
		await picker.getByTestId('random-icon').click();
		await expect(picker).toHaveCount(0);
		const random = await serverHas(`/api/pages/${parent.id}`, (j) => j.icon as string | null, (v) => v !== null && !v.startsWith('file:'));
		expect(EMOJIS.some((e) => e.char === random)).toBe(true);
		await expect(button).toHaveText(random!);
		await expect(button.locator('img')).toHaveCount(0);

		await button.click();
		await picker.getByTestId('remove-icon').click();
		await expect(button).toHaveText('📄');
		await serverHas(`/api/pages/${parent.id}`, (j) => j.icon, (v) => v === null);
		expect(external, 'no request left this origin').toEqual([]);
	});

	test('the 2 MB limit and the file type are enforced in the browser before anything is uploaded; a refusal from the server is shown and undone', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('IconLimits') });
		await go(app, `/p/${page.id}`);
		const uploads: string[] = [];
		app.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/api/files') && uploads.push(r.url()));
		await app.getByTestId('icon-button').click();
		await app.getByTestId('icon-tab-upload').click();
		const input = app.getByTestId('icon-upload-input');
		const error = app.getByTestId('icon-upload-error');

		await input.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: bigPng(2 * 1024 * 1024 + 1) });
		await expect(error).toContainText('larger than 2 MB');
		await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
		await expect(error).toContainText('PNG, JPEG, GIF, WebP or AVIF');
		await input.setInputFiles({ name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
		await expect(error).toContainText('empty');
		await input.setInputFiles({ name: 'vector.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
		await expect(error).toContainText('PNG, JPEG, GIF, WebP or AVIF');
		expect(uploads).toEqual([]);
		expect((await getPage(me, page.id)).icon).toBeNull();

		// A file the browser accepts but the server judges differently (the bytes are not an image) is explained.
		await input.setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('this is not a png at all') });
		await expect(error).toContainText(/unsupported image type/i);
		expect(uploads).toHaveLength(1);

		// A server-side refusal of the icon itself: shown in the page, the icon goes back to what it was.
		await app.route('**/api/pages/*', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 413, json: { message: 'the icon image is too large (max 2 MB)' } }) : route.continue()));
		await input.setInputFiles({ name: 'ok.png', mimeType: 'image/png', buffer: PNG_1PX });
		await expect(app.getByTestId('error')).toHaveText('the icon image is too large (max 2 MB)');
		await expect(app.getByTestId('icon-button')).toHaveText('📄');
		await expect(app.getByTestId('icon-button').locator('img')).toHaveCount(0);
		expect((await getPage(me, page.id)).icon).toBeNull();
	});

	test('the picker is keyboard friendly: arrows switch tabs, Esc closes and returns focus, Tab stays inside', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('IconKeys') });
		await go(app, `/p/${page.id}`);
		const button = app.getByTestId('icon-button');
		await button.click();
		const picker = app.getByTestId('emoji-picker');
		await expect(app.getByTestId('emoji-search')).toBeFocused();
		const emojiTab = picker.getByRole('tab', { name: 'Emoji' });
		const uploadTab = picker.getByRole('tab', { name: 'Upload' });
		await emojiTab.focus();
		await app.keyboard.press('ArrowRight');
		await expect(uploadTab).toBeFocused();
		await expect(uploadTab).toHaveAttribute('aria-selected', 'true');
		await expect(picker.getByTestId('icon-upload')).toBeVisible();
		await app.keyboard.press('ArrowLeft');
		await expect(emojiTab).toBeFocused();
		await expect(app.getByTestId('emoji-search')).toBeVisible();
		for (let i = 0; i < 8; i++) {
			await app.keyboard.press('Tab');
			expect(await picker.evaluate((el) => el.contains(document.activeElement))).toBe(true);
		}
		await app.keyboard.press('Escape');
		await expect(picker).toHaveCount(0);
		await expect(button).toBeFocused();
	});

	test('an image icon is drawn in the search dialog too (everything goes through PageIcon)', async ({ app }) => {
		const file = await upload(me);
		const page = await newPage(me, { kind: 'doc', title: uniq('IconEverywhere'), icon: `file:${file.key}` });
		await go(app, '/');
		await app.keyboard.press('Control+k');
		await app.getByRole('combobox').first().fill(page.title);
		await expect(app.getByRole('dialog').getByText(page.title).first()).toBeVisible();
		await expect(app.getByRole('dialog').locator(`img[src="/api/files/${file.key}"]`).first()).toBeVisible();
	});
});

// ================================================================================================== browser: page menu

test.describe('page menu (browser)', () => {
	test('Copy link puts the absolute address on the clipboard and says so; without a clipboard it still helps', async ({ app }) => {
		await app.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
		const page = await newPage(me, { kind: 'doc', title: uniq('CopyLink') });
		await go(app, `/p/${page.id}`);
		await (await openMenu(app)).getByTestId('menu-copy-link').click();
		await expect(optionsMenu(app)).toHaveCount(0); // the menu closes
		await expect(app.getByTestId('toast')).toHaveText('Link copied');
		expect(await app.evaluate(() => navigator.clipboard.readText())).toBe(`${BASE}/p/${page.id}`);
		await expect(app.getByTestId('toast')).toHaveCount(0, { timeout: 8000 }); // it fixes itself

		// No clipboard API (an insecure page, an old browser): the old copy command, or at least the address is shown.
		await app.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
		await reload(app);
		expect(await app.evaluate(() => navigator.clipboard)).toBeUndefined();
		await (await openMenu(app)).getByTestId('menu-copy-link').click();
		await expect(app.getByTestId('toast')).toHaveText(new RegExp(`^(Link copied|Copy this link: ${BASE}/p/${page.id})$`));
	});

	test('Open in new tab is a real link to the same page', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('NewTab') });
		await go(app, `/p/${page.id}`);
		const link = (await openMenu(app)).getByTestId('menu-new-tab');
		await expect(link).toHaveRole('menuitem');
		await expect(link).toHaveAttribute('href', `/p/${page.id}`);
		await expect(link).toHaveAttribute('target', '_blank');
		await expect(link).toHaveAttribute('rel', /noopener/);
		const popup = app.context().waitForEvent('page');
		await link.click();
		const opened = await popup;
		await opened.waitForLoadState('domcontentloaded');
		expect(new URL(opened.url()).pathname).toBe(`/p/${page.id}`);
		await opened.close();
	});

	test('Duplicate saves what is on screen first, opens the copy, and the sidebar lists both', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('MenuDup') });
		await go(app, `/p/${page.id}`);
		await typeAtEnd(app, 'fresh words'); // not saved yet when Duplicate is clicked
		await (await openMenu(app)).getByTestId('menu-duplicate-page').click();
		await expect(app).not.toHaveURL(new RegExp(`/p/${page.id}$`), { timeout: 20_000 });
		await expect(app.getByTestId('title')).toHaveValue(`${page.title} (copy)`);
		await expect(app.locator('.tiptap')).toContainText('fresh words');
		const copyId = app.url().match(/\/p\/([0-9a-f-]{36})$/)![1]!;
		expect(copyId).not.toBe(page.id);
		expect(await bodyOf(copyId)).toContain('fresh words');
		expect(await bodyOf(page.id)).toContain('fresh words');
		await expect(app.getByTestId('tree-item').filter({ hasText: page.title }).first()).toBeVisible();
		expect(await app.getByTestId('tree-item').filter({ hasText: page.title }).count()).toBeGreaterThanOrEqual(2);
	});

	test('Favorite / Unfavorite from the menu agrees with the header button, the server and a reload', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('MenuFav') });
		await go(app, `/p/${page.id}`);
		const fav = () => optionsMenu(app).getByRole('menuitem', { name: /^(Favorite|Unfavorite)$/ });
		await openMenu(app);
		await expect(fav()).toHaveText('Favorite');
		await fav().click();
		await expect(app.getByTestId('favorite')).toHaveText('★ Favorited');
		await serverHas(`/api/pages/${page.id}`, (j) => j.favorite, (v) => v === true);
		await openMenu(app);
		await expect(fav()).toHaveText('Unfavorite');
		await app.keyboard.press('Escape');
		await reload(app);
		await expect(app.getByTestId('favorite')).toHaveText('★ Favorited');
		await openMenu(app);
		await expect(fav()).toHaveText('Unfavorite');
		await fav().click();
		await expect(app.getByTestId('favorite')).toHaveText('☆ Favorite');
		await serverHas(`/api/pages/${page.id}`, (j) => j.favorite, (v) => v === false);
	});

	test('Move to trash from the menu trashes the page and leaves it', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('MenuTrash') });
		await go(app, `/p/${page.id}`);
		await (await openMenu(app)).getByTestId('menu-trash-page').click();
		await expect(app).toHaveURL(/\/$/, { timeout: 20_000 });
		await serverHas(`/api/pages/${page.id}`, (j) => j.trashed_at, (v) => v !== null);
		await expect(app.getByTestId('tree-item').filter({ hasText: page.title })).toHaveCount(0);
	});

	test('the info block shows created, last edited, words, characters and reading time, and follows typing', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('MenuInfo') });
		await go(app, `/p/${page.id}`);
		await openMenu(app);
		await expect(app.getByTestId('info-words')).toHaveText('0');
		await expect(app.getByTestId('info-characters')).toHaveText('0');
		await expect(app.getByTestId('info-reading')).toHaveText('None');
		await app.keyboard.press('Escape');

		await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('one two three four five'), p('six seven')) } });
		await reload(app);
		await openMenu(app);
		await expect(app.getByTestId('info-words')).toHaveText('7');
		await expect(app.getByTestId('info-characters')).toHaveText('33'); // "one two three four five six seven"
		await expect(app.getByTestId('info-reading')).toHaveText('1 minute');
		const created = (await getPage(me, page.id)).created_at as unknown as number;
		const expectedCreated = await app.evaluate((t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), created);
		await expect(app.getByTestId('info-created')).toHaveText(expectedCreated);
		await expect(app.getByTestId('info-edited')).toHaveText(/just now|minute/);
		await app.keyboard.press('Escape');

		await typeAtEnd(app, ' eight nine');
		await expect(app.getByTestId('word-count')).toHaveText('9 words'); // the footer is debounced; so is the menu's number
		await openMenu(app);
		await expect(app.getByTestId('info-words')).toHaveText('9');
		await expect(app.getByTestId('info-characters')).toHaveText('44'); // "... six seven eight nine"
	});

	test('export links: documents get Markdown, HTML and plain text; databases CSV; all are downloads', async ({ app }) => {
		const docPage = await newPage(me, { kind: 'doc', title: uniq('Exports') });
		const dbPage = await newPage(me, { kind: 'database', title: uniq('ExportsDb') });
		await go(app, `/p/${docPage.id}`);
		const menu = await openMenu(app);
		for (const [id, format] of [['export-md', 'md'], ['export-html', 'html'], ['export-txt', 'txt']] as const) {
			await expect(menu.getByTestId(id)).toHaveAttribute('href', `/api/pages/${docPage.id}/export?format=${format}`);
			await expect(menu.getByTestId(id)).toHaveAttribute('download', '');
			await expect(menu.getByTestId(id)).toHaveRole('menuitem');
		}
		await expect(menu.getByTestId('export-csv')).toHaveCount(0);
		await go(app, `/p/${dbPage.id}`);
		const dbMenu = await openMenu(app);
		await expect(dbMenu.getByTestId('export-csv')).toHaveAttribute('href', `/api/pages/${dbPage.id}/export?format=csv`);
		for (const id of ['export-md', 'export-html', 'export-txt', 'open-history']) await expect(dbMenu.getByTestId(id)).toHaveCount(0);
		await expect(app.getByTestId('info-created')).toBeVisible(); // the database's info block has no document numbers
		await expect(app.getByTestId('info-words')).toHaveCount(0);
	});

	test('keyboard: the menu opens from the keyboard, the new items are reachable with arrows, Enter activates, Esc returns focus', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('MenuKeys') });
		await go(app, `/p/${page.id}`);
		await menuButton(app).focus();
		await app.keyboard.press('Enter');
		const menu = optionsMenu(app);
		await expect(menu.getByTestId('menu-full-width')).toBeFocused();
		const order = ['menu-full-width', 'menu-small-text', 'menu-font-sans', 'menu-font-serif', 'menu-font-mono', 'menu-lock', 'menu-copy-link', 'menu-new-tab', 'menu-duplicate-page', 'menu-favorite-page', 'open-history', 'export-md', 'export-html', 'export-txt', 'menu-trash-page'];
		for (const id of order.slice(1)) {
			await app.keyboard.press('ArrowDown');
			await expect(menu.getByTestId(id)).toBeFocused();
		}
		await app.keyboard.press('ArrowDown'); // wraps
		await expect(menu.getByTestId('menu-full-width')).toBeFocused();
		await app.keyboard.press('End');
		await expect(menu.getByTestId('menu-trash-page')).toBeFocused();
		await app.keyboard.press('Home');
		for (let i = 0; i < 5; i++) await app.keyboard.press('ArrowDown'); // Lock page
		await expect(menu.getByTestId('menu-lock')).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('locked-banner')).toBeVisible();
		await expect(menuButton(app)).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(menu).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(menuButton(app)).toBeFocused();
	});

	test('a pasted line break in the title becomes a space; the title is saved as one line', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('OneLine') });
		await go(app, `/p/${page.id}`);
		const title = app.getByTestId('title');
		await title.fill('first line\nsecond line');
		await expect(title).toHaveValue('first line second line');
		await serverHas(`/api/pages/${page.id}`, (j) => j.title, (v) => v === 'first line second line');
	});
});

// ================================================================================================== browser: phone layout

test.describe('phone layout (375 px)', () => {
	test('long titles wrap, the header fits, and the menu, the picker and the banner stay on screen', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 812 });
		const long = `${uniq('Phone')} a very long title that has to wrap onto several lines on a small screen ${'x'.repeat(60)}`;
		const page = await newPage(me, { kind: 'doc', title: long });
		await go(app, `/p/${page.id}`);
		const fits = async (what: string) => {
			const overflow = await app.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
			expect(overflow, `${what}: no sideways scrolling`).toBeLessThanOrEqual(0);
		};
		await fits('page');
		const title = app.getByTestId('title');
		const box = (await title.boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		const lineHeight = await title.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
		expect(box.height, 'the title wraps onto several lines').toBeGreaterThan(lineHeight * 2.5);
		expect(await title.evaluate((el: HTMLTextAreaElement) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

		for (const id of ['save-state', 'add-cover', 'favorite', 'trash', 'page-options-button']) {
			const b = (await app.getByTestId(id).boundingBox())!;
			expect(b.x, id).toBeGreaterThanOrEqual(0);
			expect(b.x + b.width, id).toBeLessThanOrEqual(375);
		}
		const tap = (await menuButton(app).boundingBox())!;
		expect(tap.height).toBeGreaterThanOrEqual(34);

		const menu = await openMenu(app);
		const mb = (await app.getByTestId('page-options').boundingBox())!;
		expect(mb.x).toBeGreaterThanOrEqual(0);
		expect(mb.x + mb.width).toBeLessThanOrEqual(375);
		expect(mb.y + mb.height).toBeLessThanOrEqual(812);
		await expect(app.getByTestId('info-created')).toBeVisible();
		await menu.getByTestId('menu-lock').click();
		const banner = app.getByTestId('locked-banner');
		await expect(banner).toBeVisible();
		const bb = (await banner.boundingBox())!;
		expect(bb.x + bb.width).toBeLessThanOrEqual(375);
		await expect(app.getByTestId('unlock')).toBeInViewport();
		await fits('locked page');
		await app.getByTestId('unlock').click();
		await expect(banner).toHaveCount(0);

		await app.getByTestId('icon-button').click();
		await app.getByTestId('icon-tab-upload').click();
		const pb = (await app.getByTestId('emoji-picker').boundingBox())!;
		expect(pb.x).toBeGreaterThanOrEqual(0);
		expect(pb.x + pb.width).toBeLessThanOrEqual(375);
		await expect(app.getByTestId('icon-upload')).toBeInViewport();
		await fits('icon picker');
		await app.keyboard.press('Escape');

		await app.getByTestId('add-cover').click();
		const cb = (await app.getByTestId('cover-menu').boundingBox())!;
		expect(cb.x).toBeGreaterThanOrEqual(0);
		expect(cb.x + cb.width).toBeLessThanOrEqual(375);
		await fits('cover menu');
	});
});

// ================================================================================================== browser: motion

test.describe('reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });
	test('menus appear without animation when the system asks for reduced motion', async ({ app }) => {
		const page = await newPage(me, { kind: 'doc', title: uniq('Still') });
		await go(app, `/p/${page.id}`);
		expect(await app.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
		await openMenu(app);
		expect(await app.getByTestId('page-options').evaluate((el) => el.getAnimations().length)).toBe(0);
		await app.keyboard.press('Escape');
		await app.getByTestId('icon-button').click();
		expect(await app.getByTestId('emoji-picker').evaluate((el) => el.getAnimations().length)).toBe(0);
	});
});

// ================================================================================================== browser: dark and light

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });
		test('the lock banner, the page menu with its info block, the icon picker (both tabs), the toast and the title are readable', async ({ app }) => {
			const page = await newPage(me, { kind: 'doc', title: uniq('Readable') });
			await me.patch(`/api/pages/${page.id}`, { data: { content: doc(p('some readable body text')) } });
			await go(app, `/p/${page.id}`);
			await expectReadable(app, scheme);

			const menu = await openMenu(app);
			await expectTextReadable(app, scheme, '[data-testid=page-options]', 10);
			await menu.getByTestId('menu-lock').click();
			await expect(app.getByTestId('locked-banner')).toBeVisible();
			await expect(app.getByTestId('toast')).toBeVisible();
			await expectTextReadable(app, scheme, '[aria-live=polite]', 0); // the toast's live region
			await expectTextReadable(app, scheme, '[data-testid=locked-banner]', 2);

			await openMenu(app); // the locked variant, with disabled items
			await expectTextReadable(app, scheme, '[data-testid=page-options]', 10);
			await app.keyboard.press('Escape');
			await expectReadable(app, scheme);
			await app.getByTestId('unlock').click();
			await expect(app.getByTestId('locked-banner')).toHaveCount(0);

			await app.getByTestId('icon-button').click();
			await expectTextReadable(app, scheme, '[data-testid=emoji-picker]', 5);
			await app.getByTestId('icon-tab-upload').click();
			await expectTextReadable(app, scheme, '[data-testid=emoji-picker]', 4);
			await app.getByTestId('icon-upload-input').setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
			await expect(app.getByTestId('icon-upload-error')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid=emoji-picker]', 5);
			await app.keyboard.press('Escape');
			await expectReadable(app, scheme);
		});
	});
}
