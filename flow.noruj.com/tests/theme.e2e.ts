import { expectReadable, expectTextReadable, lowContrast } from './contrast';
import { expect, go, test } from './fixtures';

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('login page inputs are readable', async ({ page }) => {
			await go(page, '/login');
			await expect(page.getByTestId('dev-login')).toBeVisible();
			await page.getByPlaceholder('email').fill('typed@example.test');
			await page.getByPlaceholder('password (12+ chars)').fill('typed-by-the-user');
			const { checked } = await lowContrast(page, scheme);
			expect(checked).toBeGreaterThanOrEqual(2); // the check actually looked at the dev form
			await expectReadable(page, scheme);
			// the colour scheme really is the one under test
			const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
			expect(bg === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme);
		});

		test('sidebar, home and trash text is readable', async ({ app }) => {
			await go(app, '/');
			await app.getByTestId('new-page').first().click();
			await app.getByTestId('title').fill('Sidebar contrast check');
			await expect(app.getByTestId('save-state')).toHaveText('Saved');
			await expectTextReadable(app, scheme, 'aside', 8); // buttons, headings, tree rows, email, sign out
			await go(app, '/');
			await expectTextReadable(app, scheme, 'main', 0);
			await go(app, '/trash');
			await expectTextReadable(app, scheme, 'main', 0);
		});

		test('editor, database, board and search controls are readable', async ({ app }) => {
			await go(app, '/');
			await app.getByTestId('new-page').first().click();
			await app.getByTestId('title').fill('Contrast check');
			await expectReadable(app, scheme);

			await go(app, '/');
			await app.getByTestId('new-database').first().click();
			await expect(app.getByTestId('table-view')).toBeVisible();
			await app.getByTestId('add-row').click();
			await expect(app.getByTestId('row')).toHaveCount(1);
			await expectReadable(app, scheme); // title/status/date cells
			await expectTextReadable(app, scheme, 'main', 3); // headers, tabs, buttons

			await app.getByTestId('add-property').click();
			await app.getByTestId('new-property-name').fill('Priority');
			await app.getByTestId('new-property-type').selectOption('select');
			await expectReadable(app, scheme); // the add-property form itself
			await app.getByTestId('create-property').click();
			await expect(app.getByTestId('options-editor')).toBeVisible();
			await app.getByTestId('add-option').click();
			await expectReadable(app, scheme); // options editor

			await app.getByTestId('view-board').click();
			await expect(app.getByTestId('board-view')).toBeVisible();
			await expectReadable(app, scheme);
			await expectTextReadable(app, scheme, 'main', 3); // column headers, counts, "+ New"

			await app.keyboard.press('Control+k');
			await expect(app.getByTestId('search-input')).toBeVisible();
			await app.getByTestId('search-input').fill('contrast');
			await expectReadable(app, scheme);
			await expectTextReadable(app, scheme, '[role=dialog]', 1); // hits, excerpts, footer hints
			await app.keyboard.press('Escape');
		});
	});
}
