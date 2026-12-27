import { chromium } from '@playwright/test';
import { BASE, ME, signedIn } from './helpers';

/**
 * Vite's dev server discovers dependencies lazily and reloads the page when it finds new ones. Visiting every kind of
 * page once up front (in a throwaway browser) means the first real test never races a re-optimisation.
 */
export default async function warmUp() {
	const jar = await signedIn(ME);
	const browser = await chromium.launch();
	const ctx = await browser.newContext({ baseURL: BASE, storageState: await jar.storageState() });
	await jar.dispose();
	const page = await ctx.newPage();
	const post = (path: string, data: object) => page.request.post(path, { data, headers: { Origin: BASE } }).then((r) => r.json());
	const doc = await post('/api/pages', { kind: 'doc' });
	const db = await post('/api/pages', { kind: 'database' });
	for (const path of ['/', `/p/${doc.id}`, `/p/${db.id}`, '/trash']) {
		await page.goto(path);
		await page.locator('html[data-hydrated]').waitFor({ timeout: 90_000 });
		await page.waitForLoadState('networkidle');
	}
	await page.request.delete(`/api/pages/${doc.id}?permanent=1`, { headers: { Origin: BASE } }).catch(() => {});
	await browser.close();
}
