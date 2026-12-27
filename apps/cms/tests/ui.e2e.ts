import type { Page } from '@playwright/test';
import { expect, go, reload, test } from './fixtures';
import { INTRUDER, ME, PASSWORD, PNG_1PX, uniq } from './helpers';

const UUID = /\/p\/([0-9a-f-]{36})$/;

async function newDoc(page: Page) {
	await go(page, '/');
	await page.getByTestId('new-page').first().click();
	await expect(page).toHaveURL(UUID);
	return page.url().match(UUID)![1]!;
}

/** Wait until the server (not just the UI) holds the expected state. */
async function serverHas<T>(page: Page, path: string, pick: (json: any) => T, expected: (v: T) => boolean) {
	let last: unknown;
	await expect
		.poll(
			async () => {
				last = pick(await (await page.request.get(path)).json());
				return expected(last as T);
			},
			{ timeout: 10_000, message: `server state at ${path}` }
		)
		.toBe(true)
		.catch((e) => {
			throw new Error(`${e.message}\nlast seen: ${JSON.stringify(last)}`);
		});
}

test.describe('sign in / out', () => {
	test('dev form signs in, shows the shell, signs out, and protects routes', async ({ page }) => {
		await page.goto('/');
		await expect(page).toHaveURL(/\/login/);
		await expect(page.getByTestId('google-signin')).toBeEnabled(); // enabled once hydrated
		await page.getByPlaceholder('email').fill(ME);
		await page.getByPlaceholder('password (12+ chars)').fill(PASSWORD);
		await page.getByRole('button', { name: 'Dev sign in' }).click();
		await expect(page).toHaveURL(/localhost:5173\/$/);
		await expect(page.getByTestId('greeting')).toBeVisible();
		await expect(page.getByTestId('app-name')).toHaveText('Flow');
		await page.locator('html[data-hydrated]').waitFor(); // the server-rendered button has no handler until then

		await page.getByTestId('sign-out').click();
		await expect(page).toHaveURL(/\/login/);
		await page.goto('/trash');
		await expect(page).toHaveURL(/\/login/);
	});

	test('an email that is not on the allow-list cannot get in', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByTestId('google-signin')).toBeEnabled();
		await page.getByPlaceholder('email').fill(INTRUDER);
		await page.getByPlaceholder('password (12+ chars)').fill(PASSWORD);
		await page.getByRole('button', { name: 'Dev sign in' }).click();
		await expect(page.locator('[data-testid=dev-login] p.text-red-600')).toBeVisible();
		await expect(page).toHaveURL(/\/login/);
		await page.goto('/');
		await expect(page).toHaveURL(/\/login/);
	});

	test('the local login page shows the real password and one-click accounts', async ({ page }) => {
		await go(page, '/login');
		await expect(page.getByTestId('dev-password')).toHaveText(PASSWORD);
		await expect(page.getByTestId('dev-as')).toHaveText([`Sign in as ${ME}`, /Sign in as other@example\.test/]);
		await page.getByTestId('dev-as').first().click(); // works whether or not the account already exists
		await expect(page).toHaveURL(/localhost:5173\/$/);
		await expect(page.getByTestId('greeting')).toBeVisible();
	});

	test('a wrong password for an existing account says so instead of "user already exists"', async ({ page }) => {
		await go(page, '/login');
		await page.getByTestId('dev-as').first().click(); // make sure ME exists
		await expect(page.getByTestId('greeting')).toBeVisible();
		await page.context().clearCookies();
		await go(page, '/login');
		await page.getByPlaceholder('email').fill(ME);
		await page.getByPlaceholder('password (12+ chars)').fill('not-the-right-password');
		await page.getByRole('button', { name: 'Dev sign in' }).click();
		const alert = page.locator('[data-testid=dev-login] p.text-red-600');
		await expect(alert).toContainText('different password');
		await expect(alert).not.toContainText('User already exists');
		await expect(page).toHaveURL(/\/login/);
	});

	test('the login page never leaks the app brand of any other product', async ({ page }) => {
		await page.goto('/login');
		const html = (await page.content()).toLowerCase();
		expect(html).not.toContain('appflowy');
	});
});

test.describe('notes', () => {
	test('write, format, check off tasks, and it persists across reload', async ({ app }) => {
		const id = await newDoc(app);
		const title = uniq('Notes');
		await app.getByTestId('title').fill(title);
		await app.getByTestId('title').press('Enter'); // jumps into the editor
		const editor = app.locator('.tiptap');
		await expect(editor).toBeFocused();

		await app.keyboard.type('# Plan');
		await app.keyboard.press('Enter');
		await app.keyboard.press('Control+b');
		await app.keyboard.type('strong');
		await app.keyboard.press('Control+b');
		await app.keyboard.type(' words');
		await app.keyboard.press('Enter');
		await app.keyboard.type('[ ] buy milk');
		await app.keyboard.press('Enter');
		await app.keyboard.type('ship it');

		await expect(editor.locator('h1')).toHaveText('Plan');
		await expect(editor.locator('strong')).toHaveText('strong');
		await expect(editor.locator('ul[data-type="taskList"] li')).toHaveCount(2);
		await editor.locator('ul[data-type="taskList"] li input[type="checkbox"]').first().check();

		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		await serverHas(app, `/api/pages/${id}`, (j) => JSON.stringify(j.content), (s) => s.includes('"checked":true') && s.includes('buy milk'));

		await reload(app);
		await expect(app.getByTestId('title')).toHaveValue(title);
		await expect(app.locator('.tiptap h1')).toHaveText('Plan');
		await expect(app.locator('.tiptap strong')).toHaveText('strong');
		await expect(app.locator('.tiptap ul[data-type="taskList"] li').first().locator('input')).toBeChecked();
		await expect(app.locator('.tiptap ul[data-type="taskList"] li').nth(1).locator('input')).not.toBeChecked();
		// The sidebar picked up the new title live.
		await expect(app.getByTestId('tree-item').filter({ hasText: title })).toHaveCount(1);
	});

	test('navigating away right after typing does not lose the edit', async ({ app }) => {
		const id = await newDoc(app);
		await app.getByTestId('title').press('Enter');
		await expect(app.locator('.tiptap')).toBeFocused(); // focus moves on the next animation frame
		await app.keyboard.type('typed and left immediately');
		await app.getByTestId('app-name').click(); // leaves before the debounce fires
		await expect(app).toHaveURL(/localhost:5173\/$/);
		await serverHas(app, `/api/pages/${id}`, (j) => JSON.stringify(j.content), (s) => s.includes('typed and left immediately'));
	});

	test('toolbar: list, quote and code block render', async ({ app }) => {
		await newDoc(app);
		await app.getByTestId('title').press('Enter');
		await app.keyboard.type('item one');
		await app.getByRole('button', { name: '• List', exact: true }).click();
		await expect(app.locator('.tiptap ul li')).toHaveCount(1);
		await expect(app.locator('.tiptap')).toBeFocused(); // toolbar re-focuses the editor on the next frame
		await app.keyboard.press('Enter');
		await app.keyboard.press('Enter'); // leaves the list
		await app.keyboard.type('quoted');
		await app.getByTitle('Quote').click();
		await expect(app.locator('.tiptap blockquote')).toContainText('quoted');
	});

	test('rejects javascript: links', async ({ app }) => {
		await newDoc(app);
		await app.getByTestId('title').press('Enter');
		await app.keyboard.type('click me');
		await app.keyboard.press('Control+a');
		await app.getByTitle('Link', { exact: true }).click(); // opens the in-app link popover (no browser prompt any more)
		await app.getByTestId('link-url').fill('javascript:alert(1)');
		await app.getByTestId('link-apply').click();
		await expect(app.getByTestId('link-error')).toContainText('Only http(s) and mailto');
		await expect(app.locator('.tiptap a')).toHaveCount(0);
	});

	test('icon, favorite and cover', async ({ app }) => {
		const id = await newDoc(app);
		const title = uniq('Deco');
		await app.getByTestId('title').fill(title);

		await app.getByTestId('icon-button').click();
		await app.getByRole('menu').getByRole('button', { name: '🚀' }).click();
		await expect(app.getByTestId('icon-button')).toHaveText('🚀');
		await expect(app.getByTestId('tree-item').filter({ hasText: title })).toContainText('🚀');

		await app.getByTestId('favorite').click();
		await expect(app.getByTestId('favorite')).toHaveText('★ Favorited');
		await expect(app.getByRole('navigation').getByText('Favorites')).toBeVisible();

		await app.getByTestId('cover-input').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1PX });
		const cover = app.getByTestId('cover');
		await expect(cover).toBeVisible();
		await expect(cover).toHaveAttribute('src', /^\/api\/files\/[\w-]+\/[0-9a-f-]{36}$/);
		await expect.poll(() => cover.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1);

		await serverHas(app, `/api/pages/${id}`, (j) => [j.icon, j.favorite, !!j.cover_key, j.title], (v) => v.join() === `🚀,true,true,${title}`);
		await reload(app);
		await expect(app.getByTestId('icon-button')).toHaveText('🚀');
		await expect(app.getByTestId('favorite')).toHaveText('★ Favorited');
		await expect(app.getByTestId('cover')).toBeVisible();

		await app.getByTestId('cover').hover();
		await app.getByRole('button', { name: 'Remove cover' }).click();
		await expect(app.getByTestId('cover')).toHaveCount(0);
	});
});

test.describe('images (R2)', () => {
	test('upload via toolbar, paste from clipboard, both persist', async ({ app }) => {
		const id = await newDoc(app);
		await app.getByTestId('title').press('Enter');
		await app.getByTestId('image-input').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: PNG_1PX });
		const imgs = app.locator('.tiptap img');
		await expect(imgs).toHaveCount(1);
		await expect(imgs.first()).toHaveAttribute('src', /^\/api\/files\/[\w-]+\/[0-9a-f-]{36}$/);

		// Paste an image file the way a browser does after "copy image".
		await app.locator('.tiptap').click();
		await app.evaluate(async (b64) => {
			const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
			const dt = new DataTransfer();
			dt.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }));
			document.querySelector('.tiptap')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
		}, PNG_1PX.toString('base64'));
		await expect(imgs).toHaveCount(2);

		// Both really load from R2 through the authenticated route.
		for (const i of [0, 1]) await expect.poll(() => imgs.nth(i).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1);
		await expect(app.getByTestId('save-state')).toHaveText('Saved', { timeout: 10_000 });
		await serverHas(app, `/api/pages/${id}`, (j) => (JSON.stringify(j.content).match(/\/api\/files\//g) ?? []).length, (n) => n === 2);

		await reload(app);
		await expect(app.locator('.tiptap img')).toHaveCount(2);
		await expect.poll(() => app.locator('.tiptap img').first().evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
	});

	test('an SVG is refused with a visible error and nothing is inserted', async ({ app }) => {
		await newDoc(app);
		await app.getByTestId('title').press('Enter');
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
		await app.getByTestId('image-input').setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: svg });
		await expect(app.getByTestId('error')).toBeVisible();
		await expect(app.locator('.tiptap img')).toHaveCount(0);
	});
});

test.describe('page tree & trash', () => {
	test('nest a page, trash it, restore it, then delete forever', async ({ app }) => {
		await newDoc(app);
		const parent = uniq('Parent');
		await app.getByTestId('title').fill(parent);
		await expect(app.getByTestId('tree-item').filter({ hasText: parent })).toHaveCount(1);

		// Add a child from the sidebar.
		const parentRow = app.getByTestId('tree-item').filter({ hasText: parent });
		const parentUrl = app.url();
		await parentRow.hover();
		await parentRow.getByRole('button', { name: 'Add a page inside' }).click();
		await expect(app).not.toHaveURL(parentUrl); // now on the new child page
		await expect(app).toHaveURL(UUID);
		const child = uniq('Child');
		await app.getByTestId('title').fill(child);
		const childRow = app.getByTestId('tree-item').filter({ hasText: child });
		await expect(childRow).toHaveCount(1);
		// Indented one level under its parent.
		const pad = (el: Element) => parseInt((el as HTMLElement).style.paddingLeft);
		expect(await childRow.evaluate(pad)).toBeGreaterThan(await parentRow.evaluate(pad));

		// Trash the child from the page header, find it in /trash, restore it.
		await expect(app.getByTestId('save-state')).toHaveText('Saved');
		await app.getByTestId('trash').click();
		await expect(app).toHaveURL(/localhost:5173\/$/);
		await expect(app.getByTestId('tree-item').filter({ hasText: child })).toHaveCount(0);
		await app.getByTestId('trash-link').click();
		const row = app.getByTestId('trash-list').getByRole('listitem').filter({ hasText: child });
		await expect(row).toHaveCount(1);
		await row.getByTestId('restore').click();
		await expect(row).toHaveCount(0);
		await expect(app.getByTestId('tree-item').filter({ hasText: child })).toHaveCount(1);

		// Trash the parent from the sidebar: the subtree goes with it; delete forever from the trash.
		const p = app.getByTestId('tree-item').filter({ hasText: parent }).first();
		await p.hover();
		await p.getByRole('button', { name: 'Move to trash' }).click();
		await expect(app.getByTestId('tree-item').filter({ hasText: parent })).toHaveCount(0);
		await app.getByTestId('trash-link').click();
		const prow = app.getByTestId('trash-list').getByRole('listitem').filter({ hasText: parent });
		await expect(prow).toHaveCount(1);
		await prow.getByRole('button', { name: 'Delete forever' }).click();
		await app.getByTestId('trash-dialog-confirm').click(); // the in-app confirmation (no native confirm())
		await expect(prow).toHaveCount(0);
	});

	test('a trashed page opens read-only with a restore banner', async ({ app }) => {
		const id = await newDoc(app);
		await app.getByTestId('title').fill(uniq('Gone'));
		await expect(app.getByTestId('save-state')).toHaveText('Saved');
		await app.getByTestId('trash').click();
		await expect(app).toHaveURL(/localhost:5173\/$/); // the DELETE has finished once the app navigates home
		await go(app, `/p/${id}`);
		await expect(app.getByTestId('trashed-banner')).toBeVisible();
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', true);
		await app.getByTestId('trashed-banner').getByRole('button', { name: 'Restore' }).click();
		await expect(app.getByTestId('trashed-banner')).toHaveCount(0);
		await expect(app.getByTestId('title')).toHaveJSProperty('readOnly', false);
	});
});

test.describe('databases', () => {
	async function newDb(page: Page) {
		await go(page, '/');
		await page.getByTestId('new-database').first().click();
		await expect(page).toHaveURL(UUID);
		await expect(page.getByTestId('table-view')).toBeVisible();
		return page.url().match(UUID)![1]!;
	}

	test('table: add rows, edit cells, status, and it persists', async ({ app }) => {
		const id = await newDb(app);
		await app.getByTestId('title').fill(uniq('Tasks'));
		await expect(app.getByText('No rows yet.')).toBeVisible();

		await app.getByTestId('add-row').click();
		const row = app.getByTestId('row').first();
		await expect(row).toBeVisible();
		await row.getByLabel('Name', { exact: true }).fill('Write docs');
		await row.getByLabel('Name', { exact: true }).blur();
		await row.getByLabel('Status', { exact: true }).selectOption({ label: 'In progress' });
		await row.getByLabel('Due', { exact: true }).click();
		await app.getByTestId('db-date-start').fill('2026-12-31');
		await app.keyboard.press('Escape');

		await serverHas(app, `/api/pages/${id}/rows`, (j) => JSON.stringify(j), (s) => s.includes('Write docs') && s.includes('2026-12-31'));
		await reload(app);
		const again = app.getByTestId('row').first();
		await expect(again.getByLabel('Name', { exact: true })).toHaveValue('Write docs');
		await expect(again.getByLabel('Status', { exact: true })).toHaveValue(/.+/);
		await expect(again.getByLabel('Status', { exact: true }).locator('option:checked')).toHaveText('In progress');
		await expect(again.getByLabel('Due', { exact: true })).toContainText('Dec 31, 2026');

		await again.hover();
		await again.getByTestId('delete-row').click();
		await expect(app.getByTestId('row')).toHaveCount(0);
		await serverHas(app, `/api/pages/${id}/rows`, (j) => j.length, (n) => n === 0);
	});

	test('board: cards sit in their status column and drag between columns', async ({ app }) => {
		const id = await newDb(app);
		await app.getByTestId('add-row').click();
		const first = app.getByTestId('row').first();
		await first.getByLabel('Name', { exact: true }).fill('Ship it');
		await first.getByLabel('Name', { exact: true }).blur();
		await first.getByLabel('Status', { exact: true }).selectOption({ label: 'To do' });

		await app.getByTestId('view-board').click();
		const col = (name: string) => app.getByRole('region', { name, exact: true });
		await expect(col('To do').getByTestId('card')).toHaveCount(1);
		await expect(col('Done').getByTestId('card')).toHaveCount(0);

		await col('To do').getByTestId('card').dragTo(col('Done'), { sourcePosition: { x: 4, y: 4 } });
		await expect(col('Done').getByTestId('card')).toHaveCount(1);
		await expect(col('To do').getByTestId('card')).toHaveCount(0);

		// New card straight into a column, and the "move" dropdown (keyboard / touch alternative to dragging).
		await col('In progress').getByRole('button', { name: /＋ New/ }).click();
		await expect(col('In progress').getByTestId('card')).toHaveCount(1);
		await col('In progress').getByLabel('Card title').fill('Review');
		await col('In progress').getByLabel('Card title').blur();
		await col('In progress').getByLabel('Move card').selectOption({ label: 'Done' });
		await expect(col('Done').getByTestId('card')).toHaveCount(2);

		await serverHas(app, `/api/pages/${id}/rows`, (j) => j.map((r: any) => Object.values(r.props).length), (v) => v.length === 2 && v.every((n: number) => n >= 2));
		await reload(app);
		await app.getByTestId('view-board').click();
		await expect(col('Done').getByTestId('card')).toHaveCount(2);
	});

	test('add a number property and a select property with options', async ({ app }) => {
		const id = await newDb(app);
		await app.getByTestId('add-row').click();

		await app.getByTestId('add-property').click();
		await app.getByTestId('new-property-name').fill('Estimate');
		await app.getByTestId('new-property-type').selectOption('number');
		await app.getByTestId('create-property').click();
		const row = app.getByTestId('row').first();
		await row.getByLabel('Estimate', { exact: true }).fill('5');
		await row.getByLabel('Estimate', { exact: true }).blur();

		await app.getByTestId('add-property').click();
		await app.getByTestId('new-property-name').fill('Priority');
		await app.getByTestId('new-property-type').selectOption('select');
		await app.getByTestId('create-property').click();
		await expect(app.getByTestId('options-editor')).toBeVisible();
		await app.getByTestId('add-option').click();
		await app.getByTestId('options-editor').getByLabel('Option name').first().fill('Urgent');
		await app.getByTestId('options-editor').getByLabel('Option name').first().blur();
		await row.getByLabel('Priority', { exact: true }).selectOption({ label: 'Urgent' });

		await expect(app.getByTestId('db-error')).toHaveCount(0);
		await serverHas(app, `/api/pages/${id}/rows`, (j) => JSON.stringify(j[0]?.props), (p) => p.includes('5') && p.split(':').length === 3);
		await reload(app);
		const again = app.getByTestId('row').first();
		await expect(again.getByLabel('Estimate', { exact: true })).toHaveValue('5');
		await expect(again.getByLabel('Priority', { exact: true }).locator('option:checked')).toHaveText('Urgent');
	});
});

test.describe('search', () => {
	const post = async (page: Page, url: string, data: object) => {
		const r = await page.request.post(url, { data });
		expect(r.status(), await r.text()).toBe(201);
		return r.json();
	};
	const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

	test('Ctrl+K opens the box focused, lists recent pages, Esc closes and restores focus', async ({ app }) => {
		const recent = await post(app, '/api/pages', { kind: 'doc', title: uniq('Recent') });
		await go(app, '/');
		await expect(app.getByTestId('search-dialog')).toHaveCount(0);
		await app.keyboard.press('Control+k');
		await expect(app.getByTestId('search-dialog')).toBeVisible();
		await expect(app.getByTestId('search-input')).toBeFocused();
		await expect(app.getByTestId('search-hit').first()).toBeVisible(); // "Recent" list with nothing typed
		await expect(app.getByRole('option', { name: new RegExp(recent.title) })).toBeVisible();

		await app.keyboard.press('Escape');
		await expect(app.getByTestId('search-dialog')).toHaveCount(0);
		await app.keyboard.press('Control+k');
		await expect(app.getByTestId('search-input')).toBeFocused();
		await app.keyboard.press('Control+k'); // toggles
		await expect(app.getByTestId('search-dialog')).toHaveCount(0);
	});

	test('type to find a page by its body text, see the highlighted excerpt, Enter opens it', async ({ app }) => {
		const tag = uniq('needle').replace(/-/g, '');
		const page = await post(app, '/api/pages', { kind: 'doc', title: 'Quarterly review' });
		await app.request.patch(`/api/pages/${page.id}`, { data: { content: { type: 'doc', content: [para(`We agreed that the ${tag} plan ships in March.`)] } } });

		await go(app, '/');
		await app.getByTestId('search-open').first().click();
		await app.getByTestId('search-input').fill(tag.toUpperCase());
		const hit = app.getByTestId('search-hit').filter({ hasText: 'Quarterly review' });
		await expect(hit).toHaveCount(1);
		await expect(hit.locator('mark')).toHaveText(tag); // highlighted in the excerpt, original case preserved
		await expect(hit).toContainText('plan ships in March');

		await app.keyboard.press('Enter');
		await expect(app).toHaveURL(new RegExp(`/p/${page.id}$`));
		await expect(app.getByTestId('title')).toHaveValue('Quarterly review');
		await expect(app.getByTestId('search-dialog')).toHaveCount(0);
		await expect(app.locator('.tiptap')).toContainText(tag);
	});

	test('database rows show up as rows of their database and open it', async ({ app }) => {
		const tag = uniq('story').replace(/-/g, '');
		const database = await post(app, '/api/pages', { kind: 'database', title: 'Sprint board' });
		await post(app, `/api/pages/${database.id}/rows`, { props: { title: `Ship ${tag}`, status: 'doing' } });

		await go(app, '/');
		await app.keyboard.press('Control+k');
		await app.getByTestId('search-input').fill(tag);
		const hit = app.getByTestId('search-hit').filter({ hasText: `Ship ${tag}` });
		await expect(hit).toHaveCount(1);
		await expect(hit).toHaveAttribute('data-hit-type', 'row');
		await expect(hit).toContainText('in Sprint board');
		await hit.click();
		await expect(app).toHaveURL(new RegExp(`/p/${database.id}(\\?row=.+)?$`));
		await expect(app.getByTestId('table-view')).toBeVisible();
		await expect(app.getByTestId('row').first().getByLabel('Name', { exact: true })).toHaveValue(`Ship ${tag}`);
	});

	test('arrow keys move the selection; no-match and clear states', async ({ app }) => {
		const tag = uniq('pair').replace(/-/g, '');
		const older = await post(app, '/api/pages', { kind: 'doc', title: `${tag} older` });
		const newer = await post(app, '/api/pages', { kind: 'doc', title: `${tag} newer` });
		await go(app, '/');
		await app.keyboard.press('Control+k');
		await app.getByTestId('search-input').fill(tag);
		const hits = app.getByTestId('search-hit');
		await expect(hits).toHaveCount(2);
		await expect(hits.nth(0)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowDown');
		await expect(hits.nth(1)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowDown'); // wraps
		await expect(hits.nth(0)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowUp'); // wraps back
		await expect(hits.nth(1)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('Enter'); // the most recently edited page ranks first, so the second hit is the older one
		await expect(app.getByTestId('search-dialog')).toHaveCount(0);
		await expect(app).toHaveURL(new RegExp(`/p/${older.id}$`));
		expect(newer.id).not.toBe(older.id);

		await app.keyboard.press('Control+k');
		await app.getByTestId('search-input').fill(`${tag} definitely-not-there`);
		await expect(app.getByTestId('search-empty')).toContainText('No results');
		await app.getByTestId('search-input').fill('');
		await expect(app.getByTestId('search-empty')).toHaveCount(0);
		await expect(app.getByRole('listbox')).toHaveAttribute('aria-label', 'Recent pages');
	});

	test('titles render as text, never as HTML', async ({ app }) => {
		const tag = uniq('xss').replace(/-/g, '');
		await post(app, '/api/pages', { kind: 'doc', title: `<img src=x onerror=alert(1)> ${tag}` });
		await go(app, '/');
		await app.keyboard.press('Control+k');
		await app.getByTestId('search-input').fill(tag);
		const hit = app.getByTestId('search-hit').first();
		await expect(hit).toContainText('<img src=x onerror=alert(1)>');
		await expect(app.getByTestId('search-dialog').locator('img')).toHaveCount(0);
	});

	test('clicking outside closes it, and it works on a phone', async ({ app }) => {
		await go(app, '/');
		await app.getByTestId('search-open').first().click();
		await expect(app.getByTestId('search-dialog')).toBeVisible();
		await app.getByRole('button', { name: 'Close search' }).click({ position: { x: 5, y: 5 } });
		await expect(app.getByTestId('search-dialog')).toHaveCount(0);

		await app.setViewportSize({ width: 375, height: 812 });
		await app.getByRole('button', { name: 'Open menu' }).click();
		await app.locator('[data-testid="search-open"]:visible').click();
		await expect(app.getByTestId('search-input')).toBeFocused();
		const box = await app.getByTestId('search-dialog').boundingBox();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(375);
	});
});

test.describe('responsive', () => {
	test('on a phone the sidebar lives behind the menu button', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 812 });
		await go(app, '/');
		await expect(app.getByTestId('new-page').first()).toBeHidden();
		await app.getByRole('button', { name: 'Open menu' }).click();
		await expect(app.locator('[data-testid="new-page"]:visible')).toHaveCount(1);
		await app.locator('[data-testid="new-page"]:visible').click();
		await expect(app).toHaveURL(UUID);
		await expect(app.locator('[data-testid="new-page"]:visible')).toHaveCount(0); // menu closed after navigating
	});
});
