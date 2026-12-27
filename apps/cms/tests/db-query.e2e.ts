import type { APIRequestContext, Page } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, signedIn, uniq } from './helpers';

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
type ViewJson = { id: string; type: string; name: string; filter?: unknown; sorts?: unknown; calc?: Record<string, string> };
type SchemaJson = { properties: Prop[]; views: ViewJson[] };

async function ok<T = unknown>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}

async function createSampleDb() {
	const title = uniq('Query');
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
	made.push(db.id);
	const schema: SchemaJson = {
		properties: [
			{ id: 'title', name: 'Name', type: 'title' },
			{
				id: 'status',
				name: 'Status',
				type: 'select',
				options: [
					{ id: 'todo', name: 'To do', color: 'gray' },
					{ id: 'doing', name: 'In progress', color: 'blue' },
					{ id: 'done', name: 'Done', color: 'green' }
				]
			},
			{ id: 'priority', name: 'Priority', type: 'number' },
			{ id: 'urgent', name: 'Urgent', type: 'checkbox' },
			{ id: 'due', name: 'Due', type: 'date' }
		],
		views: [{ id: 'v1', type: 'table', name: 'Table' }]
	};
	await ok(await me.patch(`/api/pages/${db.id}`, { data: { schema } }));
	const add = async (props: Record<string, unknown>) => ok(await me.post(`/api/pages/${db.id}/rows`, { data: { props } }));
	await add({ title: 'Alpha task', status: 'todo', priority: 1, urgent: true, due: '2026-03-01' });
	await add({ title: 'Beta task', status: 'doing', priority: 5, urgent: false, due: '2026-03-10' });
	await add({ title: 'Gamma task', status: 'done', priority: 3, urgent: true, due: '2026-03-20' });
	await add({ title: 'Delta task', status: 'todo', priority: 10 });
	return { id: db.id, title };
}

const schemaOf = async (id: string) => (await ok<{ schema: SchemaJson }>(await me.get(`/api/pages/${id}`))).schema;
const rowsOf = async (id: string) => ok<{ id: string; props: Record<string, unknown> }[]>(await me.get(`/api/pages/${id}/rows`));
const rowTitles = (app: Page) => app.getByTestId('row').locator('input[aria-label="Name"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));

test.describe('database query UI (filter, sort, calc, search)', () => {
	test('nested AND/OR filters, per-type operators, and persistence across reload', async ({ app }) => {
		const db = await createSampleDb();
		await go(app, `/p/${db.id}`);
		await expect(app.getByTestId('row')).toHaveCount(4);

		await app.getByTestId('db-filter').click();
		const pop = app.getByTestId('db-filter-popover');
		await expect(pop).toBeVisible();

		// Root AND: Priority >= 3
		await pop.getByTestId('db-filter-add').click();
		const row1 = pop.getByTestId('db-filter-row').nth(0);
		await row1.getByTestId('db-filter-prop').click();
		await app.getByRole('option', { name: /Priority/i }).click();
		await row1.getByTestId('db-filter-op').click();
		await app.getByRole('option', { name: '≥' }).click();
		await row1.getByTestId('db-filter-value').fill('3');
		await expect(app.getByTestId('row')).toHaveCount(3); // Beta (5), Gamma (3), Delta (10)

		// Nested OR group: Status is "To do" OR Urgent is checked
		await pop.getByTestId('db-filter-add-group').click();
		const subGroup = pop.getByTestId('db-filter-group').nth(1);
		await expect(subGroup.getByTestId('db-filter-group-op').getByRole('radio', { name: /OR/i })).toHaveAttribute('data-state', 'on');
		const row2 = subGroup.getByTestId('db-filter-row').nth(0);
		await row2.getByTestId('db-filter-prop').click();
		await app.getByRole('option', { name: /Status/i }).click();
		await row2.getByTestId('db-filter-options').getByRole('button', { name: 'To do' }).click();

		await subGroup.getByTestId('db-filter-add').click();
		const row3 = subGroup.getByTestId('db-filter-row').nth(1);
		await row3.getByTestId('db-filter-prop').click();
		await app.getByRole('option', { name: /Urgent/i }).click();
		await row3.getByTestId('db-filter-op').click();
		await app.getByRole('option', { name: /checked/i }).first().click();

		// Matches: Gamma (priority 3, urgent true) and Delta (priority 10, status todo)
		await expect(app.getByTestId('row')).toHaveCount(2);
		expect(await rowTitles(app)).toEqual(['Gamma task', 'Delta task']);

		// Wait for all queued schema saves to land before reloading
		await expect(async () => {
			const s = await schemaOf(db.id);
			const json = JSON.stringify(s.views[0]?.filter ?? {});
			expect(json).toContain('"gte"');
			expect(json).toContain('"urgent"');
		}).toPass();

		await reload(app);
		await expect(app.getByTestId('row')).toHaveCount(2);
		expect(await rowTitles(app)).toEqual(['Gamma task', 'Delta task']);
		await expect(app.getByTestId('db-filter')).toContainText('3');

		// Clear all filters
		await app.getByTestId('db-filter').click();
		await app.getByTestId('db-filter-clear').click();
		await expect(app.getByTestId('row')).toHaveCount(4);
	});

	test('new rows are pre-filled from active AND filters and persist', async ({ app }) => {
		const db = await createSampleDb();
		await go(app, `/p/${db.id}`);

		await app.getByTestId('db-filter').click();
		const pop = app.getByTestId('db-filter-popover');
		await pop.getByTestId('db-filter-add').click();
		const r1 = pop.getByTestId('db-filter-row').nth(0);
		await r1.getByTestId('db-filter-prop').click();
		await app.getByRole('option', { name: /Status/i }).click();
		await r1.getByTestId('db-filter-options').getByRole('button', { name: 'In progress' }).click();

		await pop.getByTestId('db-filter-add').click();
		const r2 = pop.getByTestId('db-filter-row').nth(1);
		await r2.getByTestId('db-filter-prop').click();
		await app.getByRole('option', { name: /Priority/i }).click();
		await r2.getByTestId('db-filter-op').click();
		await app.getByRole('option', { name: '=' }).first().click();
		await r2.getByTestId('db-filter-value').fill('5');

		await app.keyboard.press('Escape');
		await expect(app.getByTestId('row')).toHaveCount(1); // Beta task

		// Add new row -> should be prefilled with status='doing' and priority=5 so it stays visible!
		await app.getByTestId('db-new-row').click();
		await expect(app.getByTestId('row')).toHaveCount(2);

		await expect(async () => {
			const rows = await rowsOf(db.id);
			expect(rows).toHaveLength(5);
			expect(rows.filter((r) => r.props.status === 'doing' && r.props.priority === 5)).toHaveLength(2);
			const s = await schemaOf(db.id);
			expect(JSON.stringify(s.views[0]?.filter ?? {})).toContain('"doing"');
		}).toPass();

		await reload(app);
		await expect(app.getByTestId('row')).toHaveCount(2);
	});

	test('multi-level sorts persist across reload', async ({ app }) => {
		const db = await createSampleDb();
		await go(app, `/p/${db.id}`);

		await app.getByTestId('db-sort').click();
		const pop = app.getByTestId('db-sort-popover');
		await pop.getByTestId('db-sort-add').click();
		await pop.getByTestId('db-sort-prop').nth(0).selectOption('status');
		await pop.getByTestId('db-sort-dir').nth(0).selectOption('asc');

		await pop.getByTestId('db-sort-add').click();
		await pop.getByTestId('db-sort-prop').nth(1).selectOption('priority');
		await pop.getByTestId('db-sort-dir').nth(1).selectOption('desc');

		// Status order: To do (Delta 10, Alpha 1), In progress (Beta 5), Done (Gamma 3)
		expect(await rowTitles(app)).toEqual(['Delta task', 'Alpha task', 'Beta task', 'Gamma task']);

		await expect(async () => {
			const s = await schemaOf(db.id);
			expect(s.views[0]?.sorts).toEqual([
				{ prop: 'status', dir: 'asc' },
				{ prop: 'priority', dir: 'desc' }
			]);
		}).toPass();

		await reload(app);
		expect(await rowTitles(app)).toEqual(['Delta task', 'Alpha task', 'Beta task', 'Gamma task']);
	});

	test('footer calculations compute live values and persist across reload', async ({ app }) => {
		const db = await createSampleDb();
		await go(app, `/p/${db.id}`);

		// Priority -> Sum (1 + 5 + 3 + 10 = 19)
		await app.getByTestId('db-calc-priority').click();
		await app.getByTestId('db-calc-op-sum').click();
		await expect(app.getByTestId('db-calc-value-priority')).toHaveText('19');

		// Urgent -> Checked (2)
		await app.getByTestId('db-calc-urgent').click();
		await app.getByTestId('db-calc-op-checked').click();
		await expect(app.getByTestId('db-calc-value-urgent')).toHaveText('2');

		await expect(async () => {
			const s = await schemaOf(db.id);
			expect(s.views[0]?.calc).toEqual({ priority: 'sum', urgent: 'checked' });
		}).toPass();

		await reload(app);
		await expect(app.getByTestId('db-calc-value-priority')).toHaveText('19');
		await expect(app.getByTestId('db-calc-value-urgent')).toHaveText('2');
	});

	test('in-view search filters rows and clears with Escape or clear button', async ({ app }) => {
		const db = await createSampleDb();
		await go(app, `/p/${db.id}`);

		const search = app.getByTestId('db-search');
		await search.fill('gamma');
		await expect(app.getByTestId('row')).toHaveCount(1);
		expect(await rowTitles(app)).toEqual(['Gamma task']);

		await search.press('Escape');
		await expect(search).toHaveValue('');
		await expect(app.getByTestId('row')).toHaveCount(4);
	});
});

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode`, () => {
		test.use({ colorScheme });

		test('filter, sort, calc, and search controls are readable and usable at 375px', async ({ app }) => {
			const db = await createSampleDb();
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, `/p/${db.id}`);

			// SearchBox
			await expectReadable(app, colorScheme, '[data-testid="db-toolbar"]');

			// FilterMenu open
			await app.getByTestId('db-filter').click();
			await app.getByTestId('db-filter-add').click();
			await expectReadable(app, colorScheme, '[data-testid="db-filter-popover"]');
			await expectTextReadable(app, colorScheme, '[data-testid="db-filter-popover"]', 3);
			await app.keyboard.press('Escape');

			// SortMenu open
			await app.getByTestId('db-sort').click();
			await app.getByTestId('db-sort-add').click();
			await expectReadable(app, colorScheme, '[data-testid="db-sort-popover"]');
			await expectTextReadable(app, colorScheme, '[data-testid="db-sort-popover"]', 2);
			await app.keyboard.press('Escape');

			// CalcFooter menu open
			await app.getByTestId('db-calc-priority').click();
			await expectTextReadable(app, colorScheme, '[data-testid="db-calc-menu"]', 3);
		});
	});
}
