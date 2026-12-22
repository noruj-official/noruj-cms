import { expect, test as base, type Page } from '@playwright/test';
import { BASE, ME, signedIn } from './helpers';

/**
 * `page` fails the test on any uncaught exception or console error (so a broken component can't hide behind
 * green assertions). `app` is the same page, already signed in as ME via a cookie jar from the real auth API.
 */
export const test = base.extend<{ app: Page }>({
	page: async ({ page }, use) => {
		const problems: string[] = [];
		page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
		page.on('console', (m) => {
			// Resource 4xx/5xx are asserted explicitly where they are expected (e.g. a rejected upload).
			if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`);
		});
		await use(page);
		expect(problems, 'browser errors').toEqual([]);
	},
	app: async ({ browser, colorScheme }, use) => {
		const jar = await signedIn(ME);
		const ctx = await browser.newContext({ baseURL: BASE, colorScheme, storageState: await jar.storageState() });
		await jar.dispose();
		const page = await ctx.newPage();
		const problems: string[] = [];
		page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
		page.on('console', (m) => {
			if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`);
		});
		page.on('dialog', (d) => void d.accept()); // confirm() prompts (delete forever, empty trash)
		await use(page);
		expect(problems, 'browser errors').toEqual([]);
		await ctx.close();
	}
});
export { expect };

const hydrated = (page: Page) => page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
/** goto/reload that resolve only once the client app is interactive (SSR HTML alone has no click handlers). */
export async function go(page: Page, url: string) {
	await page.goto(url);
	await hydrated(page);
}
export async function reload(page: Page) {
	await page.reload();
	await hydrated(page);
}
