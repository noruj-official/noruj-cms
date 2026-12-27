import type { APIRequestContext } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, signedIn, uniq } from './helpers';

// The table beyond the cell editors (those are in db-grid.e2e.ts): property menu actions, row menu, bulk edits, moving
// rows, the keyboard, copy and paste, undo / redo, a database with 2,000 rows, and a phone-sized screen.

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

async function ok<T = unknown>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}

type PropDef = { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[]; config?: Record<string, unknown> };
async function makeDb(props: PropDef[], rows: Record<string, unknown>[] = [], view: Record<string, unknown> = {}) {
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title: uniq('Tbl') } }));
	made.push(db.id);
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: { schema: { properties: [{ id: 'title', name: 'Name', type: 'title' }, ...props], views: [{ id: 'v1', type: 'table', name: 'Table', ...view }] } }
		})
	);
	const ids: string[] = [];
	for (const r of rows) ids.push((await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props: r } }))).id);
	return { dbId: db.id, ids };
}
type ServerRow = { id: string; props: Record<string, unknown>; position: number };
const listOf = async (dbId: string) => ok<ServerRow[]>(await me.get(`/api/pages/${dbId}/rows`));
const titlesOf = async (dbId: string) => (await listOf(dbId)).map((r) => r.props.title);
const rowOf = async (id: string) => ok<ServerRow>(await me.get(`/api/rows/${id}`));
const schemaOf = async (id: string) =>
	(await ok<{ schema: { properties: { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[] }[]; views: Record<string, unknown>[] } }>(await me.get(`/api/pages/${id}`))).schema;

const STATUS = [
	{ id: 'a', name: 'Alpha', color: 'blue' },
	{ id: 'b', name: 'Beta', color: 'red' }
];

test.describe('property menu', () => {
	test('changing the type converts the values on the server; duplicating copies type, options and values; deleting erases the values', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'kind', name: 'Kind', type: 'text' }], [{ title: 'R1', kind: 'bug' }, { title: 'R2', kind: 'idea' }, { title: 'R3', kind: 'bug' }, { title: 'R4' }]);
		await go(app, `/p/${dbId}`);

		// text -> select: the distinct texts become options and every row points at its option
		await app.getByTestId('db-prop-menu-btn-kind').click();
		await app.getByTestId('db-prop-type').selectOption('select');
		await expect(app.getByTestId('row').first().getByTestId('cell-kind').locator('option:checked')).toHaveText('bug');
		await expect(async () => {
			const prop = (await schemaOf(dbId)).properties.find((p) => p.id === 'kind')!;
			expect(prop.type).toBe('select');
			expect(prop.options!.map((o) => o.name).sort()).toEqual(['bug', 'idea']);
			const bug = prop.options!.find((o) => o.name === 'bug')!.id;
			const idea = prop.options!.find((o) => o.name === 'idea')!.id;
			expect((await rowOf(ids[0]!)).props.kind).toBe(bug);
			expect((await rowOf(ids[1]!)).props.kind).toBe(idea);
			expect((await rowOf(ids[2]!)).props.kind).toBe(bug);
			expect('kind' in (await rowOf(ids[3]!)).props).toBe(false);
		}).toPass();

		// duplicate
		await app.getByTestId('db-prop-duplicate').click();
		await expect(app.getByTestId('db-prop-menu')).toBeHidden();
		await expect(async () => {
			const s = await schemaOf(dbId);
			const copy = s.properties.find((p) => p.name === 'Kind copy')!;
			expect(copy).toBeTruthy();
			expect(copy.type).toBe('select');
			expect(copy.options!.map((o) => o.name).sort()).toEqual(['bug', 'idea']);
			const rows = await listOf(dbId);
			for (const r of rows) expect(r.props[copy.id], String(r.props.title)).toEqual(r.props.kind);
			expect(rows.filter((r) => r.props[copy.id] !== undefined)).toHaveLength(3);
		}).toPass();
		await expect(app.getByTestId('row').first().getByLabel('Kind copy', { exact: true })).toBeVisible();
		const copyId = (await schemaOf(dbId)).properties.find((p) => p.name === 'Kind copy')!.id;

		// delete the copy: gone from the schema and from every row on the server
		await app.getByTestId(`db-prop-menu-btn-${copyId}`).click();
		await app.getByTestId('db-prop-delete').click();
		await app.getByTestId('confirm-dialog').getByRole('button', { name: 'Delete property' }).click();
		await expect(app.getByTestId(`cell-${copyId}`)).toHaveCount(0);
		await expect(async () => {
			expect((await schemaOf(dbId)).properties.map((p) => p.id)).toEqual(['title', 'kind']);
			for (const r of await listOf(dbId)) expect(copyId in r.props, String(r.props.title)).toBe(false);
			expect((await listOf(dbId)).filter((r) => r.props.kind !== undefined)).toHaveLength(3); // the original is untouched
		}).toPass();

		// the title cannot be moved, hidden or deleted from its menu
		await app.getByTestId('db-prop-menu-btn-title').click();
		await expect(app.getByTestId('db-prop-delete')).toHaveCount(0);
		await expect(app.getByTestId('db-prop-hide')).toHaveCount(0);
		await expect(app.getByTestId('db-prop-type')).toHaveCount(0);
	});

	test('renaming a property is refused when the name is taken (any case) and the old name comes back', async ({ app }) => {
		const { dbId } = await makeDb([{ id: 'notes', name: 'Notes', type: 'text' }], [{ title: 'R1' }]);
		await go(app, `/p/${dbId}`);
		await app.getByTestId('db-prop-menu-btn-notes').click();
		const name = app.getByTestId('db-prop-name');
		await name.fill('NAME');
		await name.press('Tab');
		await expect(app.getByTestId('db-error')).toBeVisible();
		await expect(name).toHaveValue('Notes');
		expect((await schemaOf(dbId)).properties.find((p) => p.id === 'notes')!.name).toBe('Notes');
		await name.fill('Remarks');
		await name.press('Tab');
		await expect.poll(async () => (await schemaOf(dbId)).properties.find((p) => p.id === 'notes')!.name).toBe('Remarks');
	});
});

test.describe('rows: menu, bulk edits, moving', () => {
	test('row menu: insert above and below, duplicate (values included), open details, delete; the server order matches', async ({ app }) => {
		const { dbId } = await makeDb([{ id: 'qty', name: 'Qty', type: 'number' }], [{ title: 'One', qty: 1 }, { title: 'Two', qty: 2 }]);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		const menuItem = async (index: number, name: string) => {
			await rows.nth(index).getByTestId('row-menu-btn').click();
			await app.getByTestId('row-menu').getByRole('menuitem', { name, exact: true }).click();
		};

		await menuItem(1, 'Insert above'); // above Two
		await expect(rows).toHaveCount(3);
		await rows.nth(1).getByTestId('cell-title').fill('Above two');
		await rows.nth(1).getByTestId('cell-title').press('Tab');
		await expect.poll(() => titlesOf(dbId)).toEqual(['One', 'Above two', 'Two']);
		await menuItem(0, 'Insert below'); // below One
		await expect(rows).toHaveCount(4);
		await expect(rows.nth(1).getByTestId('cell-title')).toHaveValue('');
		await expect(rows.nth(2).getByTestId('cell-title')).toHaveValue('Above two');
		await rows.nth(1).getByTestId('cell-title').fill('Below one');
		await rows.nth(1).getByTestId('cell-title').press('Tab');
		await expect.poll(() => titlesOf(dbId)).toEqual(['One', 'Below one', 'Above two', 'Two']);

		await menuItem(3, 'Duplicate'); // Two + its values, right below it
		await expect(rows).toHaveCount(5);
		await expect.poll(async () => (await listOf(dbId)).map((r) => [r.props.title, r.props.qty])).toEqual([['One', 1], ['Below one', undefined], ['Above two', undefined], ['Two', 2], ['Two', 2]]);

		await menuItem(1, 'Delete'); // Below one
		await expect(rows).toHaveCount(4);
		await expect.poll(() => titlesOf(dbId)).toEqual(['One', 'Above two', 'Two', 'Two']);

		await menuItem(0, 'Open details');
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await expect(app.getByTestId('db-row-peek').getByTestId('db-row-title')).toHaveValue('One');
		await app.keyboard.press('Escape');
		await reload(app);
		await expect(rows).toHaveCount(4);
	});

	test('bulk: select some rows, set a property on all of them in one step (one undo), then delete them', async ({ app }) => {
		const { dbId, ids } = await makeDb(
			[
				{ id: 'status', name: 'Status', type: 'select', options: STATUS },
				{ id: 'done', name: 'Done', type: 'checkbox' },
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'tags', name: 'Tags', type: 'multi_select', options: STATUS }
			],
			[{ title: 'R1' }, { title: 'R2', qty: 4 }, { title: 'R3' }, { title: 'R4' }]
		);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		await rows.nth(0).getByTestId('row-select').check();
		await rows.nth(2).getByTestId('row-select').check();
		await rows.nth(3).getByTestId('row-select').check();
		const bar = app.getByTestId('db-bulk-bar');
		await expect(bar).toContainText('3 selected');

		await bar.getByTestId('db-bulk-prop').selectOption({ label: 'Status' });
		await bar.getByTestId('db-bulk-value').selectOption({ label: 'Beta' });
		await bar.getByTestId('db-bulk-apply').click();
		await bar.getByTestId('db-bulk-prop').selectOption({ label: 'Done' });
		await bar.getByTestId('db-bulk-value').selectOption({ label: 'Checked' });
		await bar.getByTestId('db-bulk-apply').click();
		await bar.getByTestId('db-bulk-prop').selectOption({ label: 'Qty' });
		await bar.getByTestId('db-bulk-value').fill('9');
		await bar.getByTestId('db-bulk-apply').click();
		await bar.getByTestId('db-bulk-prop').selectOption({ label: 'Tags' });
		await bar.getByTestId('db-bulk-value').selectOption({ label: 'Alpha' });
		await bar.getByTestId('db-bulk-apply').click();
		await expect(async () => {
			for (const i of [0, 2, 3]) {
				const r = await rowOf(ids[i]!);
				expect([r.props.status, r.props.done, r.props.qty, r.props.tags], `row ${i}`).toEqual(['b', true, 9, ['a']]);
			}
			const untouched = await rowOf(ids[1]!);
			expect([untouched.props.status, untouched.props.done, untouched.props.qty]).toEqual([undefined, undefined, 4]);
		}).toPass();

		// one undo reverts one bulk apply for all three rows at once
		await app.getByTestId('db-undo').click();
		await expect(async () => {
			for (const i of [0, 2, 3]) expect('tags' in (await rowOf(ids[i]!)).props, `row ${i}`).toBe(false);
			expect((await rowOf(ids[0]!)).props.qty).toBe(9);
		}).toPass();

		// select all, clear selection, delete a few
		await bar.getByRole('button', { name: 'Clear' }).click();
		await expect(bar).toHaveCount(0);
		await rows.nth(0).getByTestId('row-select').check();
		await rows.nth(1).getByTestId('row-select').check();
		await app.getByTestId('db-bulk-delete').click();
		await expect(rows).toHaveCount(2);
		await expect.poll(() => titlesOf(dbId)).toEqual(['R3', 'R4']);
		await app.getByTestId('row-select-all').check();
		await expect(app.getByTestId('db-bulk-bar')).toContainText('2 selected');
		await app.getByTestId('db-bulk-delete').click();
		await expect(app.getByText('No rows yet.')).toBeVisible();
		await expect.poll(async () => (await listOf(dbId)).length).toBe(0);
	});

	test('rows move with Alt+Arrow and by dragging, and the order is kept after a reload', async ({ app }) => {
		const { dbId } = await makeDb([], [{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }]);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		const order = () => rows.evaluateAll((els) => els.map((e) => (e.querySelector('[data-testid="cell-title"]') as HTMLInputElement).value));

		// Alt+ArrowDown moves the row (and the focus stays on its title)
		await rows.nth(0).getByTestId('cell-title').focus();
		await app.keyboard.press('Alt+ArrowDown');
		await expect.poll(order).toEqual(['B', 'A', 'C', 'D']);
		await expect(rows.nth(1).getByTestId('cell-title')).toBeFocused();
		await expect.poll(() => titlesOf(dbId)).toEqual(['B', 'A', 'C', 'D']);
		await app.keyboard.press('Alt+ArrowDown');
		await app.keyboard.press('Alt+ArrowDown');
		await expect.poll(() => titlesOf(dbId)).toEqual(['B', 'C', 'D', 'A']);
		await app.keyboard.press('Alt+ArrowDown'); // already last: nothing happens
		await app.keyboard.press('Alt+ArrowUp');
		await expect.poll(() => titlesOf(dbId)).toEqual(['B', 'C', 'A', 'D']);

		// dragging a row by its handle onto the upper half of another puts it before that one
		await rows.nth(3).getByTestId('row-drag').dragTo(rows.nth(0), { targetPosition: { x: 40, y: 3 } });
		await expect.poll(() => titlesOf(dbId)).toEqual(['D', 'B', 'C', 'A']);
		// ...and onto the lower half puts it after
		await rows.nth(0).getByTestId('row-drag').dragTo(rows.nth(3), { targetPosition: { x: 40, y: 30 } });
		await expect.poll(() => titlesOf(dbId)).toEqual(['B', 'C', 'A', 'D']);

		await reload(app);
		await expect.poll(order).toEqual(['B', 'C', 'A', 'D']);
	});

	test('a sorted view cannot be reordered by hand: the handle is inert and a message says why', async ({ app }) => {
		const { dbId } = await makeDb([], [{ title: 'B' }, { title: 'A' }, { title: 'C' }], { sorts: [{ prop: 'title', dir: 'asc' }] });
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		await expect(rows.nth(0).getByTestId('cell-title')).toHaveValue('A');
		await expect(app.getByTestId('db-move-hint')).toHaveCount(0);

		await expect(rows.nth(0).getByTestId('row-drag')).toHaveAttribute('draggable', 'false');
		await rows.nth(0).getByTestId('cell-title').focus();
		await app.keyboard.press('Alt+ArrowDown');
		await expect(app.getByTestId('db-move-hint')).toContainText('sorted');
		await expect(app.getByTestId('db-move-hint')).toContainText('Remove the sort');
		await app.waitForTimeout(400);
		expect(await titlesOf(dbId)).toEqual(['B', 'A', 'C']); // the stored order did not change
		await expect(rows.nth(0).getByTestId('cell-title')).toHaveValue('A');
		await reload(app);
		await rows.nth(1).getByTestId('row-drag').click();
		await expect(app.getByTestId('db-move-hint')).toBeVisible();
	});
});

test.describe('keyboard, copy and paste', () => {
	test('arrows move between cells, Enter commits and goes down, Escape reverts, Delete clears a cell', async ({ app }) => {
		const { dbId, ids } = await makeDb(
			[
				{ id: 'status', name: 'Status', type: 'select', options: STATUS },
				{ id: 'done', name: 'Done', type: 'checkbox' },
				{ id: 'qty', name: 'Qty', type: 'number' }
			],
			[
				{ title: 'R1', status: 'a', done: true, qty: 1 },
				{ title: 'R2', status: 'b', done: true, qty: 2 },
				{ title: 'R3', qty: 3 }
			]
		);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		const cell = (r: number, id: string) => rows.nth(r).getByTestId(`cell-${id}`);

		// Right / Left: from the end of the title into the next cells, and back
		await cell(0, 'title').focus();
		await app.keyboard.press('End');
		await app.keyboard.press('ArrowRight');
		await expect(cell(0, 'status')).toBeFocused();
		await app.keyboard.press('ArrowRight');
		await expect(cell(0, 'done')).toBeFocused();
		await app.keyboard.press('ArrowLeft');
		await expect(cell(0, 'status')).toBeFocused();
		await app.keyboard.press('ArrowRight');
		await app.keyboard.press('ArrowDown');
		await expect(cell(1, 'done')).toBeFocused();
		await app.keyboard.press('ArrowUp');
		await expect(cell(0, 'done')).toBeFocused();

		// Delete clears a checkbox and a select (and only the cell that has the focus)
		await app.keyboard.press('Delete');
		await expect(cell(0, 'done')).not.toBeChecked();
		await expect.poll(async () => 'done' in (await rowOf(ids[0]!)).props).toBe(false);
		await cell(1, 'status').focus();
		await app.keyboard.press('Delete');
		await expect.poll(async () => 'status' in (await rowOf(ids[1]!)).props).toBe(false);
		expect((await rowOf(ids[0]!)).props.status).toBe('a');
		expect((await rowOf(ids[1]!)).props.done).toBe(true);

		// Enter in a text cell saves it and moves down
		await cell(0, 'qty').fill('11');
		await cell(0, 'qty').press('Enter');
		await expect(cell(1, 'qty')).toBeFocused();
		await expect.poll(async () => (await rowOf(ids[0]!)).props.qty).toBe(11);
		await cell(1, 'qty').press('Enter');
		await expect(cell(2, 'qty')).toBeFocused();
		await cell(2, 'qty').press('Enter'); // last row: leaves the cell
		await expect(cell(2, 'qty')).not.toBeFocused();

		// Escape abandons what was typed
		await cell(2, 'title').fill('typed and dropped');
		await cell(2, 'title').press('Escape');
		await expect(cell(2, 'title')).toHaveValue('R3');
		await app.waitForTimeout(400);
		expect((await rowOf(ids[2]!)).props.title).toBe('R3');
	});

	test('pasting tab-separated text fills cells from the focused one (one undo step); copying a cell puts its text on the clipboard', async ({ app }) => {
		const { dbId, ids } = await makeDb(
			[
				{ id: 'status', name: 'Status', type: 'select', options: STATUS },
				{ id: 'done', name: 'Done', type: 'checkbox' },
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'due', name: 'Due', type: 'date' }
			],
			[{ title: 'R1' }, { title: 'R2' }, { title: 'R3', qty: 5 }]
		);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		const paste = (target: ReturnType<typeof rows.nth>, text: string) =>
			target.evaluate((el, t) => {
				const data = new DataTransfer();
				data.setData('text/plain', t);
				el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
			}, text);

		const first = rows.nth(0).getByTestId('cell-title');
		await first.focus();
		await paste(first, 'Pasted 1\tbeta\ttrue\t42\t2026-05-04\nPasted 2\tALPHA\t\t7.5\t2026-06-01');
		await expect(async () => {
			const [a, b, c] = await Promise.all(ids.map((id) => rowOf(id)));
			expect([a!.props.title, a!.props.status, a!.props.done, a!.props.qty, a!.props.due]).toEqual(['Pasted 1', 'b', true, 42, '2026-05-04']);
			expect([b!.props.title, b!.props.status, b!.props.done, b!.props.qty, b!.props.due]).toEqual(['Pasted 2', 'a', undefined, 7.5, '2026-06-01']);
			expect([c!.props.title, c!.props.qty]).toEqual(['R3', 5]); // beyond the pasted block: untouched
		}).toPass();
		await expect(rows.nth(0).getByTestId('cell-title')).toHaveValue('Pasted 1');

		// text without a tab pasted into a text field is the browser's own paste (nothing special happens)
		await first.focus();
		await paste(first, 'just one line');
		await app.waitForTimeout(300);
		expect((await rowOf(ids[0]!)).props.title).toBe('Pasted 1');

		// the paste is a single undo step
		await app.locator('body').click({ position: { x: 2, y: 2 } });
		await app.getByTestId('db-undo').click();
		await expect(async () => {
			const [a, b] = await Promise.all(ids.slice(0, 2).map((id) => rowOf(id)));
			expect([a!.props.title, a!.props.status, a!.props.qty, b!.props.title, b!.props.due]).toEqual(['R1', undefined, undefined, 'R2', undefined]);
		}).toPass();

		// copy: a cell that is not a text field copies its value as text
		const copied = (target: ReturnType<typeof rows.nth>) =>
			target.evaluate((el) => {
				const data = new DataTransfer();
				el.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
				return data.getData('text/plain');
			});
		await app.getByTestId('db-redo').click();
		await expect(rows.nth(0).getByTestId('cell-status').locator('option:checked')).toHaveText('Beta');
		expect(await copied(rows.nth(0).getByTestId('cell-status'))).toBe('Beta');
		expect(await copied(rows.nth(0).getByTestId('cell-done'))).toBe('true');
		expect(await copied(rows.nth(1).getByTestId('cell-done'))).toBe('');
		expect(await copied(rows.nth(0).getByTestId('cell-due'))).toBe('2026-05-04');
	});
});

test.describe('undo and redo', () => {
	test('cell edits, row deletes and row creation undo and redo from the buttons and from Ctrl+Z, and the server follows', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'qty', name: 'Qty', type: 'number' }], [{ title: 'One', qty: 1 }, { title: 'Two', qty: 2 }]);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		await expect(app.getByTestId('db-undo')).toBeDisabled();

		await rows.nth(0).getByTestId('cell-title').fill('One edited');
		await rows.nth(0).getByTestId('cell-title').press('Tab');
		await expect(app.getByTestId('db-undo')).toBeEnabled();
		await expect.poll(async () => (await rowOf(ids[0]!)).props.title).toBe('One edited');
		await app.getByTestId('db-undo').click();
		await expect(rows.nth(0).getByTestId('cell-title')).toHaveValue('One');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.title).toBe('One');
		await app.getByTestId('db-redo').click();
		await expect(rows.nth(0).getByTestId('cell-title')).toHaveValue('One edited');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.title).toBe('One edited');

		// delete a row, bring it back with its values and its place
		await rows.nth(0).getByTestId('delete-row').click();
		await expect(rows).toHaveCount(1);
		await expect.poll(async () => (await listOf(dbId)).length).toBe(1);
		await app.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await app.keyboard.press('Control+z');
		await expect(rows).toHaveCount(2);
		await expect.poll(async () => (await listOf(dbId)).map((r) => [r.props.title, r.props.qty])).toEqual([['One edited', 1], ['Two', 2]]);
		await app.keyboard.press('Control+Shift+z');
		await expect(rows).toHaveCount(1);
		await expect.poll(async () => (await listOf(dbId)).length).toBe(1);
		await app.keyboard.press('Control+z');
		await expect(rows).toHaveCount(2);

		// a new row, then undo removes it from the server too
		await app.getByTestId('db-new-row').click();
		await expect(rows).toHaveCount(3);
		await expect.poll(async () => (await listOf(dbId)).length).toBe(3);
		await app.getByTestId('db-undo').click();
		await expect(rows).toHaveCount(2);
		await expect.poll(async () => (await listOf(dbId)).length).toBe(2);

		// inside a text field Ctrl+Z is the browser's text undo, not the database's
		await rows.nth(1).getByTestId('cell-title').fill('typing');
		await app.keyboard.press('Control+z');
		await expect(rows).toHaveCount(2);
	});
});

test.describe('a database with 2,000 rows', () => {
	test('renders at most 200 rows at a time, Show more reveals the rest, and typing in a cell stays fast', async ({ app }) => {
		test.setTimeout(150_000);
		const lines = ['Name,Qty,Note', ...Array.from({ length: 2000 }, (_, i) => `Item ${i + 1},${i + 1},note ${i + 1}`)];
		const created = await ok<{ id: string; rows: number }>(
			await me.post('/api/import/csv?filename=big.csv', { headers: { 'Content-Type': 'text/csv' }, data: lines.join('\n'), timeout: 60_000 }),
			[201]
		);
		made.push(created.id);
		expect(created.rows).toBe(2000);

		await go(app, `/p/${created.id}`);
		const rows = app.getByTestId('row');
		await expect(rows).toHaveCount(200);
		expect(await app.evaluate(() => document.querySelectorAll('tr[data-row-id]').length)).toBe(200); // not 2,000 in the DOM
		await expect(app.getByText('Showing 200 of 2000 rows')).toBeVisible();

		// scrolling to the end of the rendered rows finds the button; each click adds 200
		await app.getByTestId('db-show-more').scrollIntoViewIfNeeded();
		await app.getByTestId('db-show-more').click();
		await expect(rows).toHaveCount(400);
		await expect(app.getByText('Showing 400 of 2000 rows')).toBeVisible();
		for (let n = 600; n <= 2000; n += 200) {
			await app.getByTestId('db-show-more').click();
			await expect(rows).toHaveCount(n);
		}
		await expect(app.getByTestId('db-show-more')).toHaveCount(0);
		await expect(rows.last().getByTestId('cell-title')).toHaveValue('Item 2000');

		// typing in a cell with 2,000 rows loaded: 40 keystrokes, then the save
		const note = rows.nth(5).getByTestId('cell-c2');
		await note.click();
		const t0 = Date.now();
		await note.pressSequentially('x'.repeat(40), { delay: 0 });
		const typed = Date.now() - t0;
		expect(typed, `typing 40 characters took ${typed} ms`).toBeLessThan(4000);
		const t1 = Date.now();
		await note.press('Tab');
		await expect.poll(async () => ((await listOf(created.id)).find((r) => r.props.title === 'Item 6')?.props.c2 as string | undefined)?.includes('x'.repeat(40))).toBe(true);
		const saved = Date.now() - t1;
		expect(saved, `saving took ${saved} ms`).toBeLessThan(5000);
		// a different row still shows its own value (the edit did not smear)
		await expect(rows.nth(6).getByTestId('cell-c2')).toHaveValue('note 7');
	});
});

test.describe('a phone-sized screen', () => {
	test('the table page and the row page do not scroll sideways', async ({ app }) => {
		const { dbId, ids } = await makeDb(
			[
				{ id: 'status', name: 'Status', type: 'select', options: STATUS },
				{ id: 'notes', name: 'Notes', type: 'text' },
				{ id: 'due', name: 'Due', type: 'date' },
				{ id: 'link', name: 'Link', type: 'url' },
				{ id: 'qty', name: 'Qty', type: 'number' }
			],
			[{ title: 'A very long title that would like to push the layout wider than the screen it is shown on', notes: 'a note '.repeat(30), link: 'https://example.com/' + 'long-path/'.repeat(20) }],
			{ widths: { title: 700, notes: 600 } }
		);
		await app.setViewportSize({ width: 375, height: 812 });
		const overflow = () => app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		await go(app, `/p/${dbId}`);
		await expect(app.getByTestId('row')).toHaveCount(1);
		expect(await overflow()).toBeLessThanOrEqual(0);
		await app.getByTestId('db-prop-menu-btn-qty').click();
		expect(await overflow()).toBeLessThanOrEqual(0); // a menu near the right edge stays on screen
		await go(app, `/p/${dbId}/r/${ids[0]}`);
		await expect(app.getByTestId('db-row-page')).toBeVisible();
		await expect(app.getByTestId('db-row-title')).toHaveValue(/A very long title/);
		expect(await overflow()).toBeLessThanOrEqual(0);
		await go(app, `/p/${dbId}?row=${ids[0]}`);
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		expect(await overflow()).toBeLessThanOrEqual(0);
	});
});

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode`, () => {
		test.use({ colorScheme });

		test('the bulk bar, option popover and property menu are readable at 375px', async ({ app }) => {
			const { dbId } = await makeDb([{ id: 'status', name: 'Status', type: 'select', options: STATUS }, { id: 'qty', name: 'Qty', type: 'number' }], [{ title: 'R1', status: 'a' }, { title: 'R2' }]);
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, `/p/${dbId}`);

			await app.getByTestId('row').nth(0).getByTestId('row-select').check();
			await app.getByTestId('db-bulk-prop').selectOption({ label: 'Status' });
			await expectTextReadable(app, colorScheme, '[data-testid="db-bulk-bar"]', 2);
			await expectReadable(app, colorScheme);

			await app.getByTestId('row').nth(0).getByTestId('cell-status-new').click();
			await app.getByTestId('db-option-input').fill('Brand new');
			await expectTextReadable(app, colorScheme, '[data-testid="db-option-popover"]', 0);
			await expectReadable(app, colorScheme);
			await app.keyboard.press('Escape');

			await app.getByTestId('db-prop-menu-btn-status').click();
			await expectTextReadable(app, colorScheme, '[data-testid="db-prop-menu"]', 3);
			await expectReadable(app, colorScheme);
		});
	});
}
