import type { APIRequestContext } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';

let me: APIRequestContext;
let other: APIRequestContext;
const made: string[] = [];

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});
test.afterAll(async () => {
	for (const id of made) {
		await me.delete(`/api/pages/${id}`).catch(() => {});
		await me.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	await me.dispose();
	await other.dispose();
});

async function ok<T = unknown>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}

async function createDbWithRow(rowTitle = uniq('RowItem')) {
	const title = uniq('RowsDb');
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
	made.push(db.id);
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: {
				schema: {
					properties: [
						{ id: 'title', name: 'Name', type: 'title' },
						{ id: 'notes', name: 'Notes', type: 'text' },
						{ id: 'score', name: 'Score', type: 'number' }
					],
					views: [{ id: 'v1', type: 'table', name: 'Table' }]
				}
			}
		})
	);
	const row = await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: rowTitle, notes: 'initial', score: 10 } } }));
	return { dbId: db.id, rowId: row.id, rowTitle };
}

test.describe('row peek, detail page, and search deep-links', () => {
	test('peek edits title, icon, cover, form properties, and body; persists via ?row= deep link', async ({ app }) => {
		const { dbId, rowId, rowTitle } = await createDbWithRow();
		await go(app, `/p/${dbId}`);

		await app.getByTestId('open-row').first().click();
		const peek = app.getByTestId('db-row-peek');
		await expect(peek).toBeVisible();
		await expect(app).toHaveURL(new RegExp(`\\?row=${rowId}$`));

		// Icon
		await peek.getByTestId('db-row-icon-btn').click();
		await peek.locator('[data-emoji]').first().click();
		await expect(peek.getByTestId('db-row-icon')).toBeVisible();

		// Cover
		await peek.getByTestId('db-row-cover-btn').click();
		await peek.getByTestId('cover-preset-ocean').click();
		await expect(peek.getByTestId('db-row-cover')).toBeVisible();

		// Title + form property
		const updatedTitle = `${rowTitle} updated`;
		await peek.getByTestId('db-row-title').fill(updatedTitle);
		await peek.getByTestId('db-row-title').press('Tab');
		await peek.getByTestId('db-row-properties').getByLabel('Notes').fill('edited note');
		await peek.getByTestId('db-row-properties').getByLabel('Notes').press('Tab');

		// Body editor
		const bodyText = uniq('BodyNote');
		const tiptap = peek.locator('.tiptap');
		await expect(tiptap).toBeVisible();
		await tiptap.click();
		await tiptap.pressSequentially(bodyText);

		// Verify server persisted all fields
		await expect(async () => {
			const serverRow = await ok<{ icon: string | null; cover: string | null; props: Record<string, unknown>; content: unknown }>(
				await me.get(`/api/rows/${rowId}`)
			);
			expect(serverRow.icon).toBeTruthy();
			expect(serverRow.cover).toBe('ocean');
			expect(serverRow.props.title).toBe(updatedTitle);
			expect(serverRow.props.notes).toBe('edited note');
			expect(JSON.stringify(serverRow.content)).toContain(bodyText);
		}).toPass();

		// Reload on ?row=<id> deep link
		await reload(app);
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await expect(app.getByTestId('db-row-peek').getByTestId('db-row-title')).toHaveValue(updatedTitle);
		await expect(app.getByTestId('db-row-peek').locator('.tiptap')).toContainText(bodyText);

		// Escape closes peek and clears ?row=
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-row-peek')).toBeHidden();
		await expect(app).toHaveURL(new RegExp(`/p/${dbId}$`));
	});

	test('full-page row route /p/[id]/r/[rowId] works, persists, and enforces tenant isolation', async ({ app }) => {
		const { dbId, rowId } = await createDbWithRow();
		await go(app, `/p/${dbId}`);
		await app.getByTestId('open-row').first().click();
		await app.getByTestId('db-row-open-full').click();

		await expect(app).toHaveURL(new RegExp(`/p/${dbId}/r/${rowId}$`));
		const pageEl = app.getByTestId('db-row-page');
		await expect(pageEl).toBeVisible();

		const fullText = uniq('FullPageBody');
		const tiptap = pageEl.locator('.tiptap');
		await expect(tiptap).toBeVisible();
		await tiptap.click();
		await tiptap.pressSequentially(fullText);

		await expect(async () => {
			const serverRow = await ok<{ content: unknown }>(await me.get(`/api/rows/${rowId}`));
			expect(JSON.stringify(serverRow.content)).toContain(fullText);
		}).toPass();

		await reload(app);
		await expect(app.getByTestId('db-row-page').locator('.tiptap')).toContainText(fullText);

		// Tenant isolation: second user gets 404
		const otherRes = await other.get(`/p/${dbId}/r/${rowId}`);
		expect(otherRes.status()).toBe(404);

		// Back link returns to database
		await app.getByTestId('db-row-back').click();
		await expect(app).toHaveURL(new RegExp(`/p/${dbId}$`));
	});

	test('search row hits open /p/[id]?row=[rowId] with peek visible', async ({ app }) => {
		const uniqueRow = uniq('SearchableRow');
		const { dbId, rowId } = await createDbWithRow(uniqueRow);
		await go(app, `/p/${dbId}`);

		await app.keyboard.press('Control+k');
		const dialog = app.getByTestId('search-dialog');
		await expect(dialog).toBeVisible();
		await dialog.locator('input').fill(uniqueRow);
		await expect(dialog.getByTestId('search-hit').first()).toContainText(uniqueRow);
		await app.keyboard.press('Enter');

		await expect(app).toHaveURL(new RegExp(`/p/${dbId}\\?row=${rowId}$`));
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
	});
});

// ------------------------------------------------------------------------------------------------ helpers
type ServerRow = { id: string; icon: string | null; cover: string | null; props: Record<string, unknown>; content: unknown };
const rowOf = async (id: string) => ok<ServerRow>(await me.get(`/api/rows/${id}`));
const OPTIONS = [
	{ id: 'a', name: 'Alpha', color: 'blue' },
	{ id: 'b', name: 'Beta', color: 'red' }
];
const openRowUrl = (mode: 'peek' | 'page', dbId: string, rowId: string) => (mode === 'peek' ? `/p/${dbId}?row=${rowId}` : `/p/${dbId}/r/${rowId}`);
const rootOf = (app: import('@playwright/test').Page, mode: 'peek' | 'page') => app.getByTestId(mode === 'peek' ? 'db-row-peek' : 'db-row-page');

/** A database with one property of every type, and the given row titles. */
async function createAllTypesDb(titles: string[] = ['Subject', 'Other']) {
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title: uniq('AllTypes') } }));
	made.push(db.id);
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: {
				schema: {
					properties: [
						{ id: 'title', name: 'Name', type: 'title' },
						{ id: 'notes', name: 'Notes', type: 'text' },
						{ id: 'score', name: 'Score', type: 'number' },
						{ id: 'status', name: 'Status', type: 'select', options: OPTIONS },
						{ id: 'tags', name: 'Tags', type: 'multi_select', options: OPTIONS },
						{ id: 'due', name: 'Due', type: 'date' },
						{ id: 'done', name: 'Done', type: 'checkbox' },
						{ id: 'link', name: 'Link', type: 'url' },
						{ id: 'todo', name: 'Todo', type: 'checklist' },
						{ id: 'rel', name: 'Related', type: 'relation', config: { databaseId: db.id } },
						{ id: 'pics', name: 'Pics', type: 'media' },
						{ id: 'made', name: 'Made', type: 'created_time' },
						{ id: 'edited', name: 'Edited', type: 'last_edited_time' }
					],
					views: [{ id: 'v1', type: 'table', name: 'Table' }]
				}
			}
		})
	);
	const ids: string[] = [];
	for (const t of titles) ids.push((await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props: { title: t } } }))).id);
	return { dbId: db.id, ids };
}

test.describe('every property type is editable in the peek and on the full page', () => {
	for (const mode of ['peek', 'page'] as const) {
		test(`all 13 property types, ${mode}`, async ({ app }) => {
			const { dbId, ids } = await createAllTypesDb();
			await go(app, openRowUrl(mode, dbId, ids[0]!));
			const root = rootOf(app, mode);
			const form = root.getByTestId('db-row-properties');
			await expect(form).toBeVisible();
			await expect(form.getByTestId('cell-notes')).toBeVisible();

			// text: several lines
			await form.getByTestId('cell-notes').fill('first line\nsecond line');
			await form.getByTestId('cell-notes').press('Tab');
			// number
			await form.getByTestId('cell-score').fill('12.5');
			await form.getByTestId('cell-score').press('Tab');
			// select: pick, then create on type
			await form.getByTestId('cell-status').selectOption({ label: 'Alpha' });
			await form.getByTestId('cell-status-new').click();
			await app.getByTestId('db-option-input').fill('Gamma');
			await app.getByTestId('db-option-input').press('Enter');
			await expect(form.getByTestId('cell-status').locator('option:checked')).toHaveText('Gamma');
			// multi-select
			await form.getByLabel('Add Tags').selectOption({ label: 'Beta' });
			await expect(form.getByTestId('cell-tags')).toContainText('Beta');
			// date with a time
			await form.getByTestId('cell-due').click();
			const pop = form.getByTestId('db-date-popover');
			await pop.getByTestId('db-date-start').fill('2026-07-04');
			await pop.getByTestId('db-date-toggle-time').check();
			await pop.getByTestId('db-date-start-time').fill('08:05');
			await pop.getByRole('button', { name: 'Done' }).click();
			// checkbox
			await form.getByTestId('cell-done').check();
			// url (a script URL is stored as typed but never becomes a link)
			await form.getByTestId('cell-link').fill('javascript:alert(1)');
			await form.getByTestId('cell-link').press('Tab');
			await expect(form.getByTestId('cell-link-link')).toHaveCount(0);
			await form.getByTestId('cell-link').fill('https://example.com');
			await form.getByTestId('cell-link').press('Tab');
			await expect(form.getByTestId('cell-link-link')).toHaveAttribute('rel', 'noopener noreferrer nofollow');
			// checklist (inline in the form)
			await form.getByTestId('db-checklist-input').fill('Do it');
			await form.getByTestId('db-checklist-input').press('Enter');
			await form.getByLabel('Toggle Do it').check();
			// relation
			await form.getByTestId('cell-rel').click();
			await form.getByTestId('db-relation-popover').getByLabel('Other').check();
			await app.keyboard.press('Escape');
			// media
			await form.getByTestId('cell-pics').locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG_1PX });
			await expect(form.getByTestId('cell-pics').locator('img')).toHaveCount(1);
			// computed times cannot be edited
			for (const id of ['cell-made', 'cell-edited']) {
				await expect(form.getByTestId(id)).toHaveText(/\d/);
				expect(await form.getByTestId(id).evaluate((el) => el.tagName)).toBe('SPAN');
			}

			await expect(async () => {
				const r = await rowOf(ids[0]!);
				const options = (await ok<{ schema: { properties: { id: string; options?: { id: string; name: string }[] }[] } }>(await me.get(`/api/pages/${dbId}`))).schema.properties.find((p) => p.id === 'status')!.options ?? [];
				expect(r.props.notes).toBe('first line\nsecond line');
				expect(r.props.score).toBe(12.5);
				expect(r.props.status).toBe(options.find((o) => o.name === 'Gamma')?.id);
				expect(r.props.tags).toEqual(['b']);
				expect(r.props.due).toBe('2026-07-04T08:05');
				expect(r.props.done).toBe(true);
				expect(r.props.link).toBe('https://example.com');
				expect(r.props.todo).toMatchObject([{ text: 'Do it', done: true }]);
				expect(r.props.rel).toEqual([ids[1]]);
				expect((r.props.pics as string[])[0]).toMatch(/^file:/);
			}).toPass();

			// and it is all still there after a reload
			await reload(app);
			const again = rootOf(app, mode).getByTestId('db-row-properties');
			await expect(again.getByTestId('cell-notes')).toHaveValue('first line\nsecond line');
			await expect(again.getByTestId('cell-score')).toHaveValue('12.5');
			await expect(again.getByTestId('cell-status').locator('option:checked')).toHaveText('Gamma');
			await expect(again.getByTestId('cell-done')).toBeChecked();
			await expect(again.getByTestId('cell-rel')).toContainText('Other');
			await expect(again.getByTestId('cell-pics').locator('img')).toHaveCount(1);
		});
	}
});

test.describe('icon and cover', () => {
	for (const mode of ['peek', 'page'] as const) {
		test(`set, replace, upload and remove the icon and the cover in the ${mode}`, async ({ app }) => {
			const { dbId, rowId } = await createDbWithRow();
			await go(app, openRowUrl(mode, dbId, rowId));
			const root = rootOf(app, mode);

			// icon: pick an emoji, replace it, remove it
			await root.getByTestId('db-row-icon-btn').click();
			await root.locator('[data-emoji]').first().click();
			await expect(root.getByTestId('db-row-icon')).toBeVisible();
			await expect.poll(async () => (await rowOf(rowId)).icon).toBeTruthy();
			const first = (await rowOf(rowId)).icon;
			await root.getByTestId('db-row-icon-btn').click();
			await root.getByTestId('random-icon').click();
			await expect.poll(async () => (await rowOf(rowId)).icon).not.toBe(first);
			await root.getByTestId('db-row-icon-btn').click();
			await root.getByTestId('remove-icon').click();
			await expect(root.getByTestId('db-row-icon')).toHaveCount(0);
			await expect.poll(async () => (await rowOf(rowId)).icon).toBeNull();

			// cover: a preset, then an uploaded image, then none
			await root.getByTestId('db-row-cover-btn').click();
			await root.getByTestId('cover-preset-sunset').click();
			await expect(root.getByTestId('db-row-cover')).toBeVisible();
			await expect.poll(async () => (await rowOf(rowId)).cover).toBe('sunset');
			await root.getByTestId('db-row-cover-btn').click();
			await root.getByTestId('cover-upload').click();
			await root.locator('input[type=file]').first().setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1PX });
			await expect.poll(async () => (await rowOf(rowId)).cover).toMatch(/^file:/);
			await expect(root.locator('img[data-testid="db-row-cover"]')).toBeVisible();
			await reload(app);
			await expect(rootOf(app, mode).locator('img[data-testid="db-row-cover"]')).toBeVisible();
			await rootOf(app, mode).getByTestId('db-row-cover-btn').click();
			await rootOf(app, mode).getByTestId('cover-remove').click();
			await expect(rootOf(app, mode).getByTestId('db-row-cover')).toHaveCount(0);
			await expect.poll(async () => (await rowOf(rowId)).cover).toBeNull();
		});
	}
});

test.describe('moving between rows, closing, and going back', () => {
	test('previous / next in the peek and on the full page follow the order of the table', async ({ app }) => {
		const { dbId, ids } = await createAllTypesDb(['First', 'Second', 'Third']);
		await go(app, `/p/${dbId}?row=${ids[1]}`);
		const peek = app.getByTestId('db-row-peek');
		await expect(peek.getByTestId('db-row-title')).toHaveValue('Second');
		await peek.getByTestId('db-row-prev').click();
		await expect(app).toHaveURL(new RegExp(`\\?row=${ids[0]}$`));
		await expect(peek.getByTestId('db-row-title')).toHaveValue('First');
		await expect(peek.getByTestId('db-row-prev')).toBeDisabled();
		await peek.getByTestId('db-row-next').click();
		await peek.getByTestId('db-row-next').click();
		await expect(peek.getByTestId('db-row-title')).toHaveValue('Third');
		await expect(peek.getByTestId('db-row-next')).toBeDisabled();

		// a body typed in one row is not shown in the next one, and is kept
		const text = uniq('Body');
		await peek.locator('.tiptap').click();
		await peek.locator('.tiptap').pressSequentially(text);
		await peek.getByTestId('db-row-prev').click();
		await expect(peek.getByTestId('db-row-title')).toHaveValue('Second');
		await expect(peek.locator('.tiptap')).not.toContainText(text);
		await expect.poll(async () => JSON.stringify((await rowOf(ids[2]!)).content)).toContain(text);

		// full page
		await go(app, `/p/${dbId}/r/${ids[0]}`);
		await app.getByTestId('db-row-next').click();
		await expect(app).toHaveURL(new RegExp(`/r/${ids[1]}$`));
		await expect(app.getByTestId('db-row-title')).toHaveValue('Second');
		await app.getByTestId('db-row-next').click();
		await expect(app.getByTestId('db-row-title')).toHaveValue('Third');
		await expect(app.getByTestId('db-row-next')).toBeDisabled();
	});

	test('Esc closes the peek and the focus goes back to the row that was opened; the full page back link and the browser back button return to the table', async ({ app }) => {
		const { dbId, ids } = await createAllTypesDb(['First', 'Second']);
		await go(app, `/p/${dbId}`);
		const opener = app.getByTestId('row').nth(1).getByTestId('open-row');
		await opener.click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('db-row-peek')).toBeHidden();
		await expect(app).toHaveURL(new RegExp(`/p/${dbId}$`));
		await expect(opener).toBeFocused();

		// the close button does the same
		await opener.click();
		await app.getByTestId('db-row-peek-close').click();
		await expect(app.getByTestId('db-row-peek')).toBeHidden();
		await expect(opener).toBeFocused();

		// peek -> full page -> browser back -> the peek again -> back link of the full page
		await opener.click();
		await app.getByTestId('db-row-open-full').click();
		await expect(app).toHaveURL(new RegExp(`/p/${dbId}/r/${ids[1]}$`));
		await app.goBack();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await expect(app.getByTestId('db-row-peek').getByTestId('db-row-title')).toHaveValue('Second');
		await app.getByTestId('db-row-open-full').click();
		await app.getByTestId('db-row-back').click();
		await expect(app).toHaveURL(new RegExp(`/p/${dbId}$`));
		await expect(app.getByTestId('row')).toHaveCount(2);
	});

	test('duplicate and delete from the peek', async ({ app }) => {
		const { dbId, ids } = await createAllTypesDb(['Original']);
		await ok(await me.patch(`/api/rows/${ids[0]}`, { data: { props: { notes: 'keep me', score: 3 }, icon: '🚀', cover: 'ocean' } }));
		await go(app, `/p/${dbId}?row=${ids[0]}`);
		const peek = app.getByTestId('db-row-peek');
		await peek.getByTestId('db-row-duplicate').click();
		await expect(app).not.toHaveURL(new RegExp(`\\?row=${ids[0]}$`));
		await expect.poll(async () => (await ok<ServerRow[]>(await me.get(`/api/pages/${dbId}/rows`))).length).toBe(2);
		const copy = (await ok<ServerRow[]>(await me.get(`/api/pages/${dbId}/rows`))).find((r) => r.id !== ids[0])!;
		expect(copy.props).toMatchObject({ notes: 'keep me', score: 3 });
		expect([copy.icon, copy.cover]).toEqual(['🚀', 'ocean']);
		await expect(peek.getByTestId('db-row-title')).toHaveValue(/Original/);

		await peek.getByTestId('db-row-delete').click();
		await expect(peek).toBeHidden();
		await expect.poll(async () => (await ok<ServerRow[]>(await me.get(`/api/pages/${dbId}/rows`))).map((r) => r.id)).toEqual([ids[0]]);
		await expect(app.getByTestId('row')).toHaveCount(1);
	});
});

test.describe('a locked database', () => {
	for (const mode of ['peek', 'page'] as const) {
		test(`the row is read only in the ${mode}: no editors, no actions, and the server refuses writes`, async ({ app }) => {
			const { dbId, ids } = await createAllTypesDb(['Frozen']);
			await ok(await me.patch(`/api/rows/${ids[0]}`, { data: { props: { notes: 'cannot change', done: true, status: 'a' }, icon: '🔒' } }));
			await ok(await me.put(`/api/pages/${dbId}/settings`, { data: { locked: true } }));
			await go(app, openRowUrl(mode, dbId, ids[0]!));
			const root = rootOf(app, mode);
			await expect(root.getByTestId('db-row-title')).toHaveValue('Frozen');
			await expect(root.getByTestId('db-row-title')).toHaveJSProperty('readOnly', true);
			await expect(root.getByTestId('db-row-icon-btn')).toHaveCount(0);
			await expect(root.getByTestId('db-row-cover-btn')).toHaveCount(0);
			await expect(root.getByTestId('db-row-duplicate')).toHaveCount(0);
			await expect(root.getByTestId('db-row-delete')).toHaveCount(0);
			const form = root.getByTestId('db-row-properties');
			await expect(form.getByTestId('cell-notes')).toHaveJSProperty('readOnly', true);
			await expect(form.getByTestId('cell-score')).toHaveJSProperty('readOnly', true);
			await expect(form.getByTestId('cell-status')).toBeDisabled();
			await expect(form.getByTestId('cell-done')).toBeDisabled();
			await expect(form.getByTestId('cell-due')).toBeDisabled();
			await expect(form.getByTestId('cell-rel')).toBeDisabled();
			await expect(form.getByTestId('cell-status-new')).toHaveCount(0);
			await expect(form.getByTestId('db-media-upload')).toHaveCount(0);
			await expect(root.locator('.tiptap')).toHaveAttribute('contenteditable', 'false');

			// typing goes nowhere and the server says no
			await form.getByTestId('cell-notes').click({ force: true });
			await app.keyboard.type('hacked');
			await expect(form.getByTestId('cell-notes')).toHaveValue('cannot change');
			const res = await me.patch(`/api/rows/${ids[0]}`, { data: { props: { notes: 'x' } } });
			expect(res.status()).toBe(423);
			expect((await rowOf(ids[0]!)).props.notes).toBe('cannot change');

			await ok(await me.put(`/api/pages/${dbId}/settings`, { data: { locked: false } }));
		});
	}
});

test.describe('another tenant', () => {
	test('cannot read, write, delete, duplicate or deep-link a row, and the row page of a row in a different database is a 404', async ({ app }) => {
		const { dbId, ids } = await createAllTypesDb(['Secret ' + uniq('s')]);
		const secret = (await rowOf(ids[0]!)).props.title as string;
		const { dbId: otherDbId } = await createAllTypesDb(['Elsewhere']);

		expect((await other.get(`/api/rows/${ids[0]}`)).status()).toBe(404);
		expect((await other.patch(`/api/rows/${ids[0]}`, { data: { props: { title: 'pwned' } } })).status()).toBe(404);
		expect((await other.post(`/api/rows/${ids[0]}/duplicate`)).status()).toBe(404);
		expect((await other.delete(`/api/rows/${ids[0]}`)).status()).toBe(404);
		expect((await other.get(`/api/pages/${dbId}/rows`)).status()).toBe(404);
		expect((await other.post(`/api/pages/${dbId}/rows`, { data: { props: { title: 'x' } } })).status()).toBe(404);
		expect((await other.get(`/p/${dbId}/r/${ids[0]}`)).status()).toBe(404);
		expect((await other.get(`/p/${dbId}`)).status()).toBe(404);
		expect((await rowOf(ids[0]!)).props.title).toBe(secret);
		// my own row through the wrong database, and ids that are not ids
		expect((await me.get(`/p/${otherDbId}/r/${ids[0]}`)).status()).toBe(404);
		expect((await me.get(`/p/${dbId}/r/not-a-uuid`)).status()).toBe(404);
		expect((await me.get(`/p/${dbId}/r/${crypto.randomUUID()}`)).status()).toBe(404);

		// an id of someone else's row in the address of my own database opens nothing and shows nothing of theirs
		const theirs = await ok<{ id: string }>(await other.post('/api/pages', { data: { kind: 'database', title: uniq('Theirs') } }));
		const theirRow = await ok<{ id: string }>(await other.post(`/api/pages/${theirs.id}/rows`, { data: { props: { title: 'THEIR-PRIVATE-TITLE' } } }));
		try {
			await go(app, `/p/${dbId}?row=${theirRow.id}`);
			await expect(app.getByTestId('db-row-missing')).toBeVisible();
			await expect(app.locator('body')).not.toContainText('THEIR-PRIVATE-TITLE');
		} finally {
			await other.delete(`/api/pages/${theirs.id}`).catch(() => {});
			await other.delete(`/api/pages/${theirs.id}?permanent=1`).catch(() => {});
		}
	});
});

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode`, () => {
		test.use({ colorScheme });

		test('row peek is readable and usable at 375px', async ({ app }) => {
			const { dbId, rowId } = await createDbWithRow();
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, `/p/${dbId}?row=${rowId}`);

			const peek = app.getByTestId('db-row-peek');
			await expect(peek).toBeVisible();
			await expectReadable(app, colorScheme);
			await expectTextReadable(app, colorScheme, '[data-testid="db-row-peek"]', 3);
		});
	});
}
