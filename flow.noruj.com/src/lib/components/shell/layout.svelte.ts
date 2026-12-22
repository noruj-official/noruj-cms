import { createContext } from 'svelte';
import { clampWidth, COLLAPSED_KEY, COOKIE_NAME, prefsCookieValue, SIDEBAR_DEFAULT, WIDTH_KEY, type SidebarPrefs } from './layout-state.js';

/**
 * Size and collapsed state of the desktop sidebar. One instance per app shell (created by the root layout, shared through
 * context so nothing leaks between server-rendered requests). The server renders with the values it read from a cookie;
 * localStorage is the source of truth in the browser and both are written on every change.
 */
export class ShellLayout {
	width = $state(SIDEBAR_DEFAULT);
	collapsed = $state(false);
	/** True while the separator is being dragged. */
	dragging = $state(false);

	constructor(initial?: Partial<SidebarPrefs>) {
		if (initial?.width !== undefined) this.width = clampWidth(initial.width);
		if (initial?.collapsed !== undefined) this.collapsed = initial.collapsed;
	}

	/** Browser only: adopts what localStorage holds (it wins over the cookie), or stores the server's values if it holds nothing. */
	loadStored() {
		try {
			const w = localStorage.getItem(WIDTH_KEY);
			const c = localStorage.getItem(COLLAPSED_KEY);
			if (w !== null) this.width = clampWidth(w);
			if (c === '1' || c === '0') this.collapsed = c === '1';
		} catch {
			/* storage blocked: the cookie (and this session) still work */
		}
		this.#persist();
	}

	/** Sets the width (clamped). `save: false` while dragging; the final value is saved when the drag ends. */
	setWidth(n: number, save = true) {
		this.width = clampWidth(n);
		if (save) this.#persist();
	}
	resetWidth() {
		this.setWidth(SIDEBAR_DEFAULT);
	}
	endDrag() {
		this.dragging = false;
		this.#persist();
	}
	setCollapsed(v: boolean) {
		this.collapsed = v;
		this.#persist();
	}
	toggle() {
		this.setCollapsed(!this.collapsed);
	}

	#persist() {
		try {
			localStorage.setItem(WIDTH_KEY, String(this.width));
			localStorage.setItem(COLLAPSED_KEY, this.collapsed ? '1' : '0');
		} catch {
			/* storage blocked or full */
		}
		try {
			const secure = location.protocol === 'https:' ? '; Secure' : '';
			document.cookie = `${COOKIE_NAME}=${prefsCookieValue({ width: this.width, collapsed: this.collapsed })}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
		} catch {
			/* cookies blocked: only the flash-free first paint is lost */
		}
	}
}

export const [getLayout, setLayout] = createContext<ShellLayout>();
