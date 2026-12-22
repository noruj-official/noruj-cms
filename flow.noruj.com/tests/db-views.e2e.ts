import type { APIRequestContext } from '@playwright/test';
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

async function ok<T = unknown>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}

function localTodayIso(): string {
	const d = new Date();
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

async function createViewsDb() {
	const title = uniq('Views');
	const today = localTodayIso();
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
	made.push(db.id);
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: {
				schema: {
					properties: [
						{ id: 'title', name: 'Name', type: 'title' },
						{
							id: 'tags',
							name: 'Tags',
							type: 'multi_select',
							options: [
								{ id: 't1', name: 'Alpha', color: 'blue' },
								{ id: 't2', name: 'Beta', color: 'green' }
							]
						},
						{ id: 'done', name: 'Done', type: 'checkbox' },
						{ id: 'due', name: 'Due', type: 'date' }
					],
					views: [
						{ id: 'vb', type: 'board', name: 'Board', groupBy: 'tags' },
						{ id: 'vg', type: 'gallery', name: 'Gallery' },
						{ id: 'vl', type: 'list', name: 'List' },
						{ id: 'vc', type: 'calendar', name: 'Calendar', dateProp: 'due' }
					]
				}
			}
		})
	);
	await ok(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'Card One', tags: ['t1', 't2'], done: true, due: today }, cover: 'sunset' } }));
	await ok(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: 'Card Two', tags: ['t1'], done: false, due: today } } }));
	return { dbId: db.id, today };
}

const rowsOf = async (id: string) => ok<{ id: string; props: Record<string, unknown> }[]>(await me.get(`/api/pages/${id}/rows`));

test.describe('database views (board, gallery, list, calendar, layout settings)', () => {
	test('board groups by multi-select and checkbox via LayoutSettings and persists', async ({ app }) => {
		const { dbId } = await createViewsDb();
		await go(app, `/p/${dbId}`);

		// Multi-select: Card One has [t1, t2], Card Two has [t1]
		await expect(app.getByTestId('column-t1').getByTestId('card')).toHaveCount(2);
		await expect(app.getByTestId('column-t2').getByTestId('card')).toHaveCount(1);

		// Move Card Two from t1 -> t2 via Bits UI Select
		await app.getByTestId('column-t1').getByTestId('card').nth(1).getByLabel('Move card').click();
		await app.getByRole('option', { name: 'Tag Two' }).click();
		await expect(app.getByTestId('column-t1').getByTestId('card')).toHaveCount(1);
		await expect(app.getByTestId('column-t2').getByTestId('card')).toHaveCount(2);

		// Switch groupBy to checkbox (done) + hideEmptyGroups
		await app.getByTestId('db-layout').click();
		await app.getByTestId('db-layout-group-by').click();
		await app.getByRole('option', { name: 'Done' }).click();
		await app.getByTestId('db-layout-hide-empty').check();
		await app.keyboard.press('Escape');

		await expect(app.getByTestId('column-true').getByTestId('card')).toHaveCount(1);
		await expect(app.getByTestId('column-false').getByTestId('card')).toHaveCount(1);

		await expect(async () => {
			const s = await ok<{ schema: { views: { groupBy?: string }[] } }>(await me.get(`/api/pages/${dbId}`));
			expect(s.schema.views[0]?.groupBy).toBe('done');
		}).toPass();

		await reload(app);
		await expect(app.getByTestId('column-true').getByTestId('card')).toHaveCount(1);
	});

	test('gallery and list views render rows and open RowPeek', async ({ app }) => {
		const { dbId } = await createViewsDb();
		await go(app, `/p/${dbId}`);

		// Gallery
		await app.getByTestId('db-tab-vg').click();
		await expect(app.getByTestId('gallery-view')).toBeVisible();
		await expect(app.getByTestId('gallery-card')).toHaveCount(2);
		await app.getByTestId('gallery-card').first().getByTestId('open-row').click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await app.keyboard.press('Escape');

		// List
		await app.getByTestId('db-tab-vl').click();
		await expect(app.getByTestId('list-view')).toBeVisible();
		await expect(app.getByTestId('list-row')).toHaveCount(2);
		await app.getByTestId('list-row').first().getByTestId('open-row').click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
	});

	test('calendar view shows events on today, navigates months, and adds row on a day', async ({ app }) => {
		const { dbId, today } = await createViewsDb();
		await go(app, `/p/${dbId}`);

		await app.getByTestId('db-tab-vc').click();
		await expect(app.getByTestId('calendar-view')).toBeVisible();
		const dayCell = app.getByTestId(`cal-day-${today}`);
		await expect(dayCell.getByTestId('cal-event')).toHaveCount(2);

		// Add row on today
		await app.getByTestId(`cal-add-${today}`).click();
		await expect(dayCell.getByTestId('cal-event')).toHaveCount(3);
		await expect(async () => {
			expect(await rowsOf(dbId)).toHaveLength(3);
		}).toPass();

		// Navigate next & back to today
		const initialMonth = await app.getByTestId('cal-month-label').textContent();
		await app.getByTestId('cal-next').click();
		await expect(app.getByTestId('cal-month-label')).not.toHaveText(initialMonth!);
		await app.getByTestId('cal-today').click();
		await expect(app.getByTestId('cal-month-label')).toHaveText(initialMonth!);
	});
});

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode`, () => {
		test.use({ colorScheme });

		test('layout settings and gallery/calendar views are readable at 375px', async ({ app }) => {
			const { dbId } = await createViewsDb();
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, `/p/${dbId}`);

			await app.getByTestId('db-layout').click();
			await expectReadable(app, colorScheme, '[data-testid="db-layout-popover"]');
			await app.keyboard.press('Escape');

			await app.getByTestId('db-tab-vg').click();
			await expectTextReadable(app, colorScheme, '[data-testid="gallery-view"]', 2);

			await app.getByTestId('db-tab-vc').click();
			await expectTextReadable(app, colorScheme, '[data-testid="calendar-view"]', 2);
		});
	});
}
