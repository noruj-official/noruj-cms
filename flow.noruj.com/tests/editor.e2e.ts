import type { FileChooser, Locator, Page } from '@playwright/test';
import { expectReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { PNG_1PX, uniq } from './helpers';

const UUID = /\/p\/([0-9a-f-]{36})$/;

/** A new document with the caret in the editor, ready for typing. */
async function openEditor(page: Page) {
	await go(page, '/');
	await page.getByTestId('new-page').first().click();
	await expect(page).toHaveURL(UUID);
	const id = page.url().match(UUID)![1]!;
	await page.getByTestId('title').fill(uniq('Editor'));
	await page.getByTestId('title').press('Enter');
	await expect(page.locator('.tiptap')).toBeFocused(); // Tiptap focuses on the next animation frame
	return id;
}

/** A page created through the API with the given document (no editing session needed). */
async function seed(page: Page, content: unknown) {
	const post = await page.request.post('/api/pages', { data: { kind: 'doc', title: uniq('Seed') } });
	expect(post.status()).toBe(201);
	const { id } = await post.json();
	const patch = await page.request.patch(`/api/pages/${id}`, { data: { content } });
	expect(patch.ok(), await patch.text()).toBe(true);
	await go(page, `/p/${id}`);
	await expect(page.locator('.tiptap')).toBeVisible();
	return id as string;
}

type Json = { type?: string; attrs?: Record<string, any>; marks?: Json[]; text?: string; content?: Json[] };
const find = (node: Json | undefined, type: string, out: Json[] = []): Json[] => {
	if (!node) return out;
	if (node.type === type) out.push(node);
	for (const child of node.content ?? []) find(child, type, out);
	return out;
};
/** Every node/mark of this type anywhere in the document (marks are looked up on text nodes). */
const marksOf = (doc: Json | undefined, type: string): Json[] => find(doc, 'text').flatMap((t) => (t.marks ?? []).filter((m) => m.type === type));
const textOf = (node: Json | undefined): string => (node?.text ?? '') + (node?.content ?? []).map(textOf).join('');

/** Polls the server until the saved document satisfies `ok`; returns it. */
async function savedDoc(page: Page, id: string, ok: (doc: Json) => boolean): Promise<Json> {
	let last: Json = {};
	await expect
		.poll(
			async () => {
				last = (await (await page.request.get(`/api/pages/${id}`)).json()).content;
				return !!last && ok(last);
			},
			{ timeout: 10_000, message: `saved document of ${id}` }
		)
		.toBe(true)
		.catch((e) => {
			throw new Error(`${e.message}\nlast saved: ${JSON.stringify(last)}`);
		});
	return last;
}

/** Contrast of the visible text inside `root` against whatever it is painted on (>= 4.5:1, like the form-control check). */
async function lowTextContrast(root: Locator, scheme: 'dark' | 'light') {
	return root.evaluate((rootEl, scheme) => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 1;
		const g = canvas.getContext('2d', { willReadFrequently: true })!;
		const rgba = (css: string) => {
			g.clearRect(0, 0, 1, 1);
			g.fillStyle = css;
			g.fillRect(0, 0, 1, 1);
			const d = g.getImageData(0, 0, 1, 1).data;
			return [d[0]!, d[1]!, d[2]!, d[3]! / 255] as const;
		};
		const over = (top: readonly number[], bottom: readonly number[]) => {
			const a = top[3]!;
			return [0, 1, 2].map((i) => top[i]! * a + bottom[i]! * (1 - a));
		};
		const lum = (c: readonly number[]) => {
			const [r, gg, b] = c.slice(0, 3).map((v) => {
				const x = v / 255;
				return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!;
		};
		const background = (el: Element) => {
			const chain: Element[] = [];
			for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
			let base: readonly number[] = scheme === 'dark' ? [18, 18, 18, 1] : [255, 255, 255, 1];
			for (const n of chain) {
				const bg = getComputedStyle(n).backgroundColor;
				if (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') continue;
				const c = rgba(bg);
				base = [...over(c, base), 1];
			}
			return base;
		};
		const bad: string[] = [];
		let checked = 0;
		const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
		for (let t = walker.nextNode(); t; t = walker.nextNode()) {
			const text = t.textContent?.trim();
			const el = t.parentElement;
			if (!text || !el || !el.checkVisibility()) continue;
			const fg = rgba(getComputedStyle(el).color);
			const bg = background(el);
			const f = [...over(fg, bg), 1];
			const [hi, lo] = [lum(f), lum(bg)].sort((a, b) => b - a);
			const ratio = (hi! + 0.05) / (lo! + 0.05);
			checked++;
			if (ratio < 4.5) bad.push(`"${text.slice(0, 30)}": ${ratio.toFixed(2)}:1`);
		}
		return { checked, bad };
	}, scheme);
}
async function expectTextReadable(root: Locator, scheme: 'dark' | 'light') {
	const { checked, bad } = await lowTextContrast(root, scheme);
	expect(checked, 'looked at some text').toBeGreaterThan(0);
	expect(bad, 'low-contrast text').toEqual([]);
}

/** Types into the editor at the very end of the document (always an empty paragraph after a block). */
async function typeAtEnd(page: Page, text: string) {
	await page.keyboard.press('Control+End');
	await page.keyboard.type(text);
}

// ============================================================================================================
// 1. "/" slash menu
// ============================================================================================================
test.describe('slash menu', () => {
	test('"/" opens an accessible, filterable list; arrows + Enter insert the chosen block', async ({ app }) => {
		const id = await openEditor(app);
		await expect(app.getByTestId('slash-menu')).toHaveCount(0);
		await app.keyboard.type('/');

		const menu = app.getByTestId('slash-menu');
		await expect(menu).toBeVisible();
		await expect(menu).toHaveAttribute('role', 'listbox');
		const items = app.getByTestId('slash-item');
		await expect(items).toHaveText([/Text/, /Heading 1/, /Heading 2/, /Heading 3/, /Bullet list/, /Numbered list/, /Checklist/, /Quote/, /Code block/, /Divider/, /Image/, /Table/, /Callout/, /Toggle/, /Page/, /Database \(new\)/, /Database \(linked\)/]);
		await expect(items.first()).toHaveAttribute('role', 'option');
		await expect(items.first()).toHaveAttribute('aria-selected', 'true');
		// The editor keeps focus and points at the highlighted option (combobox-style).
		const editor = app.locator('.tiptap');
		await expect(editor).toBeFocused();
		const menuId = await menu.getAttribute('id');
		await expect(editor).toHaveAttribute('aria-controls', menuId!);
		await expect(editor).toHaveAttribute('aria-activedescendant', `${menuId}-text`);

		await app.keyboard.type('head');
		await expect(items).toHaveCount(3);
		await expect(items.nth(0)).toContainText('Heading 1');
		await app.keyboard.press('ArrowDown');
		await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');
		await expect(editor).toHaveAttribute('aria-activedescendant', `${menuId}-h2`);
		await app.keyboard.press('ArrowDown');
		await app.keyboard.press('ArrowDown'); // wraps around to the first
		await expect(items.nth(0)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowUp'); // and back to the last
		await expect(items.nth(2)).toHaveAttribute('aria-selected', 'true');
		await app.keyboard.press('ArrowUp'); // Heading 2
		await app.keyboard.press('Enter');

		await expect(menu).toHaveCount(0);
		await expect(editor).not.toHaveAttribute('aria-activedescendant', /.+/);
		await expect(editor.locator('h2')).toHaveCount(1);
		await expect(editor.locator('h2')).toHaveText(''); // the "/head" text is gone
		await app.keyboard.type('Second level');
		await expect(editor.locator('h2')).toHaveText('Second level');

		const doc = await savedDoc(app, id, (d) => JSON.stringify(d).includes('Second level'));
		const h = find(doc, 'heading');
		expect(h).toHaveLength(1);
		expect(h[0]!.attrs!.level).toBe(2);
		expect(JSON.stringify(doc)).not.toContain('/head');
	});

	test('Esc closes the menu and keeps the typed text; it does not open mid-word but does after a space', async ({ app }) => {
		await openEditor(app);
		await app.keyboard.type('and/or');
		await expect(app.getByTestId('slash-menu')).toHaveCount(0); // "/" glued to a word is just a slash
		await app.keyboard.type(' now /');
		await expect(app.getByTestId('slash-menu')).toBeVisible(); // after a space it opens
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('slash-menu')).toHaveCount(0);
		await expect(app.locator('.tiptap p')).toHaveText('and/or now /');
		await expect(app.locator('.tiptap')).toBeFocused();

		// Nothing matches: the menu says so, Enter then behaves like Enter (a new paragraph) instead of picking nothing.
		await app.keyboard.type(' /zzzz');
		await expect(app.getByTestId('slash-empty')).toBeVisible();
		await app.keyboard.press('Enter');
		await expect(app.locator('.tiptap p')).toHaveCount(2);
	});

	test('a mouse click picks an item and the menu is not offered inside code, headings or inline code', async ({ app }) => {
		await openEditor(app);
		await app.keyboard.type('/quo');
		await app.getByTestId('slash-item').filter({ hasText: 'Quote' }).click();
		await expect(app.locator('.tiptap blockquote')).toHaveCount(1);
		await app.keyboard.type('wise words');
		await expect(app.locator('.tiptap blockquote')).toContainText('wise words');

		// Not inside a code block, a heading or inline code.
		await app.keyboard.press('Control+End');
		await app.keyboard.type('``` ');
		await expect(app.locator('.tiptap pre')).toHaveCount(1);
		await app.keyboard.type('x /');
		await expect(app.getByTestId('slash-menu')).toHaveCount(0);
		await app.keyboard.press('Control+End');
		await app.keyboard.type('# Title /');
		await expect(app.locator('.tiptap h1')).toContainText('Title /');
		await expect(app.getByTestId('slash-menu')).toHaveCount(0);

		// Clicking anywhere outside closes an open menu without picking anything.
		await app.keyboard.press('Control+End');
		await app.keyboard.type('/');
		await expect(app.getByTestId('slash-menu')).toBeVisible();
		await app.getByTestId('title').click();
		await expect(app.getByTestId('slash-menu')).toHaveCount(0);
		await expect(app.locator('.tiptap p').last()).toHaveText('/');
	});

	test('every block in the menu inserts the right node, and the document persists', async ({ app }) => {
		test.slow(); // a dozen insertions, each with its own waits
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		// Listen from the start so file-chooser interception is certainly on before the Image item opens the picker.
		let chooser: FileChooser | undefined;
		app.on('filechooser', (c) => (chooser = c));
		const insert = async (query: string) => {
			await app.keyboard.press('Control+End');
			await app.keyboard.type(`/${query}`);
			await expect(app.getByTestId('slash-menu')).toBeVisible();
			// Wait for the list to be filtered down before choosing, so Enter never hits a stale (unfiltered) list.
			await expect(app.getByTestId('slash-item')).not.toHaveCount(17); // 17 = every item, i.e. unfiltered
			await app.keyboard.press('Enter');
			await expect(app.getByTestId('slash-menu')).toHaveCount(0);
		};

		await insert('h1');
		await expect(editor.locator('h1')).toHaveCount(1);
		await insert('h3');
		await expect(editor.locator('h3')).toHaveCount(1);
		await insert('bullet');
		await expect(editor.locator('ul:not([data-type])')).toHaveCount(1);
		await insert('numbered');
		await expect(editor.locator('ol')).toHaveCount(1);
		await insert('checklist');
		await expect(editor.locator('ul[data-type="taskList"]')).toHaveCount(1);
		await insert('code');
		await expect(editor.locator('pre')).toHaveCount(1);
		await insert('divider');
		await expect(editor.locator('hr')).toHaveCount(1);
		await insert('table');
		await expect(editor.locator('table')).toHaveCount(1);
		await insert('callout');
		await expect(editor.locator('.callout')).toHaveCount(1);
		await insert('toggle');
		await expect(editor.locator('[data-type="details"]')).toHaveCount(1);

		// "Text" turns the current paragraph back into plain text; "Image" opens the file picker and inserts the upload.
		await app.keyboard.press('Control+End');
		await app.keyboard.type('/image');
		await expect(app.getByTestId('slash-item')).toHaveCount(1);
		await expect(app.getByTestId('slash-item').first()).toContainText('Image');
		await app.keyboard.press('Enter');
		await expect.poll(() => chooser, { message: 'the Image item opens the file picker' }).toBeTruthy();
		await chooser!.setFiles({ name: 'slash.png', mimeType: 'image/png', buffer: PNG_1PX });
		await expect(editor.locator('img')).toHaveCount(1);
		await expect(editor.locator('img')).toHaveAttribute('src', /^\/api\/files\//);

		const doc = await savedDoc(app, id, (d) => JSON.stringify(d).includes('"image"') && JSON.stringify(d).includes('"details"'));
		const types = (doc.content ?? []).map((n) => n.type);
		for (const t of ['heading', 'bulletList', 'orderedList', 'taskList', 'codeBlock', 'horizontalRule', 'table', 'callout', 'details', 'image']) expect(types, t).toContain(t);
		expect(JSON.stringify(doc)).not.toMatch(/"text":"\/[a-z]/); // no leftover "/query" text
		await reload(app);
		await expect(app.locator('.tiptap table')).toHaveCount(1);
		await expect(app.locator('.tiptap .callout')).toHaveCount(1);
	});

	test('the "Text" command takes the current block out of a list', async ({ app }) => {
		await openEditor(app);
		await app.keyboard.type('/bullet');
		await app.keyboard.press('Enter');
		await app.keyboard.type('first item');
		await app.keyboard.press('Enter');
		await app.keyboard.type('/text');
		await expect(app.getByTestId('slash-item').first()).toContainText('Text');
		await app.keyboard.press('Enter');
		await app.keyboard.type('plain paragraph');
		await expect(app.locator('.tiptap ul > li')).toHaveCount(1);
		await expect(app.locator('.tiptap ul > li')).toHaveText('first item');
		await expect(app.locator('.tiptap > p', { hasText: 'plain paragraph' })).toHaveCount(1);
	});

	test('on a phone the menu stays inside the screen and scrolls', async ({ app }) => {
		await openEditor(app);
		await app.setViewportSize({ width: 375, height: 600 });
		await expect(app.locator('.tiptap')).toBeFocused();
		await app.keyboard.type('/');
		const menu = app.getByTestId('slash-menu');
		await expect(menu).toBeVisible();
		const box = (await menu.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.y + box.height).toBeLessThanOrEqual(600);
		// Arrowing to the last item scrolls it into view inside the list.
		for (let i = 0; i < 16; i++) await app.keyboard.press('ArrowDown');
		const last = app.getByTestId('slash-item').last();
		await expect(last).toHaveAttribute('aria-selected', 'true');
		await expect(last).toBeInViewport();
	});
});

for (const scheme of ['dark', 'light'] as const) {
	test.describe(`slash menu, ${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('menu text is readable and the menu is painted on a surface that differs from the page', async ({ app }) => {
			await openEditor(app);
			await app.keyboard.type('/');
			const menu = app.getByTestId('slash-menu');
			await expect(menu).toBeVisible();
			await expectTextReadable(menu, scheme);
			await app.keyboard.type('zzz');
			await expectTextReadable(menu, scheme); // the "no match" message too
			// The menu really is the colour scheme under test (its own surface, not the page showing through).
			const light = await menu.evaluate((el) => {
				const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
				g.fillStyle = getComputedStyle(el).backgroundColor;
				g.fillRect(0, 0, 1, 1);
				const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
				return (r! + gg! + b!) / 3;
			});
			expect(light > 128 ? 'light' : 'dark').toBe(scheme);
			await expectReadable(app, scheme);
		});
	});
}

// ============================================================================================================
// 2. Inline formatting: underline, highlight, colour, alignment
// ============================================================================================================
test.describe('inline formatting', () => {
	test('underline, highlight, colour and alignment apply, persist and can be removed', async ({ app }) => {
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		await app.keyboard.type('alpha beta gamma');
		await app.keyboard.press('Control+a');

		// Underline: toolbar button and Ctrl+U both toggle it.
		await app.getByTestId('tb-underline').click();
		await expect(editor.locator('u')).toHaveText('alpha beta gamma');
		await expect(app.getByTestId('tb-underline')).toHaveAttribute('aria-pressed', 'true');
		await expect(editor).toBeFocused(); // the toolbar hands focus back on the next animation frame
		await app.keyboard.press('Control+u');
		await expect(editor.locator('u')).toHaveCount(0);
		await app.keyboard.press('Control+u');
		await expect(editor.locator('u')).toHaveCount(1);

		// Highlight: a small fixed palette in a popover.
		await app.getByTestId('tb-highlight').click();
		const palette = app.getByTestId('palette-popover');
		await expect(palette).toBeVisible();
		await expect(palette).toHaveAttribute('data-kind', 'highlight');
		await expect(palette.locator('[data-testid^="swatch-"]')).toHaveText(['A', 'A', 'A', 'A', 'A', 'None']);
		await palette.getByTestId('swatch-pink').click();
		await expect(palette).toHaveCount(0);
		await expect(editor.locator('mark[data-highlight="pink"]')).toHaveText('alpha beta gamma');
		await expect.poll(() => editor.locator('mark').evaluate((m) => getComputedStyle(m).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
		await expect(app.getByTestId('tb-highlight')).toHaveAttribute('aria-pressed', 'true');

		// Text colour.
		await app.getByTestId('tb-color').click();
		await expect(app.getByTestId('palette-popover')).toHaveAttribute('data-kind', 'color');
		await app.getByTestId('swatch-blue').click();
		const blue = editor.locator('span[data-text-color="blue"]');
		await expect(blue).toHaveText('alpha beta gamma');
		await expect(blue).toHaveCSS('color', 'rgb(30, 64, 175)'); // light scheme value from layout.css

		// Alignment of the block.
		await expect(app.getByTestId('tb-align-left')).toHaveAttribute('aria-checked', 'true');
		await app.getByTestId('tb-align-center').click();
		await expect(editor.locator('p[data-text-align="center"]')).toHaveCSS('text-align', 'center');
		await expect(app.getByTestId('tb-align-center')).toHaveAttribute('aria-checked', 'true');
		await expect(app.getByTestId('tb-align-left')).toHaveAttribute('aria-checked', 'false');
		await app.getByTestId('tb-align-right').click();
		await expect(editor.locator('p[data-text-align="right"]')).toHaveCSS('text-align', 'right');

		const doc = await savedDoc(app, id, (d) => JSON.stringify(d).includes('"textAlign":"right"') && JSON.stringify(d).includes('"textColor"'));
		const paragraph = find(doc, 'paragraph')[0]!;
		expect(paragraph.attrs).toMatchObject({ textAlign: 'right' });
		expect(marksOf(doc, 'underline')).toHaveLength(1);
		expect(marksOf(doc, 'highlight')[0]!.attrs).toEqual({ color: 'pink' });
		expect(marksOf(doc, 'textColor')[0]!.attrs).toEqual({ color: 'blue' });

		// Everything survives a reload ...
		await reload(app);
		await expect(editor.locator('u')).toHaveCount(1);
		await expect(editor.locator('mark[data-highlight="pink"]')).toHaveCount(1);
		await expect(editor.locator('span[data-text-color="blue"]')).toHaveCount(1);
		await expect(editor.locator('p[data-text-align="right"]')).toHaveCount(1);

		// ... and each can be taken off again: "None"/"Default" in the palettes, "left" for alignment.
		await editor.locator('mark').click({ position: { x: 5, y: 5 } });
		await app.keyboard.press('Control+a');
		await app.getByTestId('tb-highlight').click();
		await app.getByTestId('swatch-none').click();
		await expect(editor.locator('mark')).toHaveCount(0);
		await app.getByTestId('tb-color').click();
		await app.getByTestId('swatch-none').click();
		await expect(editor.locator('[data-text-color]')).toHaveCount(0);
		await app.getByTestId('tb-align-left').click();
		await expect(editor.locator('[data-text-align]')).toHaveCount(0);
		const cleared = await savedDoc(app, id, (d) => !JSON.stringify(d).includes('textColor') && !JSON.stringify(d).includes('highlight'));
		expect(find(cleared, 'paragraph')[0]!.attrs!.textAlign ?? null).toBeNull(); // left is the default: nothing but the empty default is stored
	});

	test('alignment shortcuts, headings and Esc closing a palette', async ({ app }) => {
		await openEditor(app);
		const editor = app.locator('.tiptap');
		await app.keyboard.type('# Title');
		await app.keyboard.press('Control+Shift+e');
		await expect(editor.locator('h1[data-text-align="center"]')).toHaveCount(1);
		await app.keyboard.press('Control+Shift+r');
		await expect(editor.locator('h1[data-text-align="right"]')).toHaveCount(1);
		await app.keyboard.press('Control+Shift+l');
		await expect(editor.locator('h1[data-text-align]')).toHaveCount(0);

		await app.getByTestId('tb-color').click();
		await expect(app.getByTestId('palette-popover')).toBeVisible();
		await expect(app.getByTestId('swatch-gray')).toBeFocused(); // keyboard users land inside the palette, on the first swatch
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('palette-popover')).toHaveCount(0);
		await expect(editor).toBeFocused();
		// Clicking elsewhere closes it too.
		await app.getByTestId('tb-highlight').click();
		await expect(app.getByTestId('palette-popover')).toBeVisible();
		await editor.click();
		await expect(app.getByTestId('palette-popover')).toHaveCount(0);
	});

	test('hostile attribute values in a stored document are neutralised, never rendered', async ({ app }) => {
		let dialogs = 0;
		app.on('dialog', () => dialogs++);
		const text = (t: string, marks?: unknown[]) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
		await seed(app, {
			type: 'doc',
			content: [
				{ type: 'paragraph', attrs: { textAlign: 'center;background:url(//evil.test/x)' }, content: [text('align')] },
				{ type: 'paragraph', content: [text('colour', [{ type: 'textColor', attrs: { color: 'red" onmouseover="alert(1)' } }])] },
				{ type: 'paragraph', content: [text('mark', [{ type: 'highlight', attrs: { color: '"><img src=x onerror=alert(1)>' } }])] },
				{ type: 'paragraph', content: [text('evil link', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])] },
				{ type: 'image', attrs: { src: '/api/files/nope/none', align: 'x" onerror="alert(1)', size: 'huge' } },
				{ type: 'callout', attrs: { icon: '<img src=x onerror=alert(1)>' }, content: [{ type: 'paragraph', content: [text('note')] }] },
				{ type: 'codeBlock', attrs: { language: 'x" onclick="alert(1)' }, content: [text('code')] }
			]
		});
		const editor = app.locator('.tiptap');
		await expect(editor.locator('.callout')).toBeVisible();
		await expect(editor.locator('.callout-icon')).toHaveText('💡'); // refused icon falls back to the default
		await expect(editor.locator('[data-text-align]')).toHaveCount(0);
		await expect(editor.locator('[data-text-color]')).toHaveCount(0);
		await expect(editor.locator('mark[data-highlight="yellow"]')).toHaveText('mark'); // unknown colour -> default
		await expect(editor.locator('img[data-align], img[data-size]')).toHaveCount(0);
		await expect(editor.locator('.code-block')).toHaveAttribute('data-language', '');
		await expect(editor.locator('.code-language')).toHaveValue('');
		const html = await editor.innerHTML();
		expect(html).not.toMatch(/onerror|onmouseover|onclick|evil\.test|javascript:/i);
		expect(await editor.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))).toEqual(['']); // rendered without an href
		expect(dialogs).toBe(0);
	});

	test('on a phone the toolbar wraps instead of overflowing, and the popovers fit the screen', async ({ app }) => {
		await openEditor(app);
		await app.setViewportSize({ width: 375, height: 812 });
		const toolbar = app.getByTestId('toolbar');
		await expect(toolbar).toBeVisible();
		const fits = () => app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
		expect(await fits()).toBe(true);
		const t = (await toolbar.boundingBox())!;
		expect(t.x).toBeGreaterThanOrEqual(0);
		expect(t.x + t.width).toBeLessThanOrEqual(375);
		expect(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		// Every button is inside the toolbar's box (so none is clipped), and the toolbar grew taller to make room.
		const boxes = await toolbar.getByRole('button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect()).map((r) => [r.left, r.right]));
		for (const [l, r] of boxes as [number, number][]) {
			expect(l).toBeGreaterThanOrEqual(t.x - 1);
			expect(r).toBeLessThanOrEqual(t.x + t.width + 1);
		}
		expect(t.height).toBeGreaterThan(60);

		for (const id of ['tb-color', 'tb-highlight', 'tb-link']) {
			await app.getByTestId(id).click();
			const pop = app.getByTestId(id === 'tb-link' ? 'link-popover' : 'palette-popover');
			await expect(pop).toBeVisible();
			const b = (await pop.boundingBox())!;
			expect(b.x).toBeGreaterThanOrEqual(0);
			expect(b.x + b.width).toBeLessThanOrEqual(375);
			expect(await fits()).toBe(true);
			await app.keyboard.press('Escape');
		}
	});
});

// ============================================================================================================
// 4. Link popover (replaces window.prompt)
// ============================================================================================================
test.describe('link popover', () => {
	test('add, edit and remove a link without any browser dialog; only http(s) and mailto are accepted', async ({ app }) => {
		let dialogs = 0;
		app.on('dialog', () => dialogs++);
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		await app.keyboard.type('click me');
		await app.keyboard.press('Control+a');

		await app.getByTestId('tb-link').click();
		const pop = app.getByTestId('link-popover');
		await expect(pop).toBeVisible();
		await expect(app.getByTestId('link-url')).toBeFocused();
		await expect(app.getByTestId('link-url')).toHaveValue('https://');
		await expect(app.getByTestId('link-remove')).toHaveCount(0); // nothing to remove yet

		// Esc closes it and hands focus back to the editor without touching the text.
		await app.keyboard.press('Escape');
		await expect(pop).toHaveCount(0);
		await expect(editor).toBeFocused();
		await expect(editor.locator('a')).toHaveCount(0);

		// Anything but http(s)/mailto is refused, inline, and the popover stays open.
		await app.getByTestId('tb-link').click();
		await app.getByTestId('link-url').fill('javascript:alert(1)');
		await app.getByTestId('link-apply').click();
		await expect(app.getByTestId('link-error')).toContainText('Only http(s) and mailto');
		await expect(pop).toBeVisible();
		await expect(editor.locator('a')).toHaveCount(0);
		await app.getByTestId('link-url').fill('data:text/html,<b>x</b>');
		await app.keyboard.press('Enter');
		await expect(app.getByTestId('link-error')).toBeVisible();
		await expect(editor.locator('a')).toHaveCount(0);

		// A valid address applies on Enter.
		await app.getByTestId('link-url').fill('https://example.com/docs?a=1');
		await expect(app.getByTestId('link-error')).toHaveCount(0); // typing clears the complaint
		await app.keyboard.press('Enter');
		await expect(pop).toHaveCount(0);
		const link = editor.locator('a');
		await expect(link).toHaveText('click me');
		await expect(link).toHaveAttribute('href', 'https://example.com/docs?a=1');
		await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
		await savedDoc(app, id, (d) => marksOf(d, 'link').some((m) => m.attrs?.href === 'https://example.com/docs?a=1'));

		// With the caret inside the link the popover shows the current address and can change or remove it.
		await link.click();
		await app.getByTestId('tb-link').click();
		await expect(app.getByTestId('link-url')).toHaveValue('https://example.com/docs?a=1');
		await app.getByTestId('link-url').fill('mailto:me@example.test');
		await app.getByTestId('link-apply').click();
		await expect(link).toHaveAttribute('href', 'mailto:me@example.test');
		await expect(editor.locator('a')).toHaveCount(1);
		await link.click();
		await app.getByTestId('tb-link').click();
		await app.getByTestId('link-remove').click();
		await expect(pop).toHaveCount(0);
		await expect(editor.locator('a')).toHaveCount(0);
		await expect(editor).toContainText('click me');
		await savedDoc(app, id, (d) => marksOf(d, 'link').length === 0 && JSON.stringify(d).includes('click me'));

		// No selection and no link: the address itself becomes the link text.
		await app.keyboard.press('Control+End');
		await app.keyboard.press('Enter');
		await app.getByTestId('tb-link').click();
		await app.getByTestId('link-url').fill('https://example.org');
		await app.keyboard.press('Enter');
		await expect(editor.locator('a')).toHaveText('https://example.org');
		await savedDoc(app, id, (d) => marksOf(d, 'link').some((m) => m.attrs?.href === 'https://example.org'));
		await reload(app);
		await expect(app.locator('.tiptap a')).toHaveAttribute('href', 'https://example.org');
		expect(dialogs, 'window.prompt must not be used any more').toBe(0);
	});

	test('clicking outside closes the popover', async ({ app }) => {
		await openEditor(app);
		await app.getByTestId('tb-link').click();
		await expect(app.getByTestId('link-popover')).toBeVisible();
		await app.getByTestId('title').click();
		await expect(app.getByTestId('link-popover')).toHaveCount(0);
		await app.getByTestId('tb-link').click();
		await app.getByTestId('link-cancel').click();
		await expect(app.getByTestId('link-popover')).toHaveCount(0);
	});
});

// ============================================================================================================
// 3. Blocks: callout, toggle, table
// ============================================================================================================
test.describe('callout', () => {
	test('wraps content, holds several blocks, changes its icon, and persists', async ({ app }) => {
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		await app.keyboard.type('/callout');
		await app.keyboard.press('Enter');
		const callout = editor.locator('.callout');
		await expect(callout).toHaveCount(1);
		await expect(callout.getByTestId('callout-icon')).toHaveText('💡');
		await app.keyboard.type('first');
		await app.keyboard.press('Enter');
		await app.keyboard.type('second');
		await expect(callout.locator('p')).toHaveText(['first', 'second']); // block+ content: several paragraphs inside

		// The icon button cycles through a short list; it is a real button with a name.
		const icon = callout.getByTestId('callout-icon');
		await expect(icon).toHaveAccessibleName('Change callout icon');
		await icon.click();
		await expect(icon).toHaveText('ℹ️');
		await expect(editor).toBeFocused(); // the caret stays in the text
		await app.keyboard.type('!');
		await expect(callout.locator('p').last()).toHaveText('second!');

		const doc = await savedDoc(app, id, (d) => JSON.stringify(d).includes('second!') && JSON.stringify(d).includes('ℹ'));
		const node = find(doc, 'callout')[0]!;
		expect(node.attrs).toEqual({ icon: 'ℹ️' });
		expect(node.content!.map((c) => c.type)).toEqual(['paragraph', 'paragraph']);
		await reload(app);
		await expect(app.locator('.tiptap .callout-icon')).toHaveText('ℹ️');
		await expect(app.locator('.tiptap .callout p')).toHaveText(['first', 'second!']);

		// The toolbar wraps the current block too.
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.type('plain text');
		await app.getByTestId('tb-callout').click();
		await expect(app.locator('.tiptap .callout')).toHaveCount(2);
		await expect(app.locator('.tiptap .callout').last()).toContainText('plain text');
		await expect(app.locator('.tiptap .callout-icon').last()).toHaveText('💡');
	});
});

test.describe('toggle list', () => {
	test('collapses and expands, keeps its state, and stores details / detailsSummary / detailsContent', async ({ app }) => {
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		await app.keyboard.type('/toggle');
		await app.keyboard.press('Enter');
		const toggle = editor.locator('[data-type="details"]');
		await expect(toggle).toHaveCount(1);
		await expect(toggle).toHaveClass(/is-open/); // a new toggle starts open so its body can be written
		await app.keyboard.type('Why?'); // the caret starts in the summary
		await app.keyboard.press('Enter'); // Enter in the summary drops into the body
		await app.keyboard.type('Because it is tidy.');
		const body = toggle.locator('[data-type="detailsContent"]');
		await expect(editor.locator('summary')).toHaveText('Why?');
		await expect(body).toBeVisible();
		await expect(body).toContainText('Because it is tidy.');

		const button = toggle.locator(':scope > button');
		await expect(button).toHaveAccessibleName('Collapse details content');
		await button.click();
		await expect(body).toBeHidden();
		await expect(toggle).not.toHaveClass(/is-open/);
		await expect(button).toHaveAccessibleName('Expand details content');

		const closed = await savedDoc(app, id, (d) => find(d, 'details')[0]?.attrs?.open === false && JSON.stringify(d).includes('Because it is tidy.'));
		const details = find(closed, 'details')[0]!;
		expect(details.content!.map((c) => c.type)).toEqual(['detailsSummary', 'detailsContent']);
		expect(textOf(details.content![0])).toBe('Why?');
		expect(textOf(details.content![1])).toBe('Because it is tidy.');

		await reload(app);
		await expect(app.locator('.tiptap [data-type="detailsContent"]')).toBeHidden(); // still collapsed
		await app.locator('.tiptap [data-type="details"] > button').click();
		await expect(app.locator('.tiptap [data-type="detailsContent"]')).toBeVisible();
		await expect(app.locator('.tiptap [data-type="detailsContent"]')).toContainText('Because it is tidy.');
		await savedDoc(app, id, (d) => find(d, 'details')[0]?.attrs?.open === true);

		// The toolbar button wraps the current block as the body of a new toggle.
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.type('wrapped line');
		await app.getByTestId('tb-toggle').click();
		await expect(app.locator('.tiptap [data-type="details"]')).toHaveCount(2);
		await expect(app.locator('.tiptap [data-type="details"]').last()).toContainText('wrapped line');
	});
});

test.describe('tables', () => {
	test('insert a 3x3 table with a header row, Tab moves between cells, controls add and remove rows and columns', async ({ app }) => {
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		await expect(app.getByTestId('table-bar')).toHaveCount(0); // only shown while the caret is in a table
		await app.getByTestId('tb-table').click();
		const table = editor.locator('table');
		await expect(table).toHaveCount(1);
		await expect(table.locator('tr')).toHaveCount(3);
		await expect(table.locator('tr').first().locator('th')).toHaveCount(3);
		await expect(table.locator('tr').nth(1).locator('td')).toHaveCount(3);
		await expect(editor).toBeFocused();

		// Tab / Shift+Tab walk the cells; Tab out of the last cell appends a row.
		await app.keyboard.type('Name');
		await app.keyboard.press('Tab');
		await app.keyboard.type('Role');
		await app.keyboard.press('Tab');
		await app.keyboard.type('Team');
		await app.keyboard.press('Tab');
		await app.keyboard.type('Ada');
		await app.keyboard.press('Shift+Tab');
		await app.keyboard.press('End'); // Tab selects the whole cell; collapse to its end before adding to it
		await app.keyboard.type('!');
		await expect(table.locator('th')).toHaveText(['Name', 'Role', 'Team!']);
		await app.keyboard.press('Tab'); // Tab selects a cell's text, so each value below replaces what was there
		for (const cell of ['Ada', 'Eng', 'Core', 'Bo', 'Ops', 'Infra']) {
			await app.keyboard.type(cell);
			await app.keyboard.press('Tab');
		}
		await expect(table.locator('tr')).toHaveCount(4); // Tab from the last cell added a row
		await expect(table.locator('tr').nth(2).locator('td').first()).toHaveText('Bo');

		// The controls follow the caret.
		const bar = app.getByTestId('table-bar');
		await expect(bar).toBeVisible();
		await expect(bar).toHaveAttribute('role', 'toolbar');
		const rows = () => table.locator('tr').count();
		const cols = () => table.locator('tr').first().locator('th, td').count();
		const cell = (r: number, c: number) => table.locator('tr').nth(r).locator('th, td').nth(c);

		// Rows: add one below "Ada" (it appears empty, right after her row), then delete it again by standing in it.
		await cell(1, 0).click();
		await app.getByTestId('table-row-after').click();
		expect(await rows()).toBe(5);
		await expect(cell(1, 0)).toHaveText('Ada');
		await expect(cell(2, 0)).toHaveText('');
		await expect(cell(3, 0)).toHaveText('Bo');
		await cell(2, 0).click();
		await app.getByTestId('table-row-delete').click();
		expect(await rows()).toBe(4);
		// ... and one above "Bo".
		await cell(2, 0).click();
		await app.getByTestId('table-row-before').click();
		expect(await rows()).toBe(5);
		await expect(cell(2, 0)).toHaveText('');
		await expect(cell(3, 0)).toHaveText('Bo');
		await cell(2, 0).click();
		await app.getByTestId('table-row-delete').click();
		expect(await rows()).toBe(4);

		// Columns: add one after "Role", then delete the empty one again.
		await cell(0, 1).click();
		await app.getByTestId('table-col-after').click();
		expect(await cols()).toBe(4);
		await expect(cell(0, 2)).toHaveText('');
		await expect(cell(0, 3)).toHaveText('Team!');
		await cell(0, 2).click();
		await app.getByTestId('table-col-delete').click();
		expect(await cols()).toBe(3);
		await cell(0, 0).click();
		await app.getByTestId('table-col-before').click();
		expect(await cols()).toBe(4);
		await expect(cell(0, 0)).toHaveText('');
		await expect(cell(0, 1)).toHaveText('Name');
		await cell(0, 0).click();
		await app.getByTestId('table-col-delete').click();
		expect(await cols()).toBe(3);

		// The header toggle turns the first row into plain cells and back.
		await cell(0, 0).click();
		await app.getByTestId('table-header-row').click();
		await expect(table.locator('th')).toHaveCount(0);
		await app.getByTestId('table-header-row').click();
		await expect(table.locator('th')).toHaveCount(3);

		const doc = await savedDoc(app, id, (d) => JSON.stringify(d).includes('Infra') && find(d, 'tableRow').length === 4 && find(d, 'tableHeader').length === 3);
		const t = find(doc, 'table')[0]!;
		expect(t.content!.every((r) => r.type === 'tableRow')).toBe(true);
		expect(find(t, 'tableHeader').map(textOf)).toEqual(['Name', 'Role', 'Team!']);
		expect(find(t, 'tableCell')).toHaveLength(9);
		expect(find(t, 'tableCell').map(textOf)).toEqual(expect.arrayContaining(['Ada', 'Eng', 'Core', 'Bo', 'Ops', 'Infra']));

		await reload(app);
		await expect(app.locator('.tiptap table tr')).toHaveCount(4);
		await expect(app.locator('.tiptap table th')).toHaveText(['Name', 'Role', 'Team!']);
		await expect(app.getByTestId('table-bar')).toHaveCount(0); // caret not in the table after a reload

		// Delete table removes it for good.
		await app.locator('.tiptap td').first().click();
		await expect(app.getByTestId('table-bar')).toBeVisible();
		await app.getByTestId('table-delete').click();
		await expect(app.locator('.tiptap table')).toHaveCount(0);
		await expect(app.getByTestId('table-bar')).toHaveCount(0);
		await savedDoc(app, id, (d) => find(d, 'table').length === 0);
	});

	test('the table controls are reachable from the keyboard (Alt+F10, Shift+Tab) and Esc returns to the text', async ({ app }) => {
		await openEditor(app);
		await app.keyboard.type('/table');
		await app.keyboard.press('Enter');
		const table = app.locator('.tiptap table');
		await expect(table.locator('tr')).toHaveCount(3);
		await expect(app.getByTestId('table-bar')).toBeVisible();

		await app.keyboard.press('Alt+F10');
		await expect(app.getByTestId('table-row-before')).toBeFocused();
		await app.keyboard.press('Escape');
		await expect(app.locator('.tiptap')).toBeFocused();

		await app.keyboard.press('Shift+Tab'); // out of the editor, backwards: lands on the last control
		await expect(app.getByTestId('table-delete')).toBeFocused();
		for (const name of ['table-header-row', 'table-col-delete', 'table-col-after', 'table-col-before', 'table-row-delete', 'table-row-after', 'table-row-before']) {
			await app.keyboard.press('Shift+Tab');
			await expect(app.getByTestId(name)).toBeFocused();
		}
		await app.keyboard.press('Space');
		await expect(table.locator('tr')).toHaveCount(4);
		await expect(app.getByTestId('table-bar')).toBeVisible(); // still there while focus is inside it
	});

	test('a wide table scrolls inside the page instead of stretching it on a phone', async ({ app }) => {
		const cells = (tag: string, n: number) => Array.from({ length: n }, (_, i) => ({ type: tag, content: [{ type: 'paragraph', content: [{ type: 'text', text: `cell ${i} ${'x'.repeat(12)}` }] }] }));
		await app.setViewportSize({ width: 375, height: 812 });
		await seed(app, { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: cells('tableHeader', 8) }, { type: 'tableRow', content: cells('tableCell', 8) }] }] });
		const wrapper = app.locator('.tiptap .tableWrapper');
		await expect(wrapper).toBeVisible();
		expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		expect(await wrapper.evaluate((w) => w.scrollWidth > w.clientWidth)).toBe(true);

		// The floating table controls wrap and stay on screen too.
		await app.locator('.tiptap td').first().click();
		const bar = app.getByTestId('table-bar');
		await expect(bar).toBeVisible();
		const box = (await bar.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});
});

// ============================================================================================================
// 5. Code block language
// ============================================================================================================
test.describe('code block language', () => {
	test('a picker stores the language on the node, and it persists', async ({ app }) => {
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		await app.keyboard.type('/code');
		await app.keyboard.press('Enter');
		await app.keyboard.type('print("hi")');
		const picker = editor.getByTestId('code-language');
		await expect(picker).toHaveValue(''); // plain text by default
		await expect(picker.locator('option')).toHaveText(['Plain text', 'JavaScript', 'TypeScript', 'JSON', 'HTML', 'CSS', 'Python', 'Bash', 'SQL', 'Rust']);
		await expect(picker).toHaveAccessibleName('Code language');

		await picker.selectOption('python');
		await expect(editor.locator('pre code')).toHaveClass(/language-python/);
		await expect(editor.locator('pre code')).toHaveText('print("hi")');
		await expect(editor).toBeFocused(); // back to typing
		await app.keyboard.type(' # ok');
		await expect(editor.locator('pre code')).toHaveText('print("hi") # ok');

		const doc = await savedDoc(app, id, (d) => find(d, 'codeBlock')[0]?.attrs?.language === 'python' && JSON.stringify(d).includes('# ok'));
		expect(find(doc, 'codeBlock')[0]!.attrs).toEqual({ language: 'python' });
		await reload(app);
		await expect(app.getByTestId('code-language')).toHaveValue('python');
		await expect(app.locator('.tiptap pre code')).toHaveClass(/language-python/);

		// Back to plain text clears the attribute again; the picker is reachable and usable from the keyboard.
		await app.getByTestId('code-language').selectOption({ label: 'Plain text' });
		await expect(app.locator('.tiptap pre code')).not.toHaveClass(/language-/);
		await savedDoc(app, id, (d) => find(d, 'codeBlock')[0]?.attrs?.language === null);
		await app.getByTestId('code-language').focus();
		await app.keyboard.press('ArrowDown'); // native select: next option is JavaScript
		await expect(app.getByTestId('code-language')).toHaveValue('js');
		await savedDoc(app, id, (d) => find(d, 'codeBlock')[0]?.attrs?.language === 'js');
	});

	test('syntax highlighting uses CSS classes only, follows the language, and never changes the stored text', async ({ app }) => {
		const samples: Record<string, string> = {
			js: 'const total = items.map((x) => x * 2); // double',
			ts: 'export function add(a: number, b: number): number { return a + b; }',
			json: '{ "name": "flow", "count": 3, "ok": true }',
			html: '<div class="box">Hello</div>',
			css: '.box { color: #fff; margin: 0 auto; }',
			python: 'def add(a, b):\n    return a + b  # sum',
			bash: 'echo "hi" | grep h # greet',
			sql: "SELECT id, name FROM pages WHERE id = 1;",
			rust: 'fn main() { let x: i32 = 5; println!("{}", x); }'
		};
		const blocks = [
			{ type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: 'const plain = "not coloured"; // plain text stays plain' }] },
			...Object.entries(samples).map(([language, text]) => ({ type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] })),
			{ type: 'codeBlock', attrs: { language: '__proto__' }, content: [{ type: 'text', text: 'const hostile = 1;' }] },
			{ type: 'codeBlock', attrs: { language: 'cobol' }, content: [{ type: 'text', text: 'MOVE 1 TO X.' }] }
		];
		const id = await seed(app, { type: 'doc', content: blocks });
		const editor = app.locator('.tiptap');
		const code = editor.locator('pre code');
		await expect(code).toHaveCount(12);
		const tokens = (i: number) => code.nth(i).locator('[class*="hljs-"]');
		await expect(tokens(0)).toHaveCount(0); // plain text: no auto-detected colours
		for (let i = 1; i <= 9; i++) expect(await tokens(i).count(), `block ${i}`).toBeGreaterThan(0);
		await expect(tokens(10)).toHaveCount(0); // unknown names are shown as plain text, and do not break the editor
		await expect(tokens(11)).toHaveCount(0);
		// Only classes: no inline style anywhere inside code blocks (the CSP allows style attributes, but we do not need them).
		expect(await editor.locator('pre [style]').count()).toBe(0);
		expect(await editor.locator('pre style').count()).toBe(0);
		// A keyword really is coloured differently from plain text, via the stylesheet.
		const keyword = code.nth(1).locator('.hljs-keyword').first();
		await expect(keyword).toBeVisible();
		const plainColour = await code.nth(0).evaluate((el) => getComputedStyle(el).color);
		expect(await keyword.evaluate((el) => getComputedStyle(el).color)).not.toBe(plainColour);
		await expectTextReadable(editor.locator('.code-block').nth(1), 'dark'); // the block is dark in both schemes
		await expectTextReadable(editor.locator('.code-block').nth(5), 'dark');

		// Changing the language re-highlights; the stored text and structure are untouched.
		const before = await savedDoc(app, id, () => true);
		await editor.getByTestId('code-language').first().selectOption('python');
		await expect(tokens(0).first()).toBeVisible(); // the plain block now has tokens (const / string / comment)
		await editor.getByTestId('code-language').first().selectOption({ label: 'Plain text' });
		await expect(tokens(0)).toHaveCount(0);
		await savedDoc(app, id, (d) => find(d, 'codeBlock')[0]?.attrs?.language === null);
		const after = await savedDoc(app, id, () => true);
		expect(JSON.stringify(after)).not.toContain('hljs');
		expect(find(after, 'codeBlock').map(textOf)).toEqual(find(before, 'codeBlock').map(textOf));
	});

	test('the toolbar code block button creates the same block, and every language round-trips', async ({ app }) => {
		const codes = [null, 'js', 'ts', 'json', 'html', 'css', 'python', 'bash', 'sql', 'rust'];
		await seed(app, { type: 'doc', content: codes.map((language) => ({ type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text: `lang ${language}` }] })) });
		const pickers = app.locator('.tiptap').getByTestId('code-language');
		await expect(pickers).toHaveCount(10);
		for (const [i, language] of codes.entries()) await expect(pickers.nth(i)).toHaveValue(language ?? '');
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.getByTitle('Code block').click();
		await expect(app.locator('.tiptap pre')).toHaveCount(11);
	});
});

// ============================================================================================================
// 6. Image layout
// ============================================================================================================
test.describe('image layout', () => {
	async function withImage(app: Page) {
		const id = await openEditor(app);
		await app.getByTestId('image-input').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: PNG_1PX });
		const img = app.locator('.tiptap img');
		await expect(img).toHaveCount(1);
		return { id, img };
	}
	const widthRatio = async (page: Page) =>
		page.evaluate(() => {
			const img = document.querySelector('.tiptap img')!.getBoundingClientRect().width;
			return img / document.querySelector('.tiptap')!.getBoundingClientRect().width;
		});

	test('alignment and width presets show up when the image is selected, and persist', async ({ app }) => {
		const { id, img } = await withImage(app);
		await expect(app.getByTestId('image-bar')).toBeVisible(); // a freshly inserted image is selected
		await app.locator('.tiptap').click({ position: { x: 5, y: 5 } });
		await app.keyboard.press('Control+End');
		await expect(app.getByTestId('image-bar')).toHaveCount(0); // ... and the controls go away with the selection
		await img.click();
		const bar = app.getByTestId('image-bar');
		await expect(bar).toBeVisible();
		await expect(bar).toHaveAttribute('role', 'toolbar');
		await expect(bar).toHaveAccessibleName('Image layout');
		await expect(bar.getByRole('button')).toHaveText(['Align left', 'Align center', 'Align right', 'Small', 'Medium', 'Full width', 'Original size']);
		await expect(app.getByTestId('image-size-original')).toHaveAttribute('aria-pressed', 'true');

		await app.getByTestId('image-align-right').click();
		await expect(img).toHaveAttribute('data-align', 'right');
		await expect(app.getByTestId('image-align-right')).toHaveAttribute('aria-pressed', 'true');
		await expect(img).toHaveCSS('margin-left', /^[1-9]/); // pushed to the right edge by auto margins
		await app.getByTestId('image-size-small').click();
		await expect(img).toHaveAttribute('data-size', 'small');
		expect(Math.abs((await widthRatio(app)) - 0.25)).toBeLessThan(0.01);
		await app.getByTestId('image-size-medium').click();
		expect(Math.abs((await widthRatio(app)) - 0.5)).toBeLessThan(0.01);
		await app.getByTestId('image-size-full').click();
		expect(Math.abs((await widthRatio(app)) - 1)).toBeLessThan(0.01);
		await app.getByTestId('image-align-center').click();
		await app.getByTestId('image-size-medium').click();

		const doc = await savedDoc(app, id, (d) => find(d, 'image')[0]?.attrs?.size === 'medium' && find(d, 'image')[0]?.attrs?.align === 'center');
		expect(find(doc, 'image')[0]!.attrs).toMatchObject({ align: 'center', size: 'medium' });
		await reload(app);
		await expect(app.locator('.tiptap img')).toHaveAttribute('data-align', 'center');
		await expect(app.locator('.tiptap img')).toHaveAttribute('data-size', 'medium');
		expect(Math.abs((await widthRatio(app)) - 0.5)).toBeLessThan(0.01);

		// "Original size" returns to the natural size; an unselected image shows no controls.
		await expect.poll(() => app.locator('.tiptap img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1); // loaded: its box stops moving
		await app.locator('.tiptap img').click();
		await app.getByTestId('image-size-original').click();
		await expect(app.locator('.tiptap img')).not.toHaveAttribute('data-size', /.+/);
		expect(await app.locator('.tiptap img').evaluate((i: HTMLImageElement) => i.getBoundingClientRect().width)).toBe(1);
		await app.locator('.tiptap').click({ position: { x: 5, y: 5 } });
		await app.keyboard.press('Control+End');
		await expect(app.getByTestId('image-bar')).toHaveCount(0);
	});

	test('keyboard only: select the image with the arrow keys, reach the controls with Alt+F10, Esc goes back', async ({ app }) => {
		const { id, img } = await withImage(app);
		await app.locator('.tiptap').click();
		await app.keyboard.press('Control+End');
		await app.keyboard.press('ArrowLeft'); // from the empty paragraph after the image: selects the image
		await expect(img).toHaveClass(/ProseMirror-selectednode/);
		await expect(app.getByTestId('image-bar')).toBeVisible();

		await app.keyboard.press('Alt+F10');
		await expect(app.getByTestId('image-align-left')).toBeFocused();
		await app.keyboard.press('Tab');
		await expect(app.getByTestId('image-align-center')).toBeFocused();
		await app.keyboard.press('Enter');
		await expect(img).toHaveAttribute('data-align', 'center');
		await app.keyboard.press('Tab');
		await app.keyboard.press('Tab');
		await expect(app.getByTestId('image-size-small')).toBeFocused();
		await app.keyboard.press('Space');
		await expect(img).toHaveAttribute('data-size', 'small');
		await expect(img).toHaveClass(/ProseMirror-selectednode/); // still the selected image

		await app.keyboard.press('Escape');
		await expect(app.locator('.tiptap')).toBeFocused();
		await savedDoc(app, id, (d) => find(d, 'image')[0]?.attrs?.size === 'small' && find(d, 'image')[0]?.attrs?.align === 'center');
		// Shift+Tab from the editor lands on the controls as well.
		await app.keyboard.press('Shift+Tab');
		await expect(app.getByTestId('image-size-original')).toBeFocused();
	});
});

// ============================================================================================================
// Colour schemes: every popover, control and block has to stay readable in dark and light
// ============================================================================================================
for (const scheme of ['dark', 'light'] as const) {
	test.describe(`editor blocks and popovers, ${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('text, popovers, floating controls, selects and inputs are readable', async ({ app }) => {
			const colours = ['gray', 'red', 'orange', 'green', 'blue', 'purple'];
			const highlights = ['yellow', 'green', 'blue', 'pink', 'purple'];
			const t = (text: string, marks: unknown[] = []) => ({ type: 'text', text, marks });
			const p = (...c: unknown[]) => ({ type: 'paragraph', content: c });
			await seed(app, {
				type: 'doc',
				content: [
					{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Readable?' }] },
					p(...colours.flatMap((c) => [t(`${c} `, [{ type: 'textColor', attrs: { color: c } }])])),
					p(...highlights.flatMap((c) => [t(`${c} `, [{ type: 'highlight', attrs: { color: c } }])])),
					p(...colours.map((c) => t(`${c}-on-yellow `, [{ type: 'textColor', attrs: { color: c } }, { type: 'highlight', attrs: { color: 'yellow' } }]))),
					p(t('a link', [{ type: 'link', attrs: { href: 'https://example.com' } }])),
					{ type: 'callout', attrs: { icon: '⚠️' }, content: [p(t('Callout text'))] },
					{ type: 'details', attrs: { open: true }, content: [{ type: 'detailsSummary', content: [t('Summary text')] }, { type: 'detailsContent', content: [p(t('Body text'))] }] },
					{ type: 'details', attrs: { open: true }, content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [p()] }] }, // empty summary shows its placeholder
					{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('Head'))] }, { type: 'tableHeader', content: [p(t('Head 2'))] }] }, { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('Cell'))] }, { type: 'tableCell', content: [p(t('Cell 2'))] }] }] },
					{ type: 'codeBlock', attrs: { language: 'ts' }, content: [t('const x = 1;')] },
					{ type: 'image', attrs: { src: '/api/files/none/none', align: 'center', size: 'small' } },
					p(t('last'))
				]
			});
			const editor = app.locator('.tiptap');
			await expect(editor.locator('.callout')).toBeVisible();
			await expectTextReadable(editor, scheme);
			await expectReadable(app, scheme); // includes the code-language select

			// The code-language select really is painted with its own readable colours.
			const select = editor.getByTestId('code-language');
			await expect(select).toBeVisible();
			await expectReadable(app, scheme);

			// Toolbar popovers.
			await editor.getByText('Callout text').click();
			await app.getByTestId('tb-link').click();
			await expect(app.getByTestId('link-popover')).toBeVisible();
			await app.getByTestId('link-url').fill('javascript:x'); // also shows the error line
			await app.keyboard.press('Enter');
			await expect(app.getByTestId('link-error')).toBeVisible();
			await expectReadable(app, scheme);
			await expectTextReadable(app.getByTestId('link-popover'), scheme);
			await app.keyboard.press('Escape');
			for (const kind of ['tb-color', 'tb-highlight']) {
				await app.getByTestId(kind).click();
				await expect(app.getByTestId('palette-popover')).toBeVisible();
				await expectTextReadable(app.getByTestId('palette-popover'), scheme);
				await app.keyboard.press('Escape');
			}
			await expectTextReadable(app.getByTestId('toolbar'), scheme);

			// Floating controls for the table and the image.
			await editor.locator('td').first().click();
			await expect(app.getByTestId('table-bar')).toBeVisible();
			await expectTextReadable(app.getByTestId('table-bar'), scheme);
			await editor.locator('img').click();
			await expect(app.getByTestId('image-bar')).toBeVisible();
			await expectTextReadable(app.getByTestId('image-bar'), scheme);
			// The bars and menus are painted on a surface of the right brightness (not the page showing through).
			const brightness = await app.getByTestId('image-bar').evaluate((el) => {
				const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
				g.fillStyle = getComputedStyle(el).backgroundColor;
				g.fillRect(0, 0, 1, 1);
				const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
				return (r! + gg! + b!) / 3;
			});
			expect(brightness > 128 ? 'light' : 'dark').toBe(scheme);
		});
	});
}

// ============================================================================================================
// Stretch: move the current block with Alt+Shift+Up / Down
// ============================================================================================================
test.describe('move block', () => {
	test('Alt+Shift+Up/Down reorder top-level blocks, the caret and the text stay together, and it persists', async ({ app }) => {
		const id = await openEditor(app);
		const editor = app.locator('.tiptap');
		const order = () => editor.locator(':scope > *').evaluateAll((els) => els.map((e) => e.tagName.toLowerCase() + ':' + (e.textContent ?? '').trim().slice(0, 12)));
		await app.keyboard.type('one');
		await app.keyboard.press('Enter');
		await app.keyboard.type('two');
		await app.keyboard.press('Enter');
		await app.keyboard.type('three');
		await expect.poll(order).toEqual(['p:one', 'p:two', 'p:three']);

		await app.keyboard.press('Alt+Shift+ArrowUp');
		await expect.poll(order).toEqual(['p:one', 'p:three', 'p:two']);
		await app.keyboard.press('Alt+Shift+ArrowUp');
		await expect.poll(order).toEqual(['p:three', 'p:one', 'p:two']);
		await app.keyboard.press('Alt+Shift+ArrowUp'); // already first: nothing happens, and nothing breaks
		await expect.poll(order).toEqual(['p:three', 'p:one', 'p:two']);
		await app.keyboard.type('!'); // the caret travelled with the block
		await expect.poll(order).toEqual(['p:three!', 'p:one', 'p:two']);
		await app.keyboard.press('Alt+Shift+ArrowDown');
		await app.keyboard.press('Alt+Shift+ArrowDown');
		await app.keyboard.press('Alt+Shift+ArrowDown'); // already last
		await expect.poll(order).toEqual(['p:one', 'p:two', 'p:three!']);

		// Whole structures move as one block: here a table, moved from its second header cell.
		await app.keyboard.press('Enter'); // a fresh empty paragraph after "three!"
		await app.keyboard.type('/table');
		await app.keyboard.press('Enter');
		await expect(editor.locator('table')).toHaveCount(1);
		await app.keyboard.press('Tab');
		await app.keyboard.type('moved');
		await app.keyboard.press('Alt+Shift+ArrowUp');
		await app.keyboard.press('Alt+Shift+ArrowUp');
		await expect.poll(async () => (await order()).map((o) => o.split(':')[0])).toEqual(['p', 'div', 'p', 'p', 'p']); // the table wrapper is second now
		await expect(editor.locator('table th').nth(1)).toHaveText('moved');
		await app.keyboard.type('+'); // the caret is still in that cell
		await expect(editor.locator('table th').nth(1)).toHaveText('moved+');

		const doc = await savedDoc(app, id, (d) => (d.content ?? []).findIndex((n) => n.type === 'table') === 1 && JSON.stringify(d).includes('moved+'));
		expect(doc.content!.map((n) => n.type)).toEqual(['paragraph', 'table', 'paragraph', 'paragraph', 'paragraph']);
		expect(doc.content!.map(textOf).filter(Boolean)).toEqual(['one', 'moved+', 'two', 'three!']);
	});

	test('a selected image moves too', async ({ app }) => {
		const id = await openEditor(app);
		await app.keyboard.type('before');
		await app.keyboard.press('Enter');
		await app.getByTestId('image-input').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: PNG_1PX });
		await expect(app.locator('.tiptap img')).toHaveCount(1);
		await expect(app.locator('.tiptap img')).toHaveClass(/ProseMirror-selectednode/);
		await app.locator('.tiptap').focus();
		await app.keyboard.press('Alt+Shift+ArrowUp');
		const doc = await savedDoc(app, id, (d) => d.content?.[0]?.type === 'image');
		expect(doc.content!.map((n) => n.type).slice(0, 2)).toEqual(['image', 'paragraph']);
		await expect(app.locator('.tiptap img')).toHaveClass(/ProseMirror-selectednode/); // still selected
		await expect(app.getByTestId('image-bar')).toBeVisible();
	});
});
