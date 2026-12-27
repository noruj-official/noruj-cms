// Pure helpers for the sidebar's size and collapsed state (no Svelte, so they are unit-tested and usable on the server).

export const SIDEBAR_RAIL = 64;
export const SIDEBAR_MIN = 220;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 256;
/** How far the arrow keys move the separator (Shift: the larger step). */
export const KEY_STEP = 16;
export const KEY_STEP_LARGE = 64;

export const WIDTH_KEY = 'flow:sidebar:width';
export const COLLAPSED_KEY = 'flow:sidebar:collapsed';
/** Mirror of both values for the server: lets the first (server-rendered) paint use the right width. */
export const COOKIE_NAME = 'flow_sidebar';

export type SidebarPrefs = { width: number; collapsed: boolean };

/** A usable width: a whole number from SIDEBAR_MIN to SIDEBAR_MAX; anything that is not a finite number is the default. */
export function clampWidth(n: unknown): number {
	const v = typeof n === 'string' && n.trim() !== '' ? Number(n) : n;
	if (typeof v !== 'number' || !Number.isFinite(v)) return SIDEBAR_DEFAULT;
	return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, v)));
}

/** "256:0" -> { width: 256, collapsed: false }. Missing or malformed values give the defaults. */
export function parsePrefsCookie(value: string | undefined | null): SidebarPrefs {
	const m = /^(\d{1,4}):([01])$/.exec(value ?? '');
	return m ? { width: clampWidth(Number(m[1])), collapsed: m[2] === '1' } : { width: SIDEBAR_DEFAULT, collapsed: false };
}

export const prefsCookieValue = (p: SidebarPrefs): string => `${clampWidth(p.width)}:${p.collapsed ? 1 : 0}`;

/** The width after a key press on the separator, or null when the key is not one of its keys. */
export function widthAfterKey(width: number, key: string, shift: boolean): number | null {
	const step = shift ? KEY_STEP_LARGE : KEY_STEP;
	if (key === 'ArrowLeft') return clampWidth(width - step);
	if (key === 'ArrowRight') return clampWidth(width + step);
	if (key === 'Home') return SIDEBAR_MIN;
	if (key === 'End') return SIDEBAR_MAX;
	return null;
}
