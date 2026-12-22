import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, signedIn, uniq } from './helpers';

// The database shell and client core (src/lib/components/database/): view tabs and their menus, the toolbar, layout
// changes that add the property a layout needs, undo / redo, optimistic edits that revert on failure, schema edits that
// can never poison later saves, re-reading when the tab comes back, read-only and trashed databases, phone width, dark
// and light. Every test creates its own uniquely named database through the API and removes it afterwards.

let me: APIRequestContext;
const made: string[] = [];

test.beforeAll(async () => {
	me = await signedIn(ME);
});
test.afterAll(async () => {
	for (const id of made) {
		await me.delete(`/api/pages/${id}`).catch(() => {});
		await me.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	await me.dispose();
});

type Prop = { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[] };
type ViewJson = { id: string; type: string; name: string; groupBy?: string; dateProp?: string; [k: string]: unknown };
type SchemaJson = { properties: Prop[]; views: ViewJson[] };
type RowJson = { id: string; props: Record<string, unknown>; position: number; has_content?: boolean };

async function ok<T = any>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}
/** A new database owned by the test user (default schema unless `schema` is given). */
async function newDb(schema?: SchemaJson, title = uniq('Shell')) {
	const db = await ok<{ id: string; schema: SchemaJson }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
	made.push(db.id);
	if (schema) await ok(await me.patch(`/api/pages/${db.id}`, { data: { schema } }));
	return { id: db.id, title };
}
const schemaOf = async (id: string) => (await ok<{ schema: SchemaJson }>(await me.get(`/api/pages/${id}`))).schema;
const rowsOf = async (id: string) => ok<RowJson[]>(await me.get(`/api/pages/${id}/rows`));
const addRowApi = async (id: string, props: Record<string, unknown>, extra: object = {}) => ok<RowJson>(await me.post(`/api/pages/${id}/rows`, { data: { props, ...extra } }));
/** Moves focus to the page body (as if the user clicked on empty space) without touching any control. */
const blurAll = (app: Page) => app.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
const titles = async (id: string) => (await rowsOf(id)).map((r) => r.props.title ?? null);
const lock = async (id: string, locked = true) => ok(await me.put(`/api/pages/${id}/settings`, { data: { locked } }));

const tabsOf = (app: Page) => app.getByTestId('db-tabs').getByRole('tab');
const tab = (app: Page, name: string) => app.getByTestId('db-tabs').getByRole('tab', { name, exact: true });
const cellOf = (row: Locator, label = 'Name') => row.getByLabel(label, { exact: true });
const openViewMenu = async (app: Page) => {
	await app.getByTestId('db-tab-menu').click();
	await expect(app.getByTestId('db-view-menu')).toBeVisible();
};
/** The calls the page makes that change a database page (schema saves). */
const watchSchemaSaves = (app: Page, id: string) => {
	const saves: string[] = [];
	app.on('request', (r) => r.method() === 'PATCH' && r.url().endsWith(`/api/pages/${id}`) && saves.push(r.postData() ?? ''));
	return saves;
};

const ONE_VIEW: SchemaJson = { properties: [{ id: 'title', name: 'Name', type: 'title' }], views: [{ id: 't1', type: 'table', name: 'Table' }] };

// ===================================================================================================== views and tabs
test.describe('view tabs', () => {
	test('add, rename, duplicate and delete a view; every step is saved and survives a reload', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		await expect(tabsOf(app)).toHaveText(['Table', 'Board']);
		await expect(app.getByTestId('db-tabs')).toHaveAttribute('role', 'tablist');
		await expect(tab(app, 'Table')).toHaveAttribute('aria-selected', 'true');

		// add a view in another layout: it becomes the active one
		await app.getByTestId('db-add-view').click();
		await app.getByTestId('db-add-view-gallery').click();
		await expect(tab(app, 'Gallery')).toHaveAttribute('aria-selected', 'true');
		await expect(app.getByTestId('gallery-view')).toBeVisible();
		await expect.poll(async () => (await schemaOf(db.id)).views.map((v) => `${v.type}:${v.name}`)).toEqual(['table:Table', 'board:Board', 'gallery:Gallery']);

		// rename inline (Enter saves); focus goes back to the tab
		await openViewMenu(app);
		await app.getByTestId('db-view-rename').click();
		const name = app.getByTestId('db-view-name');
		await expect(name).toBeFocused();
		await name.fill('Roadmap');
		await name.press('Enter');
		await expect(tab(app, 'Roadmap')).toBeFocused();
		await expect.poll(async () => (await schemaOf(db.id)).views.map((v) => v.name)).toEqual(['Table', 'Board', 'Roadmap']);

		// duplicate: a copy right after the original, new ids, same layout
		await openViewMenu(app);
		await app.getByTestId('db-view-duplicate').click();
		await expect(tab(app, 'Roadmap copy')).toHaveAttribute('aria-selected', 'true');
		await expect.poll(async () => (await schemaOf(db.id)).views.map((v) => v.name)).toEqual(['Table', 'Board', 'Roadmap', 'Roadmap copy']);
		const views = (await schemaOf(db.id)).views;
		expect(new Set(views.map((v) => v.id)).size).toBe(4);
		expect(views[3]!.type).toBe('gallery');

		// delete asks first; Cancel keeps it, Delete removes it and a neighbour takes over
		await openViewMenu(app);
		await app.getByTestId('db-view-delete').click();
		await expect(app.getByTestId('confirm-dialog')).toContainText('Roadmap copy');
		await app.getByTestId('confirm-cancel').click();
		await expect(tabsOf(app)).toHaveCount(4);
		await openViewMenu(app);
		await app.getByTestId('db-view-delete').click();
		await app.getByTestId('confirm-ok').click();
		await expect(tabsOf(app)).toHaveText(['Table', 'Board', 'Roadmap']);
		await expect(tab(app, 'Roadmap')).toHaveAttribute('aria-selected', 'true');
		await expect.poll(async () => (await schemaOf(db.id)).views.length).toBe(3);

		await reload(app);
		await expect(tabsOf(app)).toHaveText(['Table', 'Board', 'Roadmap']);
	});

	test('rename: Escape cancels, an empty name is ignored, a long name is cut at 60 characters, double click renames too', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		await tab(app, 'Table').dblclick();
		const name = app.getByTestId('db-view-name');
		await expect(name).toBeFocused();
		await name.fill('Scratch');
		await name.press('Escape');
		await expect(tab(app, 'Table')).toBeFocused();
		await expect(tabsOf(app)).toHaveText(['Table', 'Board']);

		await tab(app, 'Table').dblclick();
		await app.getByTestId('db-view-name').fill('   ');
		await app.getByTestId('db-view-name').press('Enter');
		await expect(tabsOf(app)).toHaveText(['Table', 'Board']);

		await tab(app, 'Board').dblclick();
		await app.getByTestId('db-view-name').fill('x'.repeat(80));
		await app.getByTestId('db-view-name').press('Enter');
		await expect.poll(async () => (await schemaOf(db.id)).views[1]!.name.length).toBe(60);
	});

	test('the last view cannot be deleted, and 20 views is the limit', async ({ app }) => {
		const one = await newDb(ONE_VIEW);
		await go(app, `/p/${one.id}`);
		await openViewMenu(app);
		await expect(app.getByTestId('db-view-delete')).toHaveAttribute('aria-disabled', 'true');
		await app.getByTestId('db-view-delete').click({ force: true }); // it is aria-disabled: a click does nothing
		await expect(app.getByTestId('confirm-dialog')).toHaveCount(0);
		await expect(tabsOf(app)).toHaveCount(1);

		const many = await newDb({ ...ONE_VIEW, views: Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, type: 'table', name: `View ${i + 1}` })) });
		await go(app, `/p/${many.id}`);
		await expect(tabsOf(app)).toHaveCount(20);
		await app.getByTestId('db-add-view').click();
		await expect(app.getByTestId('db-add-view-board')).toHaveAttribute('aria-disabled', 'true');
		await app.getByTestId('db-add-view-board').click({ force: true });
		await expect(tabsOf(app)).toHaveCount(20);
		await app.keyboard.press('Escape');
		await openViewMenu(app);
		await expect(app.getByTestId('db-view-duplicate')).toHaveAttribute('aria-disabled', 'true');
		expect((await schemaOf(many.id)).views).toHaveLength(20);
	});

	test('the active view is remembered per database (and falls back to the first when it is gone)', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		await tab(app, 'Board').click();
		await expect(app.getByTestId('board-view')).toBeVisible();
		expect(await app.evaluate((k) => localStorage.getItem(k), `flow:dbview:${db.id}`)).toBe('board');

		await reload(app);
		await expect(tab(app, 'Board')).toHaveAttribute('aria-selected', 'true');
		await expect(app.getByTestId('board-view')).toBeVisible();

		await app.evaluate((k) => localStorage.setItem(k, 'no-such-view'), `flow:dbview:${db.id}`);
		await reload(app);
		await expect(tab(app, 'Table')).toHaveAttribute('aria-selected', 'true');
		await expect(app.getByTestId('table-view')).toBeVisible();
	});

	test('the tabs are a real tablist: roving tabindex, arrow keys, Home / End, F2 renames, Tab leaves the list', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		const table = tab(app, 'Table');
		const board = tab(app, 'Board');
		await expect(table).toHaveAttribute('tabindex', '0');
		await expect(board).toHaveAttribute('tabindex', '-1');
		await expect(table).toHaveAttribute('aria-controls', /-panel$/);
		await expect(app.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', (await table.getAttribute('id'))!);

		await table.focus();
		await app.keyboard.press('ArrowRight');
		await expect(board).toBeFocused();
		await expect(board).toHaveAttribute('aria-selected', 'true');
		await expect(board).toHaveAttribute('tabindex', '0');
		await expect(table).toHaveAttribute('tabindex', '-1');
		await expect(app.getByTestId('board-view')).toBeVisible();
		await app.keyboard.press('ArrowRight'); // wraps
		await expect(table).toBeFocused();
		await app.keyboard.press('End');
		await expect(board).toBeFocused();
		await app.keyboard.press('Home');
		await expect(table).toBeFocused();
		await app.keyboard.press('ArrowLeft'); // wraps backwards
		await expect(board).toBeFocused();

		await app.keyboard.press('F2');
		await expect(app.getByTestId('db-view-name')).toBeFocused();
		await app.keyboard.press('Escape');
		await expect(board).toBeFocused();

		await app.keyboard.press('Tab'); // out of the tablist, onto the view menu button
		await expect(app.getByTestId('db-tab-menu')).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('db-view-rename')).toBeFocused();
		await app.keyboard.press('ArrowDown');
		await expect(app.getByTestId('db-view-duplicate')).toBeFocused();
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-view-menu')).toHaveCount(0);
		await expect(app.getByTestId('db-tab-menu')).toBeFocused();
	});
});

// ===================================================================================================== layout changes
test.describe('layout changes add what the layout needs', () => {
	test('board creates a Status select, calendar creates a Date, going back loses nothing', async ({ app }) => {
		const db = await newDb(ONE_VIEW);
		await go(app, `/p/${db.id}`);
		await openViewMenu(app);
		await app.getByTestId('db-view-layout-board').click();
		await expect(app.getByTestId('board-view')).toBeVisible();
		await expect(app.getByTestId('column-none')).toBeVisible();
		await expect(app.getByRole('region', { name: 'In progress', exact: true })).toBeVisible();
		await expect.poll(async () => (await schemaOf(db.id)).properties.map((p) => p.name)).toEqual(['Name', 'Status']);
		let schema = await schemaOf(db.id);
		const status = schema.properties[1]!;
		expect(status.type).toBe('select');
		expect(status.options!.map((o) => o.name)).toEqual(['To do', 'In progress', 'Done']);
		expect(schema.views[0]).toMatchObject({ type: 'board', groupBy: status.id });

		await openViewMenu(app);
		await app.getByTestId('db-view-layout-calendar').click();
		await expect(app.getByTestId('calendar-view')).toBeVisible();
		await expect.poll(async () => (await schemaOf(db.id)).properties.map((p) => p.name)).toEqual(['Name', 'Status', 'Date']);
		schema = await schemaOf(db.id);
		expect(schema.properties[2]).toMatchObject({ type: 'date' });
		expect(schema.views[0]).toMatchObject({ type: 'calendar', dateProp: schema.properties[2]!.id, groupBy: status.id });

		await openViewMenu(app);
		await app.getByTestId('db-view-layout-table').click();
		await expect(app.getByTestId('table-view')).toBeVisible();
		await expect(app.getByLabel('Property name')).toHaveCount(3); // Name, Status, Date: the new properties are real columns
		await expect.poll(async () => (await schemaOf(db.id)).views[0]!.type).toBe('table');
		await reload(app);
		await expect(app.getByLabel('Property name')).toHaveCount(3);
	});

	test('an existing select and date property are used, nothing is created; a new board view is a real board', async ({ app }) => {
		const db = await newDb(); // Name, Status (select), Due (date); a Table view and a Board view
		await go(app, `/p/${db.id}`);
		await openViewMenu(app);
		await app.getByTestId('db-view-layout-calendar').click();
		await expect.poll(async () => (await schemaOf(db.id)).views[0]!.type).toBe('calendar');
		let schema = await schemaOf(db.id);
		expect(schema.properties).toHaveLength(3);
		expect(schema.views[0]!.dateProp).toBe('due');

		await app.getByTestId('db-add-view').click();
		await app.getByTestId('db-add-view-board').click();
		await expect(tab(app, 'Board 2')).toHaveAttribute('aria-selected', 'true');
		await expect(app.getByTestId('board-view')).toBeVisible();
		await expect.poll(async () => (await schemaOf(db.id)).views.length).toBe(3);
		schema = await schemaOf(db.id);
		expect(schema.properties).toHaveLength(3);
		expect(schema.views[2]).toMatchObject({ type: 'board', groupBy: 'status', name: 'Board 2' });
	});

	test('a new board view on a database with no select creates one in the same save', async ({ app }) => {
		const db = await newDb(ONE_VIEW);
		await go(app, `/p/${db.id}`);
		await app.getByTestId('db-add-view').click();
		await app.getByTestId('db-add-view-board').click();
		await expect(app.getByTestId('board-view')).toBeVisible();
		await expect.poll(async () => (await schemaOf(db.id)).views.length).toBe(2);
		const schema = await schemaOf(db.id);
		expect(schema.properties.map((p) => p.name)).toEqual(['Name', 'Status']);
		expect(schema.views[1]!.groupBy).toBe(schema.properties[1]!.id);
	});
});

// ===================================================================================================== toolbar, rows, undo
test.describe('toolbar, rows and undo / redo', () => {
	test('the toolbar has the tools, and "New" adds a row in the table and a card in the board', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		const bar = app.getByTestId('db-toolbar');
		for (const id of ['db-filter', 'db-sort', 'db-layout', 'db-properties', 'db-search', 'db-undo', 'db-redo', 'db-new-row']) await expect(bar.getByTestId(id), id).toBeVisible();
		await expect(app.getByTestId('db-undo')).toBeDisabled();
		await expect(app.getByTestId('db-redo')).toBeDisabled();

		await app.getByTestId('db-new-row').click();
		await expect(app.getByTestId('row')).toHaveCount(1);
		await expect.poll(async () => (await rowsOf(db.id)).length).toBe(1);
		await tab(app, 'Board').click();
		await app.getByTestId('db-new-row').click();
		await expect(app.getByRole('region', { name: 'No value', exact: true }).getByTestId('card')).toHaveCount(2);
		await expect.poll(async () => (await rowsOf(db.id)).length).toBe(2);
	});

	test('undo and redo a cell edit, then the row creation itself, with the toolbar and the keyboard', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		await app.getByTestId('add-row').click();
		const row = app.getByTestId('row').first();
		const id = (await row.getAttribute('data-row-id'))!;
		await cellOf(row).fill('Alpha');
		await cellOf(row).blur();
		await expect.poll(() => titles(db.id)).toEqual(['Alpha']);

		await app.getByTestId('db-undo').click(); // the edit
		await expect(cellOf(row)).toHaveValue('');
		await expect.poll(() => titles(db.id)).toEqual([null]);
		await expect(app.getByTestId('db-redo')).toBeEnabled();
		await app.getByTestId('db-redo').click();
		await expect(cellOf(row)).toHaveValue('Alpha');
		await expect.poll(() => titles(db.id)).toEqual(['Alpha']);

		// keyboard, with focus outside any text field
		await blurAll(app);
		await app.keyboard.press('Control+z');
		await expect(cellOf(row)).toHaveValue('');
		await app.keyboard.press('Control+z'); // the creation
		await expect(app.getByTestId('row')).toHaveCount(0);
		await expect.poll(async () => (await rowsOf(db.id)).length).toBe(0);
		await expect(app.getByTestId('db-undo')).toBeDisabled();

		await app.keyboard.press('Control+Shift+z');
		await expect(app.getByTestId('row')).toHaveCount(1);
		await expect.poll(async () => (await rowsOf(db.id)).map((r) => r.id)).toEqual([id]); // the same row, not a lookalike
		await app.keyboard.press('Control+y');
		await expect(cellOf(app.getByTestId('row').first())).toHaveValue('Alpha');
		await expect.poll(() => titles(db.id)).toEqual(['Alpha']);
		await expect(app.getByTestId('db-redo')).toBeDisabled();
	});

	test('undo of a row delete brings the same row back in its place, with its body', async ({ app }) => {
		const db = await newDb();
		const a = await addRowApi(db.id, { title: 'First' });
		const b = await addRowApi(db.id, { title: 'Second' }, { content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body of second' }] }] } });
		await addRowApi(db.id, { title: 'Third' });
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('row')).toHaveCount(3);

		await app.getByTestId('row').nth(1).hover();
		await app.getByTestId('row').nth(1).getByTestId('delete-row').click();
		await expect(app.getByTestId('row')).toHaveCount(2);
		await expect.poll(() => titles(db.id)).toEqual(['First', 'Third']);
		expect((await me.get(`/api/rows/${b.id}`)).status()).toBe(404);

		await app.getByTestId('db-undo').click();
		await expect(app.getByTestId('row')).toHaveCount(3);
		await expect(cellOf(app.getByTestId('row').nth(1))).toHaveValue('Second');
		await expect.poll(async () => (await rowsOf(db.id)).length).toBe(3);
		const rows = await rowsOf(db.id);
		expect(rows.map((r) => r.props.title)).toEqual(['First', 'Second', 'Third']);
		expect(rows[0]!.id).toBe(a.id);
		expect(rows[1]!.id).toBe(b.id);
		const full = await ok<{ content: unknown }>(await me.get(`/api/rows/${b.id}`));
		expect(JSON.stringify(full.content)).toContain('body of second');

		await reload(app);
		await expect(cellOf(app.getByTestId('row').nth(1))).toHaveValue('Second');
		await expect(app.getByTestId('db-undo')).toBeDisabled(); // the history is not kept across a reload
	});
});

// ===================================================================================================== errors and queues
test.describe('failed and invalid edits', () => {
	test('a refused cell edit goes back to the saved value, says why, and the next edit still works', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'Keep' });
		await go(app, `/p/${db.id}`);
		let refuse = true;
		await app.route('**/api/rows/*', async (route) => {
			if (refuse && route.request().method() === 'PATCH') await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Nope, refused' }) });
			else await route.continue();
		});
		const cell = cellOf(app.getByTestId('row').first());
		await cell.fill('Changed');
		await cell.blur();
		await expect(app.getByTestId('db-error')).toHaveText('Nope, refused');
		await expect(cell).toHaveValue('Keep');
		expect(await titles(db.id)).toEqual(['Keep']);

		refuse = false;
		await cell.fill('Fine');
		await cell.blur();
		await expect(app.getByTestId('db-error')).toHaveCount(0);
		await expect.poll(() => titles(db.id)).toEqual(['Fine']);
		await app.getByTestId('db-undo').click(); // only the good edit is on the stack: the refused one left no step behind
		await expect(cell).toHaveValue('Keep');
		await expect.poll(() => titles(db.id)).toEqual(['Keep']);
		await expect(app.getByTestId('db-undo')).toBeDisabled();
	});

	test('an invalid schema edit is refused in the browser (nothing is sent) and never blocks the saves after it', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		const saves = watchSchemaSaves(app, db.id);
		await app.getByTestId('add-property').click();
		await app.getByTestId('new-property-name').fill('Priority');
		await app.getByTestId('new-property-type').selectOption('select');
		await app.getByTestId('create-property').click();
		await app.getByTestId('add-option').click();
		const option = app.getByTestId('options-editor').getByLabel('Option name').first();
		await expect(option).toHaveValue('Option 1');
		await expect.poll(() => saves.length).toBe(2);

		await option.fill('');
		await option.blur();
		await expect(app.getByTestId('db-error')).toContainText('needs a name');
		await expect(option).toHaveValue('Option 1'); // the field shows what is really saved
		await app.getByTestId('add-option').click();
		await app.getByTestId('options-editor').getByLabel('Option name').nth(1).fill('option 1'); // the same name in another case
		await app.getByTestId('options-editor').getByLabel('Option name').nth(1).blur();
		await expect(app.getByTestId('db-error')).toContainText('already has an option');
		await expect.poll(() => saves.length).toBe(3); // 2 + the second add-option; the two refused edits sent nothing

		await option.fill('Urgent');
		await option.blur();
		await expect(app.getByTestId('db-error')).toHaveCount(0);
		await expect.poll(() => saves.length).toBe(4);
		await expect.poll(async () => (await schemaOf(db.id)).properties[3]?.options?.map((o) => o.name)).toEqual(['Urgent', 'Option 2']);
	});

	test('a property cannot get a 51st option, a repeated name or an empty name', async ({ app }) => {
		const options = Array.from({ length: 50 }, (_, i) => ({ id: `o${i}`, name: `Choice ${i + 1}`, color: 'gray' }));
		const db = await newDb({ properties: [...ONE_VIEW.properties, { id: 'pri', name: 'Priority', type: 'select', options }], views: ONE_VIEW.views });
		await go(app, `/p/${db.id}`);
		const saves = watchSchemaSaves(app, db.id);
		await app.getByTitle('Edit options').click();
		await app.getByTestId('add-option').click();
		await expect(app.getByTestId('db-error')).toContainText('at most 50 options');
		await app.getByLabel('Property name').nth(1).fill('Name'); // repeats the title's name
		await app.getByLabel('Property name').nth(1).blur();
		await expect(app.getByTestId('db-error')).toContainText('already a property called');
		await expect(app.getByLabel('Property name').nth(1)).toHaveValue('Priority');
		await app.getByLabel('Property name').nth(1).fill('  ');
		await app.getByLabel('Property name').nth(1).blur();
		await expect(app.getByLabel('Property name').nth(1)).toHaveValue('Priority');
		expect(saves).toEqual([]);
		expect((await schemaOf(db.id)).properties[1]!.options).toHaveLength(50);
	});

	test('a schema save the server refuses is dropped; the next one is applied to the saved schema, not to the refused one', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		let patches = 0;
		let release: () => void = () => {};
		const held = new Promise<void>((r) => (release = r));
		await app.route(`**/api/pages/${db.id}`, async (route) => {
			if (route.request().method() === 'PATCH' && ++patches === 1) {
				await held; // the first save is still on its way when the second edit is made
				await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Schema refused' }) });
			} else await route.continue();
		});
		for (const name of ['First', 'Second']) {
			await app.getByTestId('add-property').click();
			await app.getByTestId('new-property-name').fill(name);
			await app.getByTestId('create-property').click();
		}
		await expect(app.getByLabel('Property name')).toHaveCount(5); // both show at once (optimistic)
		release();
		await expect(app.getByTestId('db-error')).toHaveText('Schema refused');
		await expect.poll(async () => (await schemaOf(db.id)).properties.map((p) => p.name)).toEqual(['Name', 'Status', 'Due', 'Second']);
		await expect(app.getByLabel('Property name')).toHaveCount(4); // the screen agrees: First is gone, Second stays
		await expect(app.getByLabel('Property name').last()).toHaveValue('Second');

		await app.getByTestId('add-property').click();
		await app.getByTestId('new-property-name').fill('Third');
		await app.getByTestId('create-property').click();
		await expect.poll(async () => (await schemaOf(db.id)).properties.map((p) => p.name)).toEqual(['Name', 'Status', 'Due', 'Second', 'Third']);
	});

	test('deleting a property asks in the app, erases its values and its references in the views', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'Row', status: 'todo', due: '2031-01-02' });
		await go(app, `/p/${db.id}`);
		await app.getByTitle('Delete property').nth(0).click(); // Status
		await expect(app.getByTestId('confirm-dialog')).toContainText('Status');
		await app.getByTestId('confirm-cancel').click();
		expect((await schemaOf(db.id)).properties).toHaveLength(3);
		await app.getByTitle('Delete property').nth(0).click();
		await app.getByTestId('confirm-ok').click();
		await expect(app.getByLabel('Property name')).toHaveCount(2);
		await expect.poll(async () => (await schemaOf(db.id)).properties.map((p) => p.name)).toEqual(['Name', 'Due']);
		const schema = await schemaOf(db.id);
		expect(schema.views.find((v) => v.type === 'board')!.groupBy).toBeUndefined(); // the board no longer points at it
		expect((await rowsOf(db.id))[0]!.props).toEqual({ title: 'Row', due: '2031-01-02' });
		await tab(app, 'Board').click();
		await expect(app.getByTestId('board-view')).toBeVisible();
	});

	test('removing a select option clears it from the rows that had it', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'One', status: 'doing' });
		await addRowApi(db.id, { title: 'Two', status: 'done' });
		await go(app, `/p/${db.id}`);
		await app.getByTitle('Edit options').click();
		const editor = app.getByTestId('options-editor');
		await expect(editor.getByLabel('Option name')).toHaveCount(3);
		await editor.getByLabel('Remove option').nth(1).click(); // In progress
		await expect(editor.getByLabel('Option name')).toHaveCount(2);
		await expect(cellOf(app.getByTestId('row').first(), 'Status').locator('option:checked')).toHaveText('—');
		await expect.poll(async () => (await rowsOf(db.id)).map((r) => r.props.status ?? null)).toEqual([null, 'done']);
		expect((await schemaOf(db.id)).properties[1]!.options!.map((o) => o.name)).toEqual(['To do', 'Done']);
	});
});

// ===================================================================================================== other windows, hidden tab
test.describe('the data follows other windows and never loses typing', () => {
	test('when the tab is focused again, rows and schema changed elsewhere appear', async ({ app }) => {
		const db = await newDb();
		const one = await addRowApi(db.id, { title: 'Before' });
		const gone = await addRowApi(db.id, { title: 'Doomed' });
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('row')).toHaveCount(2);

		await me.patch(`/api/rows/${one.id}`, { data: { props: { title: 'Changed elsewhere' } } });
		await me.delete(`/api/rows/${gone.id}`);
		await addRowApi(db.id, { title: 'Brand new' });
		const schema = await schemaOf(db.id);
		await me.patch(`/api/pages/${db.id}`, { data: { schema: { ...schema, properties: [...schema.properties, { id: 'extra', name: 'Extra', type: 'text' }] } } });

		// (a refresh is skipped when another one has just run, so ask again until the screen has caught up)
		await expect
			.poll(async () => {
				await app.evaluate(() => window.dispatchEvent(new Event('focus')));
				return [await app.getByLabel('Property name').count(), await cellOf(app.getByTestId('row').first()).inputValue()];
			})
			.toEqual([4, 'Changed elsewhere']);
		await expect(app.getByTestId('row')).toHaveCount(2);
		await expect(cellOf(app.getByTestId('row').nth(1))).toHaveValue('Brand new');
	});

	test('what is being typed is not replaced by a refresh, and a write on its way is not overwritten', async ({ app }) => {
		const db = await newDb();
		const one = await addRowApi(db.id, { title: 'One' });
		const two = await addRowApi(db.id, { title: 'Two' });
		await go(app, `/p/${db.id}`);
		await app.waitForTimeout(1200); // past the spacing between two refreshes, so the one asked for below really would run
		const first = cellOf(app.getByTestId('row').first());
		let reads = 0;
		app.on('request', (r) => r.method() === 'GET' && r.url().endsWith(`/api/pages/${db.id}/rows`) && reads++);

		// typing (not yet committed) while another window changes the same row
		await first.focus();
		await first.fill('My draft');
		await me.patch(`/api/rows/${one.id}`, { data: { props: { title: 'Elsewhere' } } });
		await app.evaluate(() => window.dispatchEvent(new Event('focus')));
		await app.waitForTimeout(500);
		expect(reads, 'no refresh while the user is typing').toBe(0);
		await expect(first).toHaveValue('My draft');
		await first.blur();
		await expect.poll(() => titles(db.id)).toEqual(['My draft', 'Two']);

		// a write that is still travelling: the refresh must wait for it and the screen keeps the new value throughout
		await app.waitForTimeout(1200);
		let release: () => void = () => {};
		const held = new Promise<void>((r) => (release = r));
		await app.route(`**/api/rows/${two.id}`, async (route) => {
			if (route.request().method() === 'PATCH') await held;
			await route.continue();
		});
		const second = cellOf(app.getByTestId('row').nth(1));
		await second.fill('Slow edit');
		await second.blur();
		await app.evaluate(() => window.dispatchEvent(new Event('focus')));
		await app.waitForTimeout(500);
		expect(reads, 'no refresh while a write is on its way').toBe(0);
		await expect(second).toHaveValue('Slow edit');
		release();
		await expect.poll(() => titles(db.id)).toEqual(['My draft', 'Slow edit']);
		await expect(second).toHaveValue('Slow edit');
	});

	test('typed text is committed without a blur when the tab is hidden or the page is hidden (nothing is lost on close)', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'A' });
		await addRowApi(db.id, { title: 'B' });
		await go(app, `/p/${db.id}`);
		const first = cellOf(app.getByTestId('row').first());
		await first.focus();
		await first.fill('Typed, never blurred');
		await app.evaluate(() => {
			Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
			document.dispatchEvent(new Event('visibilitychange'));
		});
		await expect.poll(() => titles(db.id)).toEqual(['Typed, never blurred', 'B']);
		await expect(first).toBeFocused(); // and the field was not taken away from the user

		const second = cellOf(app.getByTestId('row').nth(1));
		await second.focus();
		await second.fill('Typed again');
		await app.evaluate(() => window.dispatchEvent(new Event('pagehide')));
		await expect.poll(() => titles(db.id)).toEqual(['Typed, never blurred', 'Typed again']);
	});

	test('leaving the page right after typing saves what was typed', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'Start' });
		await go(app, `/p/${db.id}`);
		const cell = cellOf(app.getByTestId('row').first());
		await cell.focus();
		await cell.fill('Typed before leaving');
		await app.goto('/'); // a full navigation: pagehide, no blur
		await expect.poll(() => titles(db.id)).toEqual(['Typed before leaving']);
	});
});

// ===================================================================================================== read-only and trash
test.describe('locked and trashed databases', () => {
	test('a locked database says it is read-only, offers no way to change it, and still lets you look at every view', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'Fixed', status: 'todo' });
		await lock(db.id);
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('db-readonly')).toContainText('Read-only');
		await expect(app.getByTestId('row')).toHaveCount(1);
		for (const id of ['db-undo', 'db-redo', 'db-new-row', 'add-row', 'add-property', 'delete-row', 'db-tab-menu', 'db-add-view']) await expect(app.getByTestId(id), id).toHaveCount(0);
		await expect(cellOf(app.getByTestId('row').first())).toHaveJSProperty('readOnly', true);
		await blurAll(app);
		await app.keyboard.press('Control+z'); // nothing to undo, and nothing happens
		await tab(app, 'Board').click(); // looking is allowed
		await expect(app.getByTestId('board-view')).toBeVisible();
		await expect(app.getByTestId('card').first()).toHaveAttribute('draggable', 'false');
		await expect(app.getByTestId('add-card-todo')).toHaveCount(0);
		expect(await titles(db.id)).toEqual(['Fixed']);

		await lock(db.id, false);
		await reload(app);
		await expect(app.getByTestId('db-readonly')).toHaveCount(0);
		await expect(app.getByTestId('db-new-row')).toBeVisible();
	});

	test('a database locked in another window turns read-only on the first refused save and says so', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'Row' });
		await go(app, `/p/${db.id}`);
		await lock(db.id); // "another window"
		const cell = cellOf(app.getByTestId('row').first());
		await cell.fill('Too late');
		await cell.blur();
		await expect(app.getByTestId('db-error')).toContainText(/locked/i);
		await expect(app.getByTestId('db-readonly')).toBeVisible();
		await expect(cell).toHaveValue('Row');
		await expect(app.getByTestId('db-new-row')).toHaveCount(0);
		await lock(db.id, false);
	});

	test('a trashed database says so instead of "No rows yet.", and its rows come back when it is restored', async ({ app }) => {
		const db = await newDb();
		await addRowApi(db.id, { title: 'Still here' });
		await ok(await me.delete(`/api/pages/${db.id}`), [204]);
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('trashed-banner')).toBeVisible();
		await expect(app.getByTestId('db-trashed')).toContainText('in the trash');
		await expect(app.getByText('No rows yet.')).toHaveCount(0);
		for (const id of ['db-toolbar', 'db-tabs', 'table-view', 'add-row']) await expect(app.getByTestId(id), id).toHaveCount(0);

		await app.getByTestId('trashed-banner').getByRole('button', { name: 'Restore' }).click();
		await expect(app.getByTestId('table-view')).toBeVisible();
		await expect(cellOf(app.getByTestId('row').first())).toHaveValue('Still here');
		await expect(app.getByTestId('db-trashed')).toHaveCount(0);
	});

	test('an empty database says "No rows yet."', async ({ app }) => {
		const db = await newDb();
		await go(app, `/p/${db.id}`);
		await expect(app.getByText('No rows yet.')).toBeVisible();
	});
});

// ===================================================================================================== phone width
test.describe('375 px wide', () => {
	test.use({ viewport: { width: 375, height: 812 } });

	test('the tabs scroll sideways, the toolbar wraps, nothing makes the page wider, and every control is big enough to touch', async ({ app }) => {
		const views = Array.from({ length: 9 }, (_, i) => ({ id: `v${i}`, type: i % 2 ? 'board' : 'table', name: `A fairly long view name ${i + 1}`, groupBy: 'status' }));
		const db = await newDb({ properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'status', name: 'Status', type: 'select', options: [{ id: 'a', name: 'A', color: 'gray' }] }], views });
		await addRowApi(db.id, { title: 'Row' });
		await go(app, `/p/${db.id}`);

		const tabs = app.getByTestId('db-tabs');
		const metrics = () => tabs.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, left: el.scrollLeft }));
		const m = await metrics();
		expect(m.scroll, 'the tab strip is wider than the screen and scrolls').toBeGreaterThan(m.client + 100);
		expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page itself does not scroll sideways').toBe(true);

		// the last tab, chosen with the keyboard, is scrolled into view
		await tab(app, 'A fairly long view name 1').focus();
		await app.keyboard.press('End');
		const last = tab(app, 'A fairly long view name 9');
		await expect(last).toBeFocused();
		const box = (await last.boundingBox())!;
		const strip = (await tabs.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(strip.x - 1);
		expect(box.x + box.width).toBeLessThanOrEqual(strip.x + strip.width + 1);
		expect((await metrics()).left).toBeGreaterThan(0);

		await tab(app, 'A fairly long view name 1').click();
		for (const id of ['db-tab-menu', 'db-add-view', 'db-undo', 'db-redo', 'db-new-row', 'db-filter', 'db-search']) {
			const b = (await app.getByTestId(id).boundingBox())!;
			expect(b.height, `${id} is tall enough`).toBeGreaterThanOrEqual(40);
			expect(b.x + b.width, `${id} is on screen`).toBeLessThanOrEqual(375);
		}
		const t = (await tabs.getByRole('tab').first().boundingBox())!;
		expect(t.height).toBeGreaterThanOrEqual(40);

		// the menus fit on the screen too
		await app.getByTestId('db-add-view').click();
		const menu = (await app.getByTestId('db-add-view-menu').boundingBox())!;
		expect(menu.x).toBeGreaterThanOrEqual(0);
		expect(menu.x + menu.width).toBeLessThanOrEqual(375);
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-shell')).toBeVisible();
	});
});

// ===================================================================================================== dark and light
for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('tabs, toolbar, view menus, rename field, notices and the confirm dialog are readable', async ({ app }) => {
			const db = await newDb();
			await addRowApi(db.id, { title: 'Readable', status: 'doing' });
			await go(app, `/p/${db.id}`);
			await expectReadable(app, scheme);
			await expectTextReadable(app, scheme, 'main', 6); // tabs, toolbar, headers, cells

			await openViewMenu(app);
			await expectTextReadable(app, scheme, '[data-testid=db-view-menu]', 4);
			await app.keyboard.press('Escape');
			await app.getByTestId('db-add-view').click();
			await expectTextReadable(app, scheme, '[data-testid=db-add-view-menu]', 3);
			await app.keyboard.press('Escape');

			await tab(app, 'Board').dblclick();
			await expect(app.getByTestId('db-view-name')).toBeVisible();
			await expectReadable(app, scheme);
			await app.keyboard.press('Escape');

			await tab(app, 'Table').click();
			await app.getByTestId('db-new-row').click();
			await app.getByTestId('db-undo').click();
			await expectTextReadable(app, scheme, 'main', 6);

			await openViewMenu(app);
			await app.getByTestId('db-view-delete').click();
			await expect(app.getByTestId('confirm-dialog')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid=confirm-dialog]', 2);
			await app.getByTestId('confirm-cancel').click();

			await app.route(`**/api/rows/*`, (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"Refused for the test"}' }) : route.continue()));
			await cellOf(app.getByTestId('row').first()).fill('x');
			await cellOf(app.getByTestId('row').first()).blur();
			await expect(app.getByTestId('db-error')).toBeVisible();
			await expectTextReadable(app, scheme, 'main', 6);
			await app.unroute('**/api/rows/*');

			await lock(db.id);
			await reload(app);
			await expect(app.getByTestId('db-readonly')).toBeVisible();
			await expectTextReadable(app, scheme, 'main', 4);
			await lock(db.id, false);

			// the stand-ins for the phase-2 layouts
			await reload(app);
			await app.getByTestId('db-add-view').click();
			await app.getByTestId('db-add-view-calendar').click();
			await expect(app.getByTestId('calendar-view')).toBeVisible();
			await expectTextReadable(app, scheme, 'main', 4);
		});
	});
}
