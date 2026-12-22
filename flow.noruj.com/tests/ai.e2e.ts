import type { APIRequestContext } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, OTHER, signedIn, uniq } from './helpers';

let me: APIRequestContext;
let other: APIRequestContext;
const made: string[] = [];

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
	// Reset both users to 'off'
	await me.put('/api/ai/settings', { data: { provider: 'off', model: '' } });
	await other.put('/api/ai/settings', { data: { provider: 'off', model: '' } });
});
test.afterAll(async () => {
	await me.put('/api/ai/settings', { data: { provider: 'off', model: '' } }).catch(() => {});
	for (const id of made) {
		await me.delete(`/api/pages/${id}`).catch(() => {});
		await me.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	await me.dispose();
	await other.dispose();
});

test.describe('AI settings and editor Ask AI', () => {
	test('off by default, enforces auth, size cap, and tenant isolation', async ({ request }) => {
		// Unauthenticated
		const anon = await request.post('/api/ai/chat', { data: { prompt: 'hi' } });
		expect(anon.status()).toBe(401);

		// Off by default -> 409
		const offRes = await me.post('/api/ai/chat', { data: { prompt: 'hi' } });
		expect(offRes.status()).toBe(409);

		// Size cap -> 413
		const big = await me.post('/api/ai/chat', { data: { prompt: 'x'.repeat(40_000) } });
		expect(big.status()).toBe(413);

		// Enable mock for ME; OTHER stays off (tenant isolation)
		await me.put('/api/ai/settings', { data: { provider: 'mock', model: 'test-v1' } });
		const meChat = await me.post('/api/ai/chat', { data: { prompt: 'Hello' } });
		expect(meChat.status()).toBe(200);
		expect((await meChat.json()).reply).toContain('test-v1');

		const otherChat = await other.post('/api/ai/chat', { data: { prompt: 'Hello' } });
		expect(otherChat.status()).toBe(409);
	});

	test('Settings > AI saves provider & model and Ask AI inserts into editor', async ({ app }) => {
		await go(app, '/settings');
		await app.getByTestId('ai-provider').selectOption('mock');
		await expect(app.getByTestId('ai-privacy-notice')).toBeVisible();
		await expect(app.getByTestId('ai-privacy-notice')).toContainText('12,000');
		await app.getByTestId('ai-model').fill('demo-model');
		await app.getByTestId('ai-save').click();
		await expect(app.getByTestId('ai-saved')).toBeVisible();

		await reload(app);
		await expect(app.getByTestId('ai-provider')).toHaveValue('mock');
		await expect(app.getByTestId('ai-model')).toHaveValue('demo-model');

		// Create a doc page and use Ask AI
		const doc = await (await me.post('/api/pages', { data: { kind: 'doc', title: uniq('AiDoc') } })).json();
		made.push(doc.id);

		await go(app, `/p/${doc.id}`);
		await expect(app.locator('.tiptap')).toBeVisible();
		await app.getByTestId('tb-ai').click();
		await expect(app.getByTestId('ai-popover')).toBeVisible();
		await expect(app.getByTestId('ai-popover').getByTestId('ai-privacy-notice')).toBeVisible();
		await expect(app.getByTestId('ai-popover').getByTestId('ai-privacy-notice')).toContainText('12,000');
		await app.getByTestId('ai-prompt').fill('Write a summary');
		await app.getByTestId('ai-submit').click();
		await expect(app.getByTestId('ai-reply')).toContainText('demo-model');
		await app.getByTestId('ai-insert').click();

		await expect(app.locator('.tiptap')).toContainText('AI (demo-model): Write a summary');
	});

	test('an AI reply is inserted as safe editor content, never parsed as HTML', async ({ app }) => {
		await me.put('/api/ai/settings', { data: { provider: 'mock', model: 'm' } });
		const doc = await (await me.post('/api/pages', { data: { kind: 'doc', title: uniq('AiSafe') } })).json();
		made.push(doc.id);

		await go(app, `/p/${doc.id}`);
		const editor = app.locator('.tiptap');
		await expect(editor).toBeVisible();
		await app.getByTestId('tb-ai').click();
		// The mock provider echoes the prompt, so this stands in for a reply a hostile document talked the model into.
		await app.getByTestId('ai-prompt').fill('**bold** <img src="https://evil.example/x.png"> [bad](javascript:alert(1))');
		await app.getByTestId('ai-submit').click();
		await expect(app.getByTestId('ai-reply')).toContainText('bold');
		await app.getByTestId('ai-insert').click();

		await expect(editor.locator('strong')).toHaveText('bold'); // Markdown is rendered ...
		await expect(editor).toContainText('<img src="https://evil.example/x.png">'); // ... HTML stays literal text
		await expect(editor.locator('img')).toHaveCount(0);
		await expect(editor.locator('a[href^="javascript" i]')).toHaveCount(0);

		// And what gets saved holds no image node or javascript: link.
		await expect
			.poll(async () => JSON.stringify(((await (await me.get(`/api/pages/${doc.id}`)).json()).content) ?? {}), { timeout: 10_000 })
			.toContain('bold');
		const saved = JSON.stringify((await (await me.get(`/api/pages/${doc.id}`)).json()).content);
		expect(saved).not.toContain('"type":"image"');
		expect(saved.toLowerCase()).not.toContain('"href":"javascript');
	});
});

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode`, () => {
		test.use({ colorScheme });

		test('AI settings and editor popover are readable at 375px', async ({ app }) => {
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, '/settings');
			await expectReadable(app, colorScheme, '[data-testid="ai-section"]');
			await expectTextReadable(app, colorScheme, '[data-testid="ai-section"]', 2);

			const doc = await (await me.post('/api/pages', { data: { kind: 'doc', title: uniq('AiTheme') } })).json();
			made.push(doc.id);
			await go(app, `/p/${doc.id}`);
			await expect(app.locator('.tiptap')).toBeVisible();
			await app.getByTestId('tb-ai').click();
			await expectReadable(app, colorScheme, '[data-testid="ai-popover"]');
		});
	});
}
