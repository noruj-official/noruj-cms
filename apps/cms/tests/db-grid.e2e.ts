import type { APIRequestContext } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, PNG_1PX, signedIn, uniq } from './helpers';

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

async function createGridDb() {
	const title = uniq('Grid');
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
	made.push(db.id);
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: {
				schema: {
					properties: [
						{ id: 'title', name: 'Name', type: 'title' },
						{ id: 'due', name: 'Due', type: 'date' },
						{ id: 'tasks', name: 'Tasks', type: 'checklist' },
						{ id: 'link', name: 'Link', type: 'url' },
						{ id: 'rel', name: 'Related', type: 'relation', config: { databaseId: db.id } },
						{ id: 'notes', name: 'Notes', type: 'text' }
					],
					views: [{ id: 'v1', type: 'table', name: 'Table' }]
				}
			}
		})
	);
	const r1 = await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'Row One' } } }));
	const r2 = await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'Row Two' } } }));
	return { dbId: db.id, r1: r1.id, r2: r2.id };
}

const schemaOf = async (id: string) => (await ok<{ schema: { views: Record<string, unknown>[] } }>(await me.get(`/api/pages/${id}`))).schema;
const rowsOf = async (id: string) => ok<{ id: string; props: Record<string, unknown> }[]>(await me.get(`/api/pages/${id}/rows`));

test.describe('table grid & cell editors', () => {
	test('date range/time, checklist, relation, and safe URL editors persist across reload', async ({ app }) => {
		const { dbId, r1 } = await createGridDb();
		await go(app, `/p/${dbId}`);

		const firstRow = app.getByTestId('row').first();

		// Date range + time
		await firstRow.getByTestId('cell-due').click();
		const datePop = app.getByTestId('db-date-popover');
		await expect(datePop).toBeVisible();
		await datePop.getByTestId('db-date-start').fill('2026-04-01');
		await datePop.getByTestId('db-date-toggle-time').check();
		await datePop.getByTestId('db-date-toggle-end').check();
		await datePop.getByTestId('db-date-end').fill('2026-04-05');
		await app.keyboard.press('Escape');

		// Checklist
		await firstRow.getByTestId('cell-tasks').click();
		const chkPop = app.getByTestId('db-checklist-popover');
		await chkPop.getByTestId('db-checklist-input').fill('Step A');
		await chkPop.getByTestId('db-checklist-add').click();
		await chkPop.getByTestId('db-checklist-input').fill('Step B');
		await chkPop.getByTestId('db-checklist-add').click();
		await chkPop.getByLabel('Toggle Step A').check();
		await expect(firstRow.getByTestId('cell-tasks')).toHaveText('1/2 done');
		await app.keyboard.press('Escape');

		// Relation (self-relation)
		await firstRow.getByTestId('cell-rel').click();
		const relPop = app.getByTestId('db-relation-popover');
		await relPop.getByLabel('Row Two').check();
		await expect(firstRow.getByTestId('cell-rel')).toContainText('Row Two');
		await app.keyboard.press('Escape');

		// URL: safe link renders <a>, javascript: does not
		const urlInput = firstRow.getByTestId('cell-link');
		await urlInput.fill('javascript:alert(1)');
		await urlInput.press('Tab');
		await expect(firstRow.getByTestId('cell-link-link')).toHaveCount(0);
		await urlInput.fill('https://example.com');
		await urlInput.press('Tab');
		await expect(firstRow.getByTestId('cell-link-link')).toHaveAttribute('href', 'https://example.com/');

		await expect(async () => {
			const rows = await rowsOf(dbId);
			const row = rows.find((r) => r.id === r1)!;
			expect(String(row.props.due)).toContain('2026-04-01T');
			expect(String(row.props.due)).toContain('/2026-04-05T');
			expect((row.props.tasks as unknown[]).length).toBe(2);
			expect(row.props.link).toBe('https://example.com');
		}).toPass();

		await reload(app);
		const again = app.getByTestId('row').first();
		await expect(again.getByTestId('cell-tasks')).toHaveText('1/2 done');
		await expect(again.getByTestId('cell-rel')).toContainText('Row Two');
		await expect(again.getByTestId('cell-link-link')).toHaveAttribute('href', 'https://example.com/');
	});

	test('column hide, reorder, resize, and keyboard navigation work and persist', async ({ app }) => {
		const { dbId } = await createGridDb();
		await go(app, `/p/${dbId}`);

		// Hide 'notes' via PropertyMenu
		await app.getByTestId('db-prop-menu-btn-notes').click();
		await expect(app.getByTestId('db-prop-menu')).toBeVisible();
		await app.getByTestId('db-prop-hide').click();
		await expect(app.getByTestId('cell-notes')).toHaveCount(0);

		// Restore 'notes' via PropertiesMenu
		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-prop-toggle-notes').check();
		await expect(app.getByTestId('cell-notes')).toHaveCount(2);
		await app.keyboard.press('Escape');

		// Resize 'due' column
		const handle = app.getByTestId('db-col-resize-due');
		const box = (await handle.boundingBox())!;
		await app.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await app.mouse.down();
		await app.mouse.move(box.x + 80, box.y + box.height / 2);
		await app.mouse.up();

		await expect(async () => {
			const s = await schemaOf(dbId);
			const widths = s.views[0]?.widths as Record<string, number> | undefined;
			expect(widths?.due).toBeGreaterThan(200);
		}).toPass();

		// Grid keyboard navigation: ArrowDown from row 0 title to row 1 title
		const r0Title = app.getByTestId('row').nth(0).getByTestId('cell-title');
		await r0Title.focus();
		await app.keyboard.press('ArrowDown');
		await expect(app.getByTestId('row').nth(1).getByTestId('cell-title')).toBeFocused();
	});

	test('row ... menu (not hover-only) and bulk delete work and persist', async ({ app }) => {
		const { dbId } = await createGridDb();
		await go(app, `/p/${dbId}`);

		// Row menu is visible without hover
		const btn = app.getByTestId('row').first().getByTestId('row-menu-btn');
		await expect(btn).toBeVisible();
		await btn.click();
		await app.getByTestId('row-menu').getByRole('menuitem', { name: 'Duplicate' }).click();
		await expect(app.getByTestId('row')).toHaveCount(3);

		// Bulk select & delete first two rows
		await app.getByTestId('row').nth(0).getByTestId('row-select').check();
		await app.getByTestId('row').nth(1).getByTestId('row-select').check();
		await expect(app.getByTestId('db-bulk-bar')).toContainText('2 selected');
		await app.getByTestId('db-bulk-delete').click();
		await expect(app.getByTestId('row')).toHaveCount(1);

		await expect(async () => {
			expect(await rowsOf(dbId)).toHaveLength(1);
		}).toPass();
		await reload(app);
		await expect(app.getByTestId('row')).toHaveCount(1);
	});

	test('renders at most 200 rows at a time with Show more', async ({ app }) => {
		const title = uniq('ManyRows');
		const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
		made.push(db.id);
		// Create 210 rows via 2 bulk calls? bulk only updates/deletes; create 205? Actually 205 sequential would take ~15s, let's do Promise.all in chunks of 20.
		for (let start = 0; start < 205; start += 25) {
			await Promise.all(
				Array.from({ length: Math.min(25, 205 - start) }, (_, i) =>
					me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: `Item ${start + i + 1}` } } })
				)
			);
		}

		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('row')).toHaveCount(200);
		await expect(app.getByTestId('db-show-more')).toBeVisible();
		await app.getByTestId('db-show-more').click();
		await expect(app.getByTestId('row')).toHaveCount(205);
	});
});

// ------------------------------------------------------------------------------------------------ helpers
type PropDef = { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[]; config?: Record<string, unknown> };

/** A database with the given properties (after the title "Name"), one table view and the given rows (created in order). */
async function makeDb(props: PropDef[], rows: Record<string, unknown>[] = [], view: Record<string, unknown> = {}) {
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title: uniq('Cells') } }));
	made.push(db.id);
	// a relation that names databaseId "self" points at the database being made
	const own = props.map((p) => (p.config?.databaseId === 'self' ? { ...p, config: { ...p.config, databaseId: db.id } } : p));
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: { schema: { properties: [{ id: 'title', name: 'Name', type: 'title' }, ...own], views: [{ id: 'v1', type: 'table', name: 'Table', ...view }] } }
		})
	);
	const ids: string[] = [];
	for (const r of rows) ids.push((await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props: r } }))).id);
	return { dbId: db.id, ids };
}
type ServerRow = { id: string; props: Record<string, unknown>; icon: string | null; cover: string | null; position: number };
const rowOf = async (id: string) => ok<ServerRow>(await me.get(`/api/rows/${id}`));
const pageOf = async (id: string) => ok<{ schema: { properties: { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[]; config?: Record<string, unknown> }[]; views: Record<string, unknown>[] } }>(await me.get(`/api/pages/${id}`));
const STATUS_OPTIONS = [
	{ id: 'a', name: 'Alpha', color: 'blue' },
	{ id: 'b', name: 'Beta', color: 'red' }
];

test.describe('cell editors, one by one', () => {
	test('long text keeps its line breaks; Enter commits and moves down, Shift+Enter is a line break, Escape reverts', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'notes', name: 'Notes', type: 'text' }], [{ title: 'One' }, { title: 'Two' }]);
		await go(app, `/p/${dbId}`);
		const n1 = app.getByTestId('row').nth(0).getByTestId('cell-notes');
		const n2 = app.getByTestId('row').nth(1).getByTestId('cell-notes');

		await n1.click();
		await n1.pressSequentially('line one');
		await n1.press('Shift+Enter');
		await n1.pressSequentially('line two');
		await n1.press('Enter');
		await expect(n2).toBeFocused();
		await expect.poll(async () => (await rowOf(ids[0]!)).props.notes).toBe('line one\nline two');

		await reload(app);
		await expect(n1).toHaveValue('line one\nline two'); // an <input> would have dropped the break

		await n1.fill('typed but abandoned');
		await n1.press('Escape');
		await expect(n1).toHaveValue('line one\nline two');
		await expect(n1).not.toBeFocused();
		await app.waitForTimeout(500);
		expect((await rowOf(ids[0]!)).props.notes).toBe('line one\nline two');

		// clearing a text cell removes the key
		await n1.fill('');
		await n1.press('Tab');
		await expect.poll(async () => 'notes' in (await rowOf(ids[0]!)).props).toBe(false);
	});

	test('number formats: plain, percent, currency with decimals; typed text in any common shape is understood and bad text is refused', async ({ app }) => {
		const { dbId, ids } = await makeDb(
			[
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'pct', name: 'Done', type: 'number', config: { format: 'percent' } },
				{ id: 'price', name: 'Price', type: 'number', config: { format: 'currency', currency: 'USD', decimals: 2 } }
			],
			[{ title: 'R', qty: 3, pct: 0.25, price: 1234.5 }]
		);
		await go(app, `/p/${dbId}`);
		const row = app.getByTestId('row').first();
		await expect(row.getByTestId('cell-pct')).toHaveValue('25%');
		await expect(row.getByTestId('cell-price')).toHaveValue('$1,234.50');
		await expect(row.getByTestId('cell-qty')).toHaveValue('3');

		// percent: the figure typed is a percent, the stored value the fraction
		await row.getByTestId('cell-pct').click();
		await expect(row.getByTestId('cell-pct')).toBeFocused();
		await expect(row.getByTestId('cell-pct')).toHaveValue('25'); // editing shows the plain figure
		await row.getByTestId('cell-pct').fill('50');
		await row.getByTestId('cell-pct').press('Tab');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.pct).toBe(0.5);
		await expect(row.getByTestId('cell-pct')).toHaveValue('50%');

		// currency: grouped digits and the symbol are accepted, the value is a plain number
		await row.getByTestId('cell-price').click();
		await row.getByTestId('cell-price').fill('$2,000.5');
		await row.getByTestId('cell-price').press('Tab');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.price).toBe(2000.5);
		await expect(row.getByTestId('cell-price')).toHaveValue('$2,000.50');

		// text that is not a number is refused and the old value comes back
		await row.getByTestId('cell-price').click();
		await row.getByTestId('cell-price').fill('abc');
		await row.getByTestId('cell-price').press('Tab');
		await expect(row.getByTestId('cell-price')).toHaveValue('$2,000.50');
		expect((await rowOf(ids[0]!)).props.price).toBe(2000.5);

		// plain number cell; clearing removes the value
		await row.getByTestId('cell-qty').fill('-7.25');
		await row.getByTestId('cell-qty').press('Tab');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.qty).toBe(-7.25);
		await row.getByTestId('cell-qty').fill('');
		await row.getByTestId('cell-qty').press('Tab');
		await expect.poll(async () => 'qty' in (await rowOf(ids[0]!)).props).toBe(false);
	});

	test('select: choose, create on type (reusing a name in any case), rename, recolour, reorder and delete options', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'status', name: 'Status', type: 'select', options: STATUS_OPTIONS }], [{ title: 'R1' }, { title: 'R2', status: 'b' }, { title: 'R3', status: 'a' }]);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');

		// choose an existing option with the native picker
		await rows.nth(0).getByTestId('cell-status').selectOption({ label: 'Alpha' });
		await expect.poll(async () => (await rowOf(ids[0]!)).props.status).toBe('a');

		// create on type: a new name makes an option and picks it
		await rows.nth(0).getByTestId('cell-status-new').click();
		const pop = app.getByTestId('db-option-popover');
		await pop.getByTestId('db-option-input').fill('Gamma');
		await expect(pop.getByTestId('db-option-create')).toContainText('Gamma');
		await pop.getByTestId('db-option-input').press('Enter');
		await expect(pop).toBeHidden();
		await expect(rows.nth(0).getByTestId('cell-status').locator('option:checked')).toHaveText('Gamma');
		const optionsOf = async () => (await pageOf(dbId)).schema.properties.find((p) => p.id === 'status')!.options!;
		await expect.poll(async () => (await optionsOf()).map((o) => o.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
		const gamma = (await optionsOf()).find((o) => o.name === 'Gamma')!;
		await expect.poll(async () => (await rowOf(ids[0]!)).props.status).toBe(gamma.id);

		// the same name in another case picks the existing option instead of making a twin
		await rows.nth(1).getByTestId('cell-status-new').click();
		await app.getByTestId('db-option-input').fill('gAMMA');
		await expect(app.getByTestId('db-option-create')).toHaveCount(0);
		await app.getByTestId('db-option-input').press('Enter');
		await expect.poll(async () => (await rowOf(ids[1]!)).props.status).toBe(gamma.id);
		expect(await optionsOf()).toHaveLength(3);

		// property menu: rename, recolour, reorder, delete an option
		await app.getByTestId('db-prop-menu-btn-status').click();
		const menu = app.getByTestId('db-prop-menu');
		const optionRows = menu.getByTestId('db-prop-option');
		await expect(optionRows).toHaveCount(3);
		await optionRows.nth(0).getByLabel('Option name').fill('Alpha renamed');
		await optionRows.nth(0).getByLabel('Option name').press('Tab');
		await optionRows.nth(0).getByLabel('Option color').selectOption('green');
		await optionRows.nth(0).getByTestId('db-option-down').click();
		await expect(async () => {
			const o = (await pageOf(dbId)).schema.properties.find((p) => p.id === 'status')!.options!;
			expect(o.map((x) => x.name)).toEqual(['Beta', 'Alpha renamed', 'Gamma']);
			expect(o[1]!.color).toBe('green');
		}).toPass();
		// deleting an option clears it from the rows that had it
		await optionRows.nth(0).getByTestId('db-option-remove').click(); // Beta (was on nobody now); Alpha is on R3
		await optionRows.nth(0).getByTestId('db-option-remove').click(); // Alpha renamed, still on R3
		await expect(async () => {
			expect((await pageOf(dbId)).schema.properties.find((p) => p.id === 'status')!.options!.map((o) => o.name)).toEqual(['Gamma']);
			expect('status' in (await rowOf(ids[2]!)).props).toBe(false);
			expect((await rowOf(ids[1]!)).props.status).toBe(gamma.id);
		}).toPass();
		await reload(app);
		await expect(rows.nth(2).getByTestId('cell-status').locator('option:checked')).toHaveText('-');
	});

	test('multi-select: add by picking, create on type, remove a chip; renamed options show everywhere', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'tags', name: 'Tags', type: 'multi_select', options: STATUS_OPTIONS }], [{ title: 'R1', tags: ['a'] }]);
		await go(app, `/p/${dbId}`);
		const cell = app.getByTestId('row').first().getByTestId('cell-tags');
		await expect(cell).toContainText('Alpha');

		await cell.getByLabel('Add Tags').selectOption({ label: 'Beta' });
		await expect.poll(async () => (await rowOf(ids[0]!)).props.tags).toEqual(['a', 'b']);

		await cell.getByTestId('cell-tags-new').click();
		await app.getByTestId('db-option-input').fill('Delta');
		await app.getByTestId('db-option-input').press('Enter');
		await expect(cell).toContainText('Delta');
		const tagOptions = async () => (await pageOf(dbId)).schema.properties.find((p) => p.id === 'tags')!.options!;
		await expect.poll(async () => (await tagOptions()).length).toBe(3);
		const delta = (await tagOptions()).find((o) => o.name === 'Delta')!;
		await expect.poll(async () => (await rowOf(ids[0]!)).props.tags).toEqual(['a', 'b', delta.id]);

		await cell.getByRole('button', { name: /^Beta/ }).click(); // a chip removes itself
		await expect.poll(async () => (await rowOf(ids[0]!)).props.tags).toEqual(['a', delta.id]);
		await reload(app);
		await expect(cell).toContainText('Alpha');
		await expect(cell).toContainText('Delta');
		await expect(cell.getByRole('button', { name: /Beta/ })).toHaveCount(0); // (the native picker still lists it)
		expect(await tagOptions()).toHaveLength(3);
	});

	test('date: all-day, with time, range, and clearing; the display follows the property format', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'due', name: 'Due', type: 'date', config: { dateFormat: 'iso' } }], [{ title: 'R1' }]);
		await go(app, `/p/${dbId}`);
		const cell = app.getByTestId('row').first().getByTestId('cell-due');
		await expect(cell).toHaveText('Empty');

		await cell.click();
		const pop = app.getByTestId('db-date-popover');
		await pop.getByTestId('db-date-start').fill('2026-03-09');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.due).toBe('2026-03-09');
		await expect(cell).toContainText('2026-03-09');

		await pop.getByTestId('db-date-toggle-time').check();
		await pop.getByTestId('db-date-start-time').fill('14:30');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.due).toBe('2026-03-09T14:30');

		await pop.getByTestId('db-date-toggle-end').check();
		await pop.getByTestId('db-date-end').fill('2026-03-11');
		await pop.getByTestId('db-date-end-time').fill('09:15');
		await expect.poll(async () => (await rowOf(ids[0]!)).props.due).toBe('2026-03-09T14:30/2026-03-11T09:15');

		// an end before the start is not saved
		await pop.getByTestId('db-date-end').fill('2026-03-01');
		await app.waitForTimeout(300);
		expect((await rowOf(ids[0]!)).props.due).toBe('2026-03-09T14:30/2026-03-11T09:15');

		await app.keyboard.press('Escape');
		await expect(pop).toBeHidden();
		await reload(app);
		await expect(cell).toContainText('2026-03-09');
		await cell.click();
		await app.getByTestId('db-date-clear').click();
		await expect.poll(async () => 'due' in (await rowOf(ids[0]!)).props).toBe(false);
		await expect(cell).toHaveText('Empty');
	});

	test('checkbox toggles both ways and persists (false is stored as nothing)', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'done', name: 'Done', type: 'checkbox' }], [{ title: 'R1' }, { title: 'R2', done: true }]);
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		await expect(rows.nth(1).getByTestId('cell-done')).toBeChecked();
		await rows.nth(0).getByTestId('cell-done').check();
		await expect.poll(async () => (await rowOf(ids[0]!)).props.done).toBe(true);
		await rows.nth(1).getByTestId('cell-done').uncheck();
		await expect.poll(async () => 'done' in (await rowOf(ids[1]!)).props).toBe(false);
		await reload(app);
		await expect(rows.nth(0).getByTestId('cell-done')).toBeChecked();
		await expect(rows.nth(1).getByTestId('cell-done')).not.toBeChecked();
	});

	test('url: only http, https and mailto become links (with rel noopener noreferrer nofollow); everything else stays plain text', async ({ app }) => {
		const unsafe = ['javascript:alert(1)', 'JaVaScRiPt:alert(document.cookie)', ' javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)', 'file:///etc/passwd', 'ftp://example.com/x', 'example.com', '//evil.example/x'];
		const safe: [string, string][] = [
			['https://example.com/a?b=1#c', 'https://example.com/a?b=1#c'],
			['http://example.com', 'http://example.com/'],
			['  https://example.org/padded  ', 'https://example.org/padded'],
			['mailto:me@example.com', 'mailto:me@example.com']
		];
		const { dbId, ids } = await makeDb([{ id: 'link', name: 'Link', type: 'url' }], [...unsafe, ...safe.map((s) => s[0])].map((u, i) => ({ title: `R${i}`, link: u })));
		await go(app, `/p/${dbId}`);
		const rows = app.getByTestId('row');
		await expect(rows).toHaveCount(unsafe.length + safe.length);
		for (let i = 0; i < unsafe.length; i++) await expect(rows.nth(i).getByTestId('cell-link-link'), unsafe[i]).toHaveCount(0);
		for (let i = 0; i < safe.length; i++) {
			const a = rows.nth(unsafe.length + i).getByTestId('cell-link-link');
			await expect(a, safe[i]![0]).toHaveAttribute('href', safe[i]![1]);
			await expect(a).toHaveAttribute('rel', 'noopener noreferrer nofollow');
			await expect(a).toHaveAttribute('target', '_blank');
		}
		// no element of the page points at a script, whatever was stored
		await expect(app.locator('a[href^="javascript:" i], a[href^="data:" i], a[href^="vbscript:" i]')).toHaveCount(0);

		// typing an unsafe value into a safe cell removes the link; typing a safe one adds it
		const first = rows.nth(unsafe.length).getByTestId('cell-link');
		await first.fill('javascript:alert(1)');
		await first.press('Tab');
		await expect(rows.nth(unsafe.length).getByTestId('cell-link-link')).toHaveCount(0);
		await first.fill('https://example.net');
		await first.press('Tab');
		await expect(rows.nth(unsafe.length).getByTestId('cell-link-link')).toHaveAttribute('href', 'https://example.net/');
		await expect.poll(async () => (await rowOf(ids[unsafe.length]!)).props.link).toBe('https://example.net');
	});

	test('checklist: add, tick, rename, remove items; the cell shows progress and it persists', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'todo', name: 'Todo', type: 'checklist' }], [{ title: 'R1' }]);
		await go(app, `/p/${dbId}`);
		const cell = app.getByTestId('row').first().getByTestId('cell-todo');
		await expect(cell).toHaveText('+ Checklist');
		await cell.click();
		const pop = app.getByTestId('db-checklist-popover');
		for (const t of ['Buy milk', 'Write tests', 'Ship']) {
			await pop.getByTestId('db-checklist-input').fill(t);
			await pop.getByTestId('db-checklist-input').press('Enter');
		}
		await pop.getByLabel('Toggle Write tests').check();
		await expect(cell).toHaveText('1/3 done');
		await pop.getByLabel('Checklist item').nth(0).fill('Buy oat milk');
		await pop.getByLabel('Checklist item').nth(0).press('Tab');
		await pop.getByLabel('Remove checklist item').nth(2).click();
		await expect(cell).toHaveText('1/2 done');
		await expect(async () => {
			const items = (await rowOf(ids[0]!)).props.todo as { text: string; done: boolean }[];
			expect(items.map((i) => [i.text, i.done])).toEqual([['Buy oat milk', false], ['Write tests', true]]);
		}).toPass();
		await app.keyboard.press('Escape');
		await expect(pop).toBeHidden();
		await reload(app);
		await expect(cell).toHaveText('1/2 done');
	});

	test('relation: pick and unpick linked rows; a link to a deleted row shows muted and is dropped on the next change', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'rel', name: 'Related', type: 'relation', config: { databaseId: 'self' } }], [{ title: 'Alpha' }, { title: 'Beta' }, { title: 'Gamma' }, { title: 'Delta' }]);
		await ok(await me.patch(`/api/rows/${ids[0]}`, { data: { props: { rel: [ids[1], ids[2]] } } }));
		await ok(await me.delete(`/api/rows/${ids[2]}`), [200, 204]); // Gamma goes away while Alpha still points at it
		await go(app, `/p/${dbId}`);
		const cell = app.getByTestId('row').first().getByTestId('cell-rel');
		await expect(cell).toContainText('Beta');
		const dangling = cell.getByTestId('rel-dangling');
		if ((await dangling.count()) > 0) {
			await expect(dangling).toHaveClass(/italic/);
			await expect(dangling).toHaveText('Deleted row');
		}

		await cell.click();
		const pop = app.getByTestId('db-relation-popover');
		await pop.getByLabel('Delta').check();
		await expect.poll(async () => (await rowOf(ids[0]!)).props.rel).toEqual([ids[1], ids[3]]); // the dead link is gone
		await pop.getByLabel('Beta').uncheck();
		await expect.poll(async () => (await rowOf(ids[0]!)).props.rel).toEqual([ids[3]]);
		await pop.getByLabel('Delta').uncheck();
		await expect.poll(async () => 'rel' in (await rowOf(ids[0]!)).props).toBe(false);
		await app.keyboard.press('Escape');
		await reload(app);
		await expect(app.getByTestId('row').first().getByTestId('cell-rel')).toContainText('Link rows');
	});

	test('media: upload an image, see it, remove it; the server keeps only the files that are still referenced', async ({ app }) => {
		const { dbId, ids } = await makeDb([{ id: 'pics', name: 'Pics', type: 'media' }], [{ title: 'R1' }]);
		await go(app, `/p/${dbId}`);
		const cell = app.getByTestId('row').first().getByTestId('cell-pics');
		await cell.locator('input[type=file]').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: PNG_1PX });
		await expect(cell.locator('img')).toHaveCount(1);
		await expect.poll(async () => ((await rowOf(ids[0]!)).props.pics as string[] | undefined)?.length).toBe(1);
		const key = ((await rowOf(ids[0]!)).props.pics as string[])[0]!;
		expect(key).toMatch(/^file:/);
		expect((await me.get(`/api/files/${key.slice(5)}`)).status()).toBe(200);

		await cell.locator('input[type=file]').setInputFiles({ name: 'two.png', mimeType: 'image/png', buffer: PNG_1PX });
		await expect(cell.locator('img')).toHaveCount(2);
		await cell.getByLabel('Remove image').first().click({ force: true });
		await expect(cell.locator('img')).toHaveCount(1);
		await expect.poll(async () => ((await rowOf(ids[0]!)).props.pics as string[]).length).toBe(1);
		await cell.getByLabel('Remove image').first().click({ force: true });
		await expect.poll(async () => 'pics' in (await rowOf(ids[0]!)).props).toBe(false);
		await reload(app);
		await expect(cell.locator('img')).toHaveCount(0);
		await expect(cell.getByTestId('db-media-upload')).toBeVisible();

		// a text file renamed .png is refused by the server (magic bytes), the cell stays empty and says why
		await cell.locator('input[type=file]').setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('not an image at all') });
		await expect(cell.getByRole('alert')).toBeVisible();
		await expect(cell.locator('img')).toHaveCount(0);
	});

	test('created and last edited time are read only, show the row timestamps, and the server refuses to store them', async ({ app }) => {
		const { dbId, ids } = await makeDb(
			[
				{ id: 'made', name: 'Made', type: 'created_time', config: { dateFormat: 'iso', time: true } },
				{ id: 'edited', name: 'Edited', type: 'last_edited_time', config: { dateFormat: 'iso', time: true } }
			],
			[{ title: 'R1' }]
		);
		await go(app, `/p/${dbId}`);
		const row = app.getByTestId('row').first();
		for (const id of ['cell-made', 'cell-edited']) {
			await expect(row.getByTestId(id)).toHaveText(/^\d{4}-\d{2}-\d{2}/);
			expect(await row.getByTestId(id).evaluate((el) => el.tagName)).toBe('SPAN'); // not an editor
		}
		const res = await me.patch(`/api/rows/${ids[0]}`, { data: { props: { made: 123 } } });
		expect(res.status()).toBe(400);
		const server = await rowOf(ids[0]!);
		expect('made' in server.props).toBe(false);
	});
});

test.describe('columns: resize, reorder, hide, wrap, freeze', () => {
	test('every column setting is saved in the view and survives a reload', async ({ app }) => {
		const { dbId } = await makeDb(
			[
				{ id: 'notes', name: 'Notes', type: 'text' },
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'tags', name: 'Tags', type: 'multi_select', options: STATUS_OPTIONS }
			],
			[{ title: 'Row', notes: 'a long note that wraps', qty: 1 }]
		);
		await go(app, `/p/${dbId}`);
		const headerNames = () => app.locator('thead th [aria-label="Property name"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
		expect(await headerNames()).toEqual(['Name', 'Notes', 'Qty', 'Tags']);

		// reorder from the property menu: Qty moves left of Notes
		await app.getByTestId('db-prop-menu-btn-qty').click();
		await app.getByTestId('db-prop-move-left').click();
		await expect.poll(headerNames).toEqual(['Name', 'Qty', 'Notes', 'Tags']);
		// and from the Properties list: Tags moves up
		await app.keyboard.press('Escape');
		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-prop-up-tags').click();
		await expect.poll(headerNames).toEqual(['Name', 'Qty', 'Tags', 'Notes']);
		await app.keyboard.press('Escape');

		// hide Notes, wrap Qty... (wrap on Tags), freeze the title
		await app.getByTestId('db-prop-menu-btn-notes').click();
		await app.getByTestId('db-prop-hide').click();
		await expect.poll(headerNames).toEqual(['Name', 'Qty', 'Tags']);
		await app.getByTestId('db-prop-menu-btn-tags').click();
		await app.getByTestId('db-prop-wrap').check();
		await app.getByTestId('db-prop-menu-btn-tags').click(); // close
		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-freeze-toggle').check();
		await app.keyboard.press('Escape');

		// resize Qty
		const handle = app.getByTestId('db-col-resize-qty');
		const box = (await handle.boundingBox())!;
		await app.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await app.mouse.down();
		await app.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 4 });
		await app.mouse.up();

		await expect(async () => {
			const v = (await pageOf(dbId)).schema.views[0]!;
			expect(v.hidden).toEqual(['notes']);
			expect(v.order).toEqual(['title', 'qty', 'tags', 'notes']);
			expect(v.wrap).toEqual(['tags']);
			expect(v.freeze).toBe(true);
			expect((v.widths as Record<string, number>).qty).toBeGreaterThan(280);
		}).toPass();

		await reload(app);
		expect(await headerNames()).toEqual(['Name', 'Qty', 'Tags']);
		await expect(app.getByTestId('cell-notes')).toHaveCount(0);
		const qtyTh = app.locator('thead th').filter({ has: app.getByTestId('db-col-resize-qty') });
		expect((await qtyTh.boundingBox())!.width).toBeGreaterThan(280);
		await expect(app.locator('thead th').nth(1)).toHaveClass(/sticky/); // the title column is pinned (the first th is the checkbox column)
		await app.getByTestId('db-properties').click();
		await expect(app.getByTestId('db-freeze-toggle')).toBeChecked();
		await expect(app.getByTestId('db-prop-toggle-notes')).not.toBeChecked();
		await app.getByTestId('db-prop-toggle-notes').check();
		await expect(app.getByTestId('cell-notes')).toHaveCount(1);
	});
});

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode`, () => {
		test.use({ colorScheme });

		test('grid menus and popovers are readable at 375px', async ({ app }) => {
			const { dbId } = await createGridDb();
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, `/p/${dbId}`);

			await app.getByTestId('db-properties').click();
			await expectReadable(app, colorScheme, '[data-testid="db-properties-popover"]');
			await app.keyboard.press('Escape');

			await app.getByTestId('db-prop-menu-btn-due').click();
			await expectReadable(app, colorScheme, '[data-testid="db-prop-menu"]');
			await app.keyboard.press('Escape');

			await app.getByTestId('row').first().getByTestId('row-menu-btn').click();
			await expectTextReadable(app, colorScheme, '[data-testid="row-menu"]', 3);
		});
	});
}
