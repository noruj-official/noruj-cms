import { describe, expect, it } from 'vitest';
import { clampWidth, parsePrefsCookie, prefsCookieValue, SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN, widthAfterKey } from './layout-state.js';

describe('sidebar width', () => {
	it('clamps to 220..480 and rounds', () => {
		expect(clampWidth(100)).toBe(SIDEBAR_MIN);
		expect(clampWidth(9999)).toBe(SIDEBAR_MAX);
		expect(clampWidth(300.6)).toBe(301);
		expect(clampWidth('300')).toBe(300);
	});
	it('falls back to the default for anything that is not a number', () => {
		for (const bad of [NaN, Infinity, undefined, null, '', '  ', 'wide', {}, []]) expect(clampWidth(bad)).toBe(SIDEBAR_DEFAULT);
	});
	it('moves with the arrow keys, Home and End, never outside the limits', () => {
		expect(widthAfterKey(256, 'ArrowRight', false)).toBe(272);
		expect(widthAfterKey(256, 'ArrowLeft', false)).toBe(240);
		expect(widthAfterKey(256, 'ArrowRight', true)).toBe(320);
		expect(widthAfterKey(230, 'ArrowLeft', true)).toBe(SIDEBAR_MIN);
		expect(widthAfterKey(470, 'ArrowRight', false)).toBe(SIDEBAR_MAX);
		expect(widthAfterKey(300, 'Home', false)).toBe(SIDEBAR_MIN);
		expect(widthAfterKey(300, 'End', false)).toBe(SIDEBAR_MAX);
		expect(widthAfterKey(300, 'a', false)).toBeNull();
	});
});

describe('preferences cookie', () => {
	it('round-trips', () => {
		expect(parsePrefsCookie(prefsCookieValue({ width: 333, collapsed: true }))).toEqual({ width: 333, collapsed: true });
		expect(parsePrefsCookie(prefsCookieValue({ width: 999, collapsed: false }))).toEqual({ width: SIDEBAR_MAX, collapsed: false });
	});
	it('ignores malformed values', () => {
		for (const bad of [undefined, null, '', 'x', '300', '300:2', ':1', '30000:1', '300:1;evil', '-5:1', '300:1 ']) {
			expect(parsePrefsCookie(bad), String(bad)).toEqual({ width: SIDEBAR_DEFAULT, collapsed: false });
		}
	});
	it('clamps stored widths', () => {
		expect(parsePrefsCookie('50:0').width).toBe(SIDEBAR_MIN);
		expect(parsePrefsCookie('9000:1').width).toBe(SIDEBAR_MAX);
	});
});
