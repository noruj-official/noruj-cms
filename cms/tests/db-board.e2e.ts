import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect as baseExpect, go, reload, test } from './fixtures';
import { ME, signedIn, uniq } from './helpers';

// The board layout (src/lib/components/database/BoardView.svelte and board/): column menu (rename, colour, hide, delete, move),
// reordering columns by drag and by keyboard, the "Hidden columns" section, cards dragged inside and between columns (select,
// multi-select, checkbox and date grouping), keyboard control of cards, add at the top and bottom, card display (properties,
// cover, size), read-only, phone width, dark and light. Every test makes its own database through the API, acts in the
// browser, then checks the SERVER (API) and again after a reload.

// The dev database is large and shared with other test runs, so a save can take a few seconds: wait longer than the default.
const expect = baseExpect.configure({ timeout: 12_000 });
test.describe.configure({ timeout: 90_000 });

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

type RowJson = { id: string; props: Record<string, unknown>; position: number };
type ViewJson = { id: string; type: string; groupOrder?: string[]; groupHidden?: string[]; [k: string]: unknown };
type PropJson = { id: string; options?: { id: string; name: string; color: string }[] };
type SchemaJson = { properties: PropJson[]; views: ViewJson[] };

async function ok<T = any>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}
const rowsOf = async (id: string) => (await ok<RowJson[]>(await me.get(`/api/pages/${id}/rows`))).sort((a, b) => a.position - b.position);
const schemaOf = async (id: string) => (await ok<{ schema: SchemaJson }>(await me.get(`/api/pages/${id}`))).schema;
const viewOf = async (id: string, viewId = 'vs') => (await schemaOf(id)).views.find((v) => v.id === viewId)!;
const optionOf = async (id: string, prop: string, option: string) => (await schemaOf(id)).properties.find((p) => p.id === prop)?.options?.find((o) => o.id === option);
const lock = async (id: string, locked = true) => ok(await me.put(`/api/pages/${id}/settings`, { data: { locked } }));
/** Titles of the rows (in database order) that satisfy `pick`. */
const titlesWhere = async (id: string, pick: (r: RowJson) => boolean) => (await rowsOf(id)).filter(pick).map((r) => r.props.title ?? null);
const statusOf = async (id: string, title: string) => (await rowsOf(id)).find((r) => r.props.title === title)?.props.status;

const SCHEMA = {
	properties: [
		{ id: 'title', name: 'Name', type: 'title' },
		{
			id: 'status',
			name: 'Status',
			type: 'select',
			options: [
				{ id: 's1', name: 'Todo', color: 'blue' },
				{ id: 's2', name: 'Doing', color: 'orange' },
				{ id: 's3', name: 'Done', color: 'green' }
			]
		},
		{
			id: 'tags',
			name: 'Tags',
			type: 'multi_select',
			options: [
				{ id: 't1', name: 'Alpha', color: 'blue' },
				{ id: 't2', name: 'Beta', color: 'green' },
				{ id: 't3', name: 'Gamma', color: 'purple' }
			]
		},
		{ id: 'done', name: 'Finished', type: 'checkbox' },
		{ id: 'due', name: 'Due', type: 'date' },
		{ id: 'note', name: 'Note', type: 'text' },
		{ id: 'num', name: 'Points', type: 'number' },
		{ id: 'link', name: 'Link', type: 'url' }
	],
	views: [
		{ id: 'vs', type: 'board', name: 'By status', groupBy: 'status' },
		{ id: 'vm', type: 'board', name: 'By tag', groupBy: 'tags' },
		{ id: 'vc', type: 'board', name: 'By finished', groupBy: 'done' },
		{ id: 'vd', type: 'board', name: 'By month', groupBy: 'due', dateGroup: 'month' }
	]
};

/** A database with a board per grouping type and rows A..E (A, B, C in Todo; D in Doing; E without a status). */
async function createBoardDb(patchViews: Record<string, Record<string, unknown>> = {}, extraRows = true) {
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title: uniq('Board') } }));
	made.push(db.id);
	const views = SCHEMA.views.map((v) => ({ ...v, ...(patchViews[v.id] ?? {}) }));
	await ok(await me.patch(`/api/pages/${db.id}`, { data: { schema: { ...SCHEMA, views } } }));
	const add = async (props: Record<string, unknown>, extra: object = {}) => ok(await me.post(`/api/pages/${db.id}/rows`, { data: { props, ...extra } }));
	await add({ title: 'Task A', status: 's1', tags: ['t1', 't3'], done: true, due: '2026-01-15', note: 'Hello note', num: 1234.5, link: 'https://example.test/a' }, { cover: 'sunset' });
	await add({ title: 'Task B', status: 's1', tags: ['t1'], due: '2026-01-20' });
	await add({ title: 'Task C', status: 's1', tags: ['t2'], due: '2026-03-05' });
	if (extraRows) {
		await add({ title: 'Task D', status: 's2' });
		await add({ title: 'Task E' });
	}
	return { id: db.id };
}

// ---------------------------------------------------------------------------------------------------- page helpers
const col = (app: Page, key: string) => app.getByTestId(`column-${key}`);
const cardTitles = (app: Page, key: string) => col(app, key).getByLabel('Card title').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
const columnOrder = (app: Page) => app.getByTestId('board-view').locator('[data-col-key]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.colKey));
const cardByTitle = (app: Page, key: string, title: string) => app.locator(`[data-col-key="${key}"] [data-testid="card"][aria-label="${title}"]`);
const openColumnMenu = async (app: Page, key: string) => {
	await col(app, key).getByTestId('column-menu-btn').click();
	await expect(app.getByTestId('column-menu')).toBeVisible();
};
const openCardMenu = async (card: Locator, app: Page) => {
	await card.getByTestId('card-menu-btn').click();
	await expect(app.getByTestId('card-menu')).toBeVisible();
};
/** Opens the database; the window is wide enough for four columns next to the sidebar unless `width` says otherwise. */
const fullyLoaded = async (app: Page, id: string, tab?: string, width = 1700) => {
	if (width) await app.setViewportSize({ width, height: 900 });
	await go(app, `/p/${id}`);
	if (tab) await app.getByTestId(`db-tab-${tab}`).click();
	await expect(app.getByTestId('board-view')).toBeVisible();
};

/** Real mouse drag: press at `from`, move in steps, optionally look at the screen before releasing. */
async function dragBetween(app: Page, from: { x: number; y: number }, to: { x: number; y: number }, midway?: () => Promise<void>, release = true) {
	await app.mouse.move(from.x, from.y);
	await app.mouse.down();
	await app.mouse.move(from.x + 8, from.y + 8, { steps: 3 });
	await app.mouse.move(to.x, to.y, { steps: 10 });
	await app.waitForTimeout(80); // one animation frame for the hit test
	if (midway) await midway();
	if (release) await app.mouse.up();
}
/**
 * Drag a card to a column that is scrolled out of sight: hold it at the right edge of the board (it scrolls by itself), then drop
 * it on that column. The board is only as wide as the page, so the fourth column starts outside.
 */
async function dragToHiddenColumn(app: Page, card: Locator, key: string) {
	const board = app.getByTestId('board-view');
	const from = await grab(card);
	const box = (await board.boundingBox())!;
	await app.mouse.move(from.x, from.y);
	await app.mouse.down();
	await app.mouse.move(from.x + 8, from.y + 8, { steps: 3 });
	await app.mouse.move(box.x + box.width - 16, from.y + 8, { steps: 8 });
	await expect.poll(() => board.evaluate((el) => el.scrollLeft), { message: 'the board scrolls while a card is held at its edge' }).toBeGreaterThan(40);
	await expect(col(app, key)).toBeInViewport({ ratio: 0.9 });
	const target = await centerOf(col(app, key).getByTestId('column-cards-' + key));
	await app.mouse.move(target.x, target.y, { steps: 8 });
	await app.waitForTimeout(80);
	await app.mouse.up();
}
const grab = async (loc: Locator, dx = 4, dy = 4) => {
	const b = (await loc.boundingBox())!;
	return { x: b.x + dx, y: b.y + dy };
};
/** A point in the top quarter (`before`) or the bottom quarter (`after`) of a card. */
const edgeOf = async (loc: Locator, where: 'before' | 'after') => {
	const b = (await loc.boundingBox())!;
	return { x: b.x + b.width / 2, y: where === 'before' ? b.y + 4 : b.y + b.height - 4 };
};
const centerOf = async (loc: Locator) => {
	const b = (await loc.boundingBox())!;
	return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

// ===================================================================================================== column menu
test.describe('column menu', () => {
	test('rename renames the select option; Escape and an empty name change nothing; "No value" has no rename / colour / delete', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);

		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-rename').click();
		const input = app.getByTestId('column-rename-input');
		await expect(input).toBeFocused();
		await input.fill('In progress');
		await input.press('Enter');
		await expect(col(app, 's2').getByTestId('column-title')).toHaveText('In progress');
		await expect(app.getByRole('region', { name: 'In progress', exact: true })).toBeVisible();
		await expect.poll(async () => (await optionOf(db.id, 'status', 's2'))?.name).toBe('In progress');
		await expect(col(app, 's2').getByTestId('column-menu-btn')).toBeFocused();
		expect(await titlesWhere(db.id, (r) => r.props.status === 's2')).toEqual(['Task D']); // the card kept its option

		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-rename').click();
		await app.getByTestId('column-rename-input').fill('Nope');
		await app.getByTestId('column-rename-input').press('Escape');
		await expect(col(app, 's2').getByTestId('column-title')).toHaveText('In progress');
		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-rename').click();
		await app.getByTestId('column-rename-input').fill('   ');
		await app.getByTestId('column-rename-input').press('Enter');
		await expect(col(app, 's2').getByTestId('column-title')).toHaveText('In progress');

		await reload(app);
		await expect(col(app, 's2').getByTestId('column-title')).toHaveText('In progress');
		expect((await optionOf(db.id, 'status', 's2'))?.name).toBe('In progress');

		await openColumnMenu(app, 'none');
		await expect(app.getByTestId('col-menu-hide')).toBeVisible();
		for (const id of ['col-menu-rename', 'col-menu-color', 'col-menu-delete']) await expect(app.getByTestId(id), id).toHaveCount(0);
		await app.keyboard.press('Escape');
	});

	test('rename to a name another column already has is refused with a message and nothing changes', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-rename').click();
		await app.getByTestId('column-rename-input').fill('todo');
		await app.getByTestId('column-rename-input').press('Enter');
		await expect(app.getByTestId('db-error')).toBeVisible();
		await expect(col(app, 's2').getByTestId('column-title')).toHaveText('Doing');
		expect((await optionOf(db.id, 'status', 's2'))?.name).toBe('Doing');
	});

	test('change colour is saved and shows on the column', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-color').click();
		await expect(app.getByTestId('column-color-menu')).toBeVisible();
		await app.getByTestId('col-color-red').click();
		await expect(col(app, 's2').getByTestId('column-title')).toHaveClass(/bg-red-100/);
		await expect.poll(async () => (await optionOf(db.id, 'status', 's2'))?.color).toBe('red');
		await reload(app);
		await expect(col(app, 's2').getByTestId('column-title')).toHaveClass(/bg-red-100/);

		// by keyboard: ArrowRight opens the colour list, the current colour is the checked one
		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-color').focus();
		await app.keyboard.press('ArrowRight');
		await expect(app.getByTestId('col-color-red')).toHaveAttribute('aria-checked', 'true');
		await app.getByTestId('col-color-pink').click();
		await expect.poll(async () => (await optionOf(db.id, 'status', 's2'))?.color).toBe('pink');
	});

	test('hide and show columns (also "No value"): saved in the view, listed with counts, Show brings them back', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		await expect(app.getByTestId('hidden-columns')).toHaveCount(0);

		await openColumnMenu(app, 's1');
		await app.getByTestId('col-menu-hide').click();
		await expect(col(app, 's1')).toHaveCount(0);
		const hidden = app.getByTestId('hidden-columns');
		await expect(hidden).toBeVisible();
		await expect(hidden.getByTestId('hidden-column-s1')).toContainText('Todo');
		await expect(hidden.getByTestId('hidden-column-s1').getByTestId('hidden-column-count')).toHaveText('3');
		await expect.poll(async () => (await viewOf(db.id)).groupHidden).toEqual(['s1']);

		await openColumnMenu(app, 'none');
		await app.getByTestId('col-menu-hide').click();
		await expect(col(app, 'none')).toHaveCount(0);
		await expect.poll(async () => (await viewOf(db.id)).groupHidden).toEqual(['s1', 'none']);
		await expect(hidden.getByTestId('hidden-column-none')).toContainText('No value');

		await reload(app);
		await expect(col(app, 's1')).toHaveCount(0);
		await expect(col(app, 'none')).toHaveCount(0);
		await expect(app.getByTestId('hidden-columns').getByTestId('hidden-column-none')).toBeVisible();
		expect(await columnOrder(app)).toEqual(['s2', 's3']);

		await app.getByTestId('show-column-s1').click();
		await expect(col(app, 's1').getByTestId('card')).toHaveCount(3);
		await expect.poll(async () => (await viewOf(db.id)).groupHidden).toEqual(['none']);
		await app.getByTestId('show-column-none').click();
		await expect(col(app, 'none').getByTestId('card')).toHaveCount(1);
		await expect(app.getByTestId('hidden-columns')).toHaveCount(0);
		await expect.poll(async () => (await viewOf(db.id)).groupHidden ?? []).toEqual([]);
		await reload(app);
		expect(await columnOrder(app)).toEqual(['s1', 's2', 's3', 'none']);
	});

	test('"Hide empty groups" hides empty columns; they are not listed as hidden, and a hidden column that is empty explains why Show is off', async ({ app }) => {
		const db = await createBoardDb({ vs: { hideEmptyGroups: true } });
		await fullyLoaded(app, db.id);
		expect(await columnOrder(app)).toEqual(['s1', 's2', 'none']); // "Done" has no cards
		await expect(app.getByTestId('hidden-columns')).toHaveCount(0);

		await openColumnMenu(app, 's2');
		await app.getByTestId('col-menu-hide').click();
		await expect(app.getByTestId('hidden-column-s2')).toBeVisible();
		await expect(app.getByTestId('show-column-s2')).not.toHaveAttribute('aria-disabled', 'true'); // it has a card

		await ok(await me.patch(`/api/rows/${(await rowsOf(db.id)).find((r) => r.props.title === 'Task D')!.id}`, { data: { props: { status: null } } }));
		await reload(app);
		await expect(app.getByTestId('show-column-s2')).toHaveAttribute('aria-disabled', 'true');
		await expect(app.getByTestId('show-column-s2')).toHaveAttribute('title', /Hide empty groups/);
		expect(await columnOrder(app)).toEqual(['s1', 'none']);
	});

	test('delete column (confirm dialog): its cards go to "No value", the option is gone, Cancel changes nothing; multi-select keeps the other options', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);

		await openColumnMenu(app, 's1');
		await app.getByTestId('col-menu-delete').click();
		const dialog = app.getByTestId('confirm-dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('Todo');
		await expect(dialog).toContainText('3 cards');
		await app.getByTestId('confirm-cancel').click();
		await expect(dialog).toHaveCount(0);
		expect(await optionOf(db.id, 'status', 's1')).toBeTruthy();

		await openColumnMenu(app, 's1');
		await app.getByTestId('col-menu-delete').click();
		await app.getByTestId('confirm-ok').click();
		await expect(col(app, 's1')).toHaveCount(0);
		await expect(col(app, 'none').getByTestId('card')).toHaveCount(4);
		await expect.poll(async () => await optionOf(db.id, 'status', 's1')).toBeUndefined();
		await expect.poll(async () => (await rowsOf(db.id)).filter((r) => r.props.status === 's1').length).toBe(0);
		expect(await titlesWhere(db.id, (r) => r.props.status === undefined || r.props.status === null)).toEqual(expect.arrayContaining(['Task A', 'Task B', 'Task C', 'Task E']));
		await reload(app);
		await expect(col(app, 'none').getByTestId('card')).toHaveCount(4);

		// multi-select: Gamma is only removed from the cards that had it
		await app.getByTestId('db-tab-vm').click();
		await openColumnMenu(app, 't3');
		await app.getByTestId('col-menu-delete').click();
		await app.getByTestId('confirm-ok').click();
		await expect(col(app, 't3')).toHaveCount(0);
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task A')?.props.tags).toEqual(['t1']);
		await expect(col(app, 't1').getByTestId('card')).toHaveCount(2);
	});

	test('checkbox and date columns can be hidden and moved but not renamed, recoloured or deleted', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id, 'vc');
		await openColumnMenu(app, 'true');
		for (const id of ['col-menu-rename', 'col-menu-color', 'col-menu-delete']) await expect(app.getByTestId(id), id).toHaveCount(0);
		await expect(app.getByTestId('col-menu-left')).toBeVisible();
		await app.getByTestId('col-menu-left').click();
		await expect.poll(async () => (await viewOf(db.id, 'vc')).groupOrder).toEqual(['true', 'false']);
		await reload(app);
		expect(await columnOrder(app)).toEqual(['true', 'false']);

		await app.getByTestId('db-tab-vd').click();
		expect(await columnOrder(app)).toEqual(['2026-01', '2026-03', 'none']);
		await openColumnMenu(app, '2026-03');
		await app.getByTestId('col-menu-hide').click();
		await expect.poll(async () => (await viewOf(db.id, 'vd')).groupHidden).toEqual(['2026-03']);
	});
});

// ===================================================================================================== column order
test.describe('column order', () => {
	test('Move left / right in the column menu reorders, ends are disabled, order survives a reload', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		await openColumnMenu(app, 's1');
		await expect(app.getByTestId('col-menu-left')).toHaveAttribute('aria-disabled', 'true');
		await app.getByTestId('col-menu-right').click();
		await expect.poll(() => columnOrder(app)).toEqual(['s2', 's1', 's3', 'none']);
		await expect.poll(async () => (await viewOf(db.id)).groupOrder).toEqual(['s2', 's1', 's3']);
		await expect(col(app, 's1').getByTestId('column-menu-btn')).toBeFocused();

		// all by keyboard: Enter on the focused button opens the menu, arrows pick, Enter chooses
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('column-menu')).toBeVisible();
		await app.getByTestId('col-menu-right').focus();
		await app.keyboard.press('Enter');
		await expect.poll(() => columnOrder(app)).toEqual(['s2', 's3', 's1', 'none']);

		await openColumnMenu(app, 'none');
		await expect(app.getByTestId('col-menu-right')).toHaveAttribute('aria-disabled', 'true');
		await app.getByTestId('col-menu-left').click();
		await expect.poll(async () => (await viewOf(db.id)).groupOrder).toEqual(['s2', 's3', 'none', 's1']); // "none" now has a place of its own

		await reload(app);
		expect(await columnOrder(app)).toEqual(['s2', 's3', 'none', 's1']);
		expect(await titlesWhere(db.id, () => true)).toHaveLength(5); // no card was touched
	});

	test('dragging a column header reorders (clear drop indicator, Escape cancels) and the order is saved', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		const header = (key: string) => col(app, key).getByTestId('column-title');

		// the indicator shows where it will land
		const s1 = (await col(app, 's1').boundingBox())!;
		await dragBetween(app, await centerOf(header('s3')), { x: s1.x + 20, y: s1.y + 20 }, async () => {
			await expect(app.getByTestId('column-drop-indicator')).toHaveCount(1);
			await expect(app.getByTestId('drag-ghost')).toContainText('Done');
		});
		await expect.poll(() => columnOrder(app)).toEqual(['s3', 's1', 's2', 'none']);
		await expect.poll(async () => (await viewOf(db.id)).groupOrder).toEqual(['s3', 's1', 's2']);
		await expect(app.getByTestId('column-drop-indicator')).toHaveCount(0);
		await expect(app.getByTestId('drag-ghost')).toHaveCount(0);

		// Escape cancels
		const s2 = (await col(app, 's2').boundingBox())!;
		await dragBetween(app, await centerOf(header('s3')), { x: s2.x + s2.width - 10, y: s2.y + 20 }, async () => {
			await expect(app.getByTestId('column-drop-indicator')).toHaveCount(1);
			await app.keyboard.press('Escape');
		});
		await expect(app.getByTestId('drag-ghost')).toHaveCount(0);
		expect(await columnOrder(app)).toEqual(['s3', 's1', 's2', 'none']);

		// dropping on the right half of the last column puts it last, even behind "No value"
		const none = (await col(app, 'none').boundingBox())!;
		await dragBetween(app, await centerOf(header('s3')), { x: none.x + none.width - 10, y: none.y + 20 });
		await expect.poll(() => columnOrder(app)).toEqual(['s1', 's2', 'none', 's3']);
		await expect.poll(async () => (await viewOf(db.id)).groupOrder).toEqual(['s1', 's2', 'none', 's3']);
		await reload(app);
		expect(await columnOrder(app)).toEqual(['s1', 's2', 'none', 's3']);
	});
});

// ===================================================================================================== cards: drag
test.describe('cards: drag', () => {
	test('reorder inside a column by dragging (indicator shown), saved as the row order, survives a reload and Ctrl+Z', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		const todo = () => titlesWhere(db.id, (r) => r.props.status === 's1');
		expect(await todo()).toEqual(['Task A', 'Task B', 'Task C']);

		const a = col(app, 's1').getByTestId('card').nth(0);
		const c = col(app, 's1').getByTestId('card').nth(2);
		await dragBetween(app, await grab(c), await edgeOf(a, 'before'), async () => {
			await expect(app.getByTestId('card-drop-indicator')).toHaveCount(1);
			await expect(col(app, 's1')).toHaveClass(/ring-2/);
		});
		await expect.poll(() => cardTitles(app, 's1')).toEqual(['Task C', 'Task A', 'Task B']);
		await expect.poll(todo).toEqual(['Task C', 'Task A', 'Task B']);
		await expect(app.getByTestId('card-drop-indicator')).toHaveCount(0);

		// to the end
		await dragBetween(app, await grab(col(app, 's1').getByTestId('card').nth(0)), await edgeOf(col(app, 's1').getByTestId('card').nth(2), 'after'));
		await expect.poll(todo).toEqual(['Task A', 'Task B', 'Task C']);

		// dropping a card where it already is does nothing (no indicator, no change)
		const b = col(app, 's1').getByTestId('card').nth(1);
		await dragBetween(app, await grab(b), await edgeOf(b, 'after'), async () => {
			await expect(app.getByTestId('card-drop-indicator')).toHaveCount(0);
		});
		expect(await todo()).toEqual(['Task A', 'Task B', 'Task C']);

		await reload(app);
		expect(await cardTitles(app, 's1')).toEqual(['Task A', 'Task B', 'Task C']);
		// one undo step
		await dragBetween(app, await grab(col(app, 's1').getByTestId('card').nth(2)), await edgeOf(col(app, 's1').getByTestId('card').nth(0), 'before'));
		await expect.poll(todo).toEqual(['Task C', 'Task A', 'Task B']);
		await app.keyboard.press('Control+z');
		await expect.poll(todo).toEqual(['Task A', 'Task B', 'Task C']);
	});

	test('select grouping: drop on a card or an empty column moves the card (one undo step), "No value" clears it', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);

		// onto the lower half of Task D: it goes to Doing, after D
		await dragBetween(app, await grab(cardByTitle(app, 's1', 'Task A')), await edgeOf(col(app, 's2').getByTestId('card').first(), 'after'));
		await expect.poll(() => statusOf(db.id, 'Task A')).toBe('s2');
		await expect.poll(() => cardTitles(app, 's2')).toEqual(['Task D', 'Task A']);
		await expect.poll(async () => titlesWhere(db.id, (r) => r.props.status === 's2')).toEqual(['Task D', 'Task A']);
		await expect(app.getByTestId('column-count').nth(1)).toHaveText('2');

		await app.keyboard.press('Control+z'); // the value and the place go back together
		await expect.poll(() => statusOf(db.id, 'Task A')).toBe('s1');
		await expect.poll(async () => titlesWhere(db.id, (r) => r.props.status === 's1')).toEqual(['Task A', 'Task B', 'Task C']);

		// onto an empty column (the body of "Done")
		await dragBetween(app, await grab(cardByTitle(app, 's1', 'Task B')), await centerOf(col(app, 's3').getByTestId('column-cards-s3')), async () => {
			await expect(app.getByTestId('card-drop-indicator')).toHaveCount(1);
		});
		await expect.poll(() => statusOf(db.id, 'Task B')).toBe('s3');

		// "No value": the cell is cleared
		await dragToHiddenColumn(app, cardByTitle(app, 's1', 'Task C'), 'none');
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task C')?.props.status ?? null).toBeNull();
		await reload(app);
		await expect(col(app, 'none').getByTestId('card')).toHaveCount(2);
		await expect(col(app, 's3').getByTestId('card')).toHaveCount(1);
	});

	test('multi-select grouping replaces only the source option', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id, 'vm');
		await expect(col(app, 't1').getByTestId('card')).toHaveCount(2);
		await expect(col(app, 't3').getByTestId('card')).toHaveCount(1);
		// Task A has Alpha and Gamma. Drag it from Alpha to Beta: Gamma stays.
		await dragBetween(app, await grab(cardByTitle(app, 't1', 'Task A')), await centerOf(col(app, 't2').getByTestId('card').first()));
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task A')?.props.tags).toEqual(['t3', 't2']);
		await expect(col(app, 't1').getByTestId('card')).toHaveCount(1);
		await expect(col(app, 't3').getByTestId('card')).toHaveCount(1);
		await expect(col(app, 't2').getByTestId('card')).toHaveCount(2);
		// from Gamma to "No value": the other options go with it only when it was the last one; here Beta stays
		await dragToHiddenColumn(app, cardByTitle(app, 't3', 'Task A'), 'none');
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task A')?.props.tags).toEqual(['t2']);
		await reload(app);
		await expect(col(app, 't2').getByTestId('card')).toHaveCount(2);
	});

	test('checkbox grouping: Unchecked / Checked', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id, 'vc');
		expect(await columnOrder(app)).toEqual(['false', 'true']);
		await expect(col(app, 'true').getByTestId('card')).toHaveCount(1);
		await dragBetween(app, await grab(cardByTitle(app, 'false', 'Task B')), await centerOf(col(app, 'true').getByTestId('card').first()));
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task B')?.props.done).toBe(true);
		await dragBetween(app, await grab(cardByTitle(app, 'true', 'Task A')), await centerOf(col(app, 'false').getByTestId('card').first()));
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task A')?.props.done ?? null).toBeNull();
		await reload(app);
		await expect(col(app, 'true').getByTestId('card')).toHaveCount(1);
		await expect(col(app, 'false').getByTestId('card')).toHaveCount(4);
	});

	test('date grouping (by month): a card dropped in another month gets a date in it', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id, 'vd');
		expect(await columnOrder(app)).toEqual(['2026-01', '2026-03', 'none']);
		await dragBetween(app, await grab(cardByTitle(app, '2026-03', 'Task C')), await centerOf(col(app, '2026-01').getByTestId('card').first()));
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task C')?.props.due).toBe('2026-01-01');
		await expect(col(app, '2026-03')).toHaveCount(0); // the March bucket no longer exists
		await expect(col(app, '2026-01').getByTestId('card')).toHaveCount(3);
		await dragBetween(app, await grab(cardByTitle(app, '2026-01', 'Task B')), await centerOf(col(app, 'none').getByTestId('column-cards-none')));
		await expect.poll(async () => (await rowsOf(db.id)).find((r) => r.props.title === 'Task B')?.props.due ?? null).toBeNull();
		await reload(app);
		await expect(col(app, 'none').getByTestId('card')).toHaveCount(3);
	});

	test('a touch drag starts from the grip only (the rest of the card still scrolls); a mouse drag from any quiet spot', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id, undefined, 375);
		const touch = (target: Locator, to: { x: number; y: number }, type: 'grip' | 'body') =>
			target.evaluate(
				async (el, args) => {
					const r = el.getBoundingClientRect();
					const from = { x: r.left + (args.type === 'grip' ? r.width / 2 : 40), y: r.top + (args.type === 'grip' ? r.height / 2 : 4) };
					const fire = (t: EventTarget, name: string, x: number, y: number) =>
						t.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y }));
					fire(el, 'pointerdown', from.x, from.y);
					fire(window, 'pointermove', from.x + 10, from.y + 10);
					fire(window, 'pointermove', args.to.x, args.to.y);
					await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
					fire(window, 'pointerup', args.to.x, args.to.y);
				},
				{ to, type }
			);
		const todoCard = col(app, 's1').getByTestId('card').first(); // Task A
		await col(app, 's2').scrollIntoViewIfNeeded();
		const target = await centerOf(col(app, 's2').getByTestId('card').first());
		await touch(todoCard, target, 'body'); // a finger on the body of the card does not drag
		expect(await statusOf(db.id, 'Task A')).toBe('s1');
		await expect(todoCard).toBeVisible();
		await touch(todoCard.getByTestId('card-grip'), target, 'grip'); // on the grip it does
		await expect.poll(() => statusOf(db.id, 'Task A')).toBe('s2');
	});
});

// ===================================================================================================== cards: keyboard and menus
test.describe('cards: keyboard and card menu', () => {
	test('arrows move focus between cards and columns, "," and "." send the card to the previous / next column, Enter opens it', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		const focusedTitle = () => app.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('aria-label') ?? (document.activeElement as HTMLElement | null)?.dataset.colKey ?? null);

		await cardByTitle(app, 's1', 'Task A').focus();
		await app.keyboard.press('ArrowDown');
		expect(await focusedTitle()).toBe('Task B');
		await app.keyboard.press('ArrowUp');
		await app.keyboard.press('ArrowUp'); // above the first card: the column itself
		await expect(col(app, 's1')).toBeFocused();
		await app.keyboard.press('ArrowDown');
		expect(await focusedTitle()).toBe('Task A');
		await app.keyboard.press('ArrowRight');
		expect(await focusedTitle()).toBe('Task D'); // same height in the next column
		await app.keyboard.press('ArrowRight'); // "Done" is empty: the column itself
		await expect(col(app, 's3')).toBeFocused();
		await app.keyboard.press('ArrowLeft'); // from a column, left / right stay on the columns
		await app.keyboard.press('ArrowLeft');
		await expect(col(app, 's1')).toBeFocused();
		await app.keyboard.press('ArrowDown');
		expect(await focusedTitle()).toBe('Task A');

		await app.keyboard.press('.');
		await expect.poll(() => statusOf(db.id, 'Task A')).toBe('s2');
		await expect(cardByTitle(app, 's2', 'Task A')).toBeFocused();
		await app.keyboard.press('.');
		await expect.poll(() => statusOf(db.id, 'Task A')).toBe('s3');
		await app.keyboard.press('.'); // already in the last visible column ("No value" follows)
		await expect.poll(() => statusOf(db.id, 'Task A')).toBeUndefined();
		await app.keyboard.press(',');
		await app.keyboard.press(',');
		await app.keyboard.press(',');
		await expect.poll(() => statusOf(db.id, 'Task A')).toBe('s1');
		await expect(cardByTitle(app, 's1', 'Task A')).toBeFocused();
		await app.keyboard.press(','); // first column: nothing happens
		expect(await statusOf(db.id, 'Task A')).toBe('s1');

		await app.keyboard.press('Enter');
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await expect(app).toHaveURL(/\?row=/);
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-row-peek')).toHaveCount(0);
	});

	test('"n" adds a card in the focused column; Delete removes the card and Ctrl+Z brings it back', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		await cardByTitle(app, 's2', 'Task D').focus();
		await app.keyboard.press('n');
		await expect(col(app, 's2').getByTestId('card')).toHaveCount(2);
		const fresh = col(app, 's2').getByLabel('Card title').nth(1);
		await expect(fresh).toBeFocused(); // ready to type
		await fresh.fill('From keyboard');
		await fresh.press('Tab');
		await expect.poll(async () => titlesWhere(db.id, (r) => r.props.status === 's2')).toEqual(['Task D', 'From keyboard']);

		// "n" typed inside a title field is just a letter
		await col(app, 's2').getByLabel('Card title').first().click();
		await app.keyboard.type('nn');
		await expect(col(app, 's2').getByTestId('card')).toHaveCount(2);
		await col(app, 's2').getByLabel('Card title').first().press('Escape');
		await col(app, 's2').getByLabel('Card title').first().fill('Task D');
		await col(app, 's2').getByLabel('Card title').first().blur();

		// Delete: focus moves to the next card; undo restores it with its place
		await cardByTitle(app, 's1', 'Task B').focus();
		await app.keyboard.press('Delete');
		await expect.poll(async () => (await rowsOf(db.id)).length).toBe(6 - 1);
		await expect(col(app, 's1').getByTestId('card')).toHaveCount(2);
		await expect(cardByTitle(app, 's1', 'Task C')).toBeFocused();
		await app.keyboard.press('Control+z');
		await expect.poll(async () => titlesWhere(db.id, (r) => r.props.status === 's1')).toEqual(['Task A', 'Task B', 'Task C']);
		await expect(col(app, 's1').getByTestId('card')).toHaveCount(3);
		await reload(app);
		await expect(col(app, 's1').getByTestId('card')).toHaveCount(3);
	});

	test('card menu (visible "..."): open, duplicate, delete', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		const card = cardByTitle(app, 's1', 'Task B');
		await expect(card.getByTestId('card-menu-btn')).toBeVisible(); // not hover-only
		await expect(card.getByTestId('card-menu-btn')).toHaveAttribute('aria-label', 'Card actions');

		await openCardMenu(card, app);
		await app.getByTestId('card-menu-open').click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await app.keyboard.press('Escape');

		await openCardMenu(card, app);
		await app.getByTestId('card-menu-duplicate').click();
		await expect(col(app, 's1').getByTestId('card')).toHaveCount(4);
		await expect.poll(async () => (await rowsOf(db.id)).filter((r) => r.props.title === 'Task B').length).toBe(2);

		await openCardMenu(cardByTitle(app, 's1', 'Task C'), app);
		await app.getByTestId('card-menu-delete').click();
		await expect(col(app, 's1').getByTestId('card')).toHaveCount(3);
		await expect.poll(async () => (await rowsOf(db.id)).some((r) => r.props.title === 'Task C')).toBe(false);
	});

	test('add a card at the top or the bottom of a column (the column\'s value is pre-filled)', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id);
		await col(app, 's1').getByTestId('add-card-top-s1').click();
		const top = col(app, 's1').getByLabel('Card title').first();
		await expect(top).toBeFocused();
		await top.fill('Top card');
		await top.press('Tab');
		await col(app, 's1').getByTestId('add-card-s1').click();
		const bottom = col(app, 's1').getByLabel('Card title').last();
		await expect(bottom).toBeFocused();
		await bottom.fill('Bottom card');
		await bottom.press('Tab');
		await expect.poll(() => cardTitles(app, 's1')).toEqual(['Top card', 'Task A', 'Task B', 'Task C', 'Bottom card']);
		await expect.poll(async () => titlesWhere(db.id, (r) => r.props.status === 's1')).toEqual(['Top card', 'Task A', 'Task B', 'Task C', 'Bottom card']);
		await reload(app);
		expect(await cardTitles(app, 's1')).toEqual(['Top card', 'Task A', 'Task B', 'Task C', 'Bottom card']);

		// empty column; multi-select and checkbox columns pre-fill their own value
		await col(app, 's3').getByTestId('add-card-top-s3').click();
		await expect(col(app, 's3').getByTestId('card')).toHaveCount(1);
		await app.getByTestId('db-tab-vm').click();
		await col(app, 't2').getByTestId('add-card-t2').click();
		await expect.poll(async () => (await rowsOf(db.id)).some((r) => JSON.stringify(r.props.tags) === '["t2"]' && r.props.title === undefined)).toBe(true);
		await app.getByTestId('db-tab-vc').click();
		await col(app, 'true').getByTestId('add-card-top-true').click();
		await expect.poll(async () => (await rowsOf(db.id)).some((r) => r.props.done === true && r.props.title === undefined)).toBe(true);
	});
});

// ===================================================================================================== card display
test.describe('card display', () => {
	test('cardProps in the view order, read-only per type, cover, and card size', async ({ app }) => {
		const db = await createBoardDb({ vs: { cardProps: ['num', 'tags', 'due', 'done', 'link', 'note'], cardSize: 'lg' } });
		await fullyLoaded(app, db.id);
		const a = cardByTitle(app, 's1', 'Task A');
		await expect(a.getByTestId('card-prop-num')).toContainText('1,234.5');
		await expect(a.getByTestId('card-prop-tags')).toContainText('Alpha');
		await expect(a.getByTestId('card-prop-tags')).toContainText('Gamma');
		await expect(a.getByTestId('card-prop-due')).toContainText('Jan 15, 2026');
		await expect(a.getByTestId('card-prop-done')).toContainText('Finished');
		await expect(a.getByTestId('card-prop-link').getByRole('link')).toHaveAttribute('href', 'https://example.test/a');
		await expect(a.getByTestId('card-prop-note')).toHaveText(/Hello note/);
		// the order of the view
		const order = await a.locator('[data-testid^="card-prop-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
		expect(order).toEqual(['card-prop-num', 'card-prop-tags', 'card-prop-due', 'card-prop-done', 'card-prop-link', 'card-prop-note']);
		// read-only: the title is the only field
		await expect(a.locator('input')).toHaveCount(1);
		// empty values show nothing
		await expect(cardByTitle(app, 's2', 'Task D').locator('[data-testid^="card-prop-"]')).toHaveCount(1); // only the unchecked checkbox
		// the row cover, and the size (large = 320 px)
		await expect(a.getByTestId('card-cover')).toHaveClass(/from-orange-400/);
		await expect(cardByTitle(app, 's1', 'Task B').getByTestId('card-cover')).toHaveCount(0);
		expect((await col(app, 's1').boundingBox())!.width).toBe(320);

		await me.patch(`/api/pages/${db.id}`, {
			data: { schema: { ...SCHEMA, views: SCHEMA.views.map((v) => (v.id === 'vs' ? { ...v, cardSize: 'sm', cardProps: [] } : v)) } }
		});
		await reload(app);
		expect((await col(app, 's1').boundingBox())!.width).toBe(224);
		await expect(cardByTitle(app, 's1', 'Task A').locator('[data-testid^="card-prop-"]')).toHaveCount(0);
		await me.patch(`/api/pages/${db.id}`, { data: { schema: { ...SCHEMA, views: SCHEMA.views.map((v) => (v.id === 'vs' ? { ...v } : v)) } } });
		await reload(app);
		expect((await col(app, 's1').boundingBox())!.width).toBe(256); // medium by default
	});
});

// ===================================================================================================== read-only
test.describe('read-only (locked database)', () => {
	test('no drag, no menus that write, no add buttons, no keyboard changes; looking and opening still work', async ({ app }) => {
		const db = await createBoardDb({ vs: { groupHidden: ['s3'] } });
		await lock(db.id);
		try {
			await fullyLoaded(app, db.id);
			await expect(app.getByTestId('db-readonly')).toBeVisible();
			for (const id of ['column-menu-btn', 'card-menu-btn', 'card-grip', 'column-grip', 'add-card-s1', 'add-card-top-s1', 'show-column-s3']) await expect(app.getByTestId(id), id).toHaveCount(0);
			await expect(app.getByTestId('hidden-columns')).toBeVisible();
			await expect(app.getByTestId('hidden-column-s3')).toContainText('Done');
			await expect(col(app, 's1').getByTestId('card').first()).toHaveAttribute('draggable', 'false');
			await expect(col(app, 's1').getByLabel('Card title').first()).toHaveJSProperty('readOnly', true);
			await expect(app.getByLabel('Move card')).toHaveCount(0);

			const before = JSON.stringify(await rowsOf(db.id));
			const viewBefore = JSON.stringify(await viewOf(db.id));
			// mouse drags of a card and of a column header do nothing
			await dragBetween(app, await grab(cardByTitle(app, 's1', 'Task A')), await centerOf(col(app, 's2').getByTestId('card').first()), async () => {
				await expect(app.getByTestId('drag-ghost')).toHaveCount(0);
			});
			const s2 = (await col(app, 's2').boundingBox())!;
			await dragBetween(app, await centerOf(col(app, 's1').getByTestId('column-title')), { x: s2.x + s2.width - 10, y: s2.y + 20 });
			// keyboard
			await cardByTitle(app, 's1', 'Task A').focus();
			for (const key of ['.', ',', 'n', 'Delete']) await app.keyboard.press(key);
			await app.keyboard.press('Control+z');
			await app.waitForTimeout(300);
			expect(JSON.stringify(await rowsOf(db.id))).toBe(before);
			expect(JSON.stringify(await viewOf(db.id))).toBe(viewBefore);
			expect(await columnOrder(app)).toEqual(['s1', 's2', 'none']);

			// arrows and Enter still work
			await app.keyboard.press('ArrowDown');
			await expect(cardByTitle(app, 's1', 'Task B')).toBeFocused();
			await app.keyboard.press('Enter');
			await expect(app.getByTestId('db-row-peek')).toBeVisible();
		} finally {
			await lock(db.id, false);
		}
	});
});

// ===================================================================================================== phone width
test.describe('375 px wide', () => {
	test('columns scroll sideways inside the board, the page does not, and every control is at least 40 px', async ({ app }) => {
		const db = await createBoardDb();
		await fullyLoaded(app, db.id, undefined, 375);
		expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page does not scroll sideways').toBe(true);
		const board = app.getByTestId('board-view');
		const m = await board.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
		expect(m.scroll, 'the board scrolls').toBeGreaterThan(m.client + 100);
		const s1 = col(app, 's1');
		for (const [name, loc] of [
			['column menu button', s1.getByTestId('column-menu-btn')],
			['add at the top', s1.getByTestId('add-card-top-s1')],
			['add at the bottom', s1.getByTestId('add-card-s1')],
			['card menu button', s1.getByTestId('card-menu-btn').first()],
			['open button', s1.getByTestId('open-row').first()],
			['move select', s1.getByLabel('Move card').first()],
			['card grip', s1.getByTestId('card-grip').first()]
		] as const) {
			const b = (await loc.boundingBox())!;
			expect(b.height, `${name} is tall enough`).toBeGreaterThanOrEqual(40);
			expect(b.width, `${name} is wide enough`).toBeGreaterThanOrEqual(32);
		}
		// the menus fit on the screen
		await openColumnMenu(app, 's1');
		const menu = (await app.getByTestId('column-menu').boundingBox())!;
		expect(menu.x).toBeGreaterThanOrEqual(0);
		expect(menu.x + menu.width).toBeLessThanOrEqual(375);
		for (const item of await app.getByTestId('column-menu').getByRole('menuitem').all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(40);
		await app.keyboard.press('Escape');
		// the last column is reachable by scrolling the board
		await col(app, 'none').scrollIntoViewIfNeeded();
		expect(await board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
		expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});
});

// ===================================================================================================== dark and light
for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('the board, every menu, the hidden-columns list, the drag ghost and the confirm dialog are readable', async ({ app }) => {
			const db = await createBoardDb({ vs: { groupHidden: ['s3'], cardProps: ['num', 'tags', 'due', 'done', 'link', 'note'] } });
			await fullyLoaded(app, db.id);
			await expectReadable(app, scheme);
			await expectTextReadable(app, scheme, '[data-testid="board-view"]', 12);
			await expectTextReadable(app, scheme, '[data-testid="hidden-columns"]', 2);

			await openColumnMenu(app, 's1');
			await expectTextReadable(app, scheme, '[data-testid="column-menu"]', 4);
			await app.getByTestId('col-menu-color').click();
			await expect(app.getByTestId('column-color-menu')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="column-color-menu"]', 6);
			await app.keyboard.press('Escape');
			await app.keyboard.press('Escape');
			await expect(app.getByTestId('column-menu')).toHaveCount(0);

			await openColumnMenu(app, 'none'); // disabled items too
			await expectTextReadable(app, scheme, '[data-testid="column-menu"]', 1);
			await app.keyboard.press('Escape');

			await openCardMenu(cardByTitle(app, 's1', 'Task A'), app);
			await expectTextReadable(app, scheme, '[data-testid="card-menu"]', 2);
			await app.keyboard.press('Escape');

			await openColumnMenu(app, 's1');
			await app.getByTestId('col-menu-delete').click();
			await expect(app.getByTestId('confirm-dialog')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="confirm-dialog"]', 2);
			await app.getByTestId('confirm-cancel').click();

			await openColumnMenu(app, 's2');
			await app.getByTestId('col-menu-rename').click();
			await expect(app.getByTestId('column-rename-input')).toBeFocused();
			await expectReadable(app, scheme); // the rename field
			await app.getByTestId('column-rename-input').press('Escape');

			// the ghost and the indicators while dragging
			await dragBetween(app, await grab(cardByTitle(app, 's1', 'Task A')), await centerOf(col(app, 's2').getByTestId('card').first()), async () => {
				await expect(app.getByTestId('drag-ghost')).toBeVisible();
				await expectTextReadable(app, scheme, '[data-testid="drag-ghost"]', 0);
			}, false);
			await app.keyboard.press('Escape');
			await app.mouse.up();
			expect(await statusOf(db.id, 'Task A')).toBe('s1');

			const bg = await app.evaluate(() => getComputedStyle(document.body).backgroundColor);
			expect(bg === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme);
		});
	});
}
