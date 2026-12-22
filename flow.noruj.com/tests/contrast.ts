import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/**
 * Regression for "light text on white inputs" in dark mode: every visible form control must keep readable
 * text (>= 4.5:1) against whatever it is actually painted on, in both colour schemes, on every screen.
 */
export async function lowContrast(page: Page, scheme: 'dark' | 'light') {
	return page.evaluate((scheme) => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 1;
		const g = canvas.getContext('2d', { willReadFrequently: true })!;
		const pixel = () => g.getImageData(0, 0, 1, 1).data;
		const paint = (css: string) => {
			g.fillStyle = css;
			g.fillRect(0, 0, 1, 1);
		};
		const lum = (p: Uint8ClampedArray) => {
			const [r, gg, b] = [p[0]!, p[1]!, p[2]!].map((v) => {
				const c = v / 255;
				return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!;
		};
		const ratio = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
			const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
			return (hi! + 0.05) / (lo! + 0.05);
		};
		const background = (el: Element) => {
			const chain: Element[] = [];
			for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
			paint(scheme === 'dark' ? '#121212' : '#ffffff'); // the browser canvas behind everything
			for (const n of chain) {
				const bg = getComputedStyle(n).backgroundColor;
				if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') paint(bg);
			}
			return new Uint8ClampedArray(pixel());
		};
		const bad: string[] = [];
		const controls = document.querySelectorAll<HTMLElement>(
			'input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]), select, textarea'
		);
		for (const el of controls) {
			if (!el.checkVisibility() || (el as HTMLInputElement).disabled) continue;
			const name = el.getAttribute('aria-label') || (el as HTMLInputElement).placeholder || el.tagName;
			const bg = background(el);
			paint(getComputedStyle(el).color);
			const text = ratio(new Uint8ClampedArray(pixel()), bg);
			if (text < 4.5) bad.push(`${name}: text ${text.toFixed(2)}:1`);
			const ph = getComputedStyle(el, '::placeholder');
			if ((el as HTMLInputElement).placeholder && !(el as HTMLInputElement).value) {
				background(el);
				paint(ph.color);
				const r = ratio(new Uint8ClampedArray(pixel()), bg);
				if (r < 3) bad.push(`${name}: placeholder ${r.toFixed(2)}:1`);
			}
		}
		return { checked: controls.length, bad };
	}, scheme);
}

export async function expectReadable(page: Page, scheme: 'dark' | 'light') {
	const { bad } = await lowContrast(page, scheme);
	expect(bad, 'unreadable form controls').toEqual([]);
}

/**
 * Every visible piece of text (and the file pickers) inside <main> (the screen itself, dialogs included, not the
 * sidebar) must keep >= 4.5:1 against what it is painted on. Complements `expectReadable`, which only looks at inputs,
 * selects and textareas.
 */
export async function unreadableText(page: Page, scheme: 'dark' | 'light', scope = 'main') {
	return page.evaluate(([scheme, scope]) => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 1;
		const g = canvas.getContext('2d', { willReadFrequently: true })!;
		const paint = (css: string) => {
			g.fillStyle = css;
			g.fillRect(0, 0, 1, 1);
		};
		const pixel = () => new Uint8ClampedArray(g.getImageData(0, 0, 1, 1).data);
		const lum = (p: Uint8ClampedArray) => {
			const [r, gg, b] = [p[0]!, p[1]!, p[2]!].map((v) => {
				const c = v / 255;
				return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!;
		};
		const ratio = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
			const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
			return (hi! + 0.05) / (lo! + 0.05);
		};
		const backdrop = (el: Element) => {
			const chain: Element[] = [];
			for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
			paint(scheme === 'dark' ? '#121212' : '#ffffff');
			for (const n of chain) {
				const bg = getComputedStyle(n).backgroundColor;
				if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') paint(bg);
			}
			return pixel();
		};
		const bad: string[] = [];
		let checked = 0;
		const label = (el: Element) => `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
		for (const el of document.querySelectorAll<HTMLElement>(`${scope} *`)) {
			if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || !el.checkVisibility()) continue;
			if ((el as HTMLButtonElement).disabled) continue;
			const isFile = el.matches('input[type=file]');
			const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
			if (!hasText && !isFile) continue;
			checked++;
			const bg = backdrop(el);
			paint(getComputedStyle(el).color);
			const r = ratio(pixel(), bg);
			if (r < 4.5) bad.push(`${label(el)}: ${r.toFixed(2)}:1`);
			if (isFile) {
				const part = getComputedStyle(el, '::file-selector-button');
				paint(part.backgroundColor);
				const under = pixel();
				backdrop(el);
				paint(part.backgroundColor);
				const fill = pixel();
				paint(part.color);
				const rb = ratio(pixel(), fill);
				void under;
				if (rb < 4.5) bad.push(`file button of ${label(el)}: ${rb.toFixed(2)}:1`);
			}
		}
		return { checked, bad };
	}, [scheme, scope] as const);
}

/** Text (not just form controls) inside `scope` must keep >= 4.5:1; `checked` guards against looking at nothing. */
export async function expectTextReadable(page: Page, scheme: 'dark' | 'light', scope = 'main', minChecked = 5) {
	const { checked, bad } = await unreadableText(page, scheme, scope);
	expect(checked, `the text check looked at something in ${scope}`).toBeGreaterThan(minChecked);
	expect(bad, `unreadable text in ${scope}`).toEqual([]);
}
