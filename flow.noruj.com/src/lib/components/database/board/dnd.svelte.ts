// Pointer-based drag and drop of board cards and columns. One code path for mouse, pen and touch (the native HTML5 drag
// does not exist on phones). A mouse or pen drags from any quiet part of a card / column header; a finger drags from the
// grip (`[data-drag-handle]`, which has touch-action: none) so that touching a card still scrolls the board.
//
// The class only measures and reports: while a drag runs, `drag` says what is dragged, where the pointer is and which slot
// it is over (the layout draws the ghost and the drop indicator from it); on release it calls `dropCard` / `dropColumn`.
// The hit test is done once per animation frame and reads the real layout (`[data-col-key]` columns, `[data-testid=card]`
// cards), so it keeps working while the board or the page scrolls under a still pointer.

import { insertionIndex } from './helpers.js';

export type CardDrag = { kind: 'card'; rowId: string; fromKey: string; label: string; x: number; y: number; overKey: string | null; index: number };
export type ColumnDrag = { kind: 'column'; key: string; label: string; x: number; y: number; index: number };
export type DragState = CardDrag | ColumnDrag;
export type DragSubject = { kind: 'card'; rowId: string; fromKey: string; label: string } | { kind: 'column'; key: string; label: string };

export type DndOptions = {
	/** The element that scrolls sideways and holds the columns. */
	root: () => HTMLElement | undefined;
	/** False for a read-only database (nothing can be dragged). */
	enabled: () => boolean;
	/** Whether cards may be dropped on another column (the grouped value can be written). */
	crossColumns: () => boolean;
	dropCard: (rowId: string, fromKey: string, toKey: string, index: number) => void;
	dropColumn: (key: string, index: number) => void;
	/** Called after any drag ends (dropped or cancelled). */
	onend?: () => void;
};

/** Things a drag must never start on: they have a job of their own for a press. */
const INTERACTIVE = 'input, textarea, select, button, a, label, summary, [contenteditable], [role=button], [role=menuitem], [data-no-drag]';
const THRESHOLD = 5; // px the pointer must travel before a press becomes a drag
const EDGE = 56; // px from the edge of the board / window where it starts scrolling
const MAX_SPEED = 18; // px per frame

export class BoardDnd {
	drag = $state.raw<DragState | null>(null);

	#opts: DndOptions;
	#press: { subject: DragSubject; pointerId: number; x0: number; y0: number; started: boolean } | null = null;
	#x = 0;
	#y = 0;
	#frame = 0;

	constructor(opts: DndOptions) {
		this.#opts = opts;
	}

	/** Pointer pressed on a card or a column header. Returns nothing; the drag starts once the pointer has moved. */
	begin(e: PointerEvent, subject: DragSubject) {
		if (!this.#opts.enabled() || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
		const target = e.target instanceof Element ? e.target : null;
		const onGrip = !!target?.closest('[data-drag-handle]');
		if (!onGrip && (e.pointerType === 'touch' || target?.closest(INTERACTIVE))) return;
		this.#end();
		this.#press = { subject, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, started: false };
		this.#x = e.clientX;
		this.#y = e.clientY;
		window.addEventListener('pointermove', this.#move);
		window.addEventListener('pointerup', this.#up);
		window.addEventListener('pointercancel', this.#cancel);
		window.addEventListener('keydown', this.#key, true);
	}

	/** Stops a running drag without dropping (a drag that is not running: nothing). Safe to call from an unmount. */
	destroy() {
		this.#end();
	}

	#move = (e: PointerEvent) => {
		const press = this.#press;
		if (!press || e.pointerId !== press.pointerId) return;
		this.#x = e.clientX;
		this.#y = e.clientY;
		if (!press.started) {
			if (Math.hypot(e.clientX - press.x0, e.clientY - press.y0) < THRESHOLD) return;
			press.started = true;
			window.getSelection()?.removeAllRanges();
			this.#measure();
			this.#frame = requestAnimationFrame(this.#tick);
		}
		if (e.pointerType !== 'mouse') e.preventDefault();
	};

	#up = (e: PointerEvent) => {
		const press = this.#press;
		if (!press || e.pointerId !== press.pointerId) return;
		this.#x = e.clientX;
		this.#y = e.clientY;
		if (!press.started) return this.#end();
		this.#measure();
		const state = this.drag;
		this.#end();
		if (state?.kind === 'card' && state.overKey !== null) this.#opts.dropCard(state.rowId, state.fromKey, state.overKey, state.index);
		else if (state?.kind === 'column') this.#opts.dropColumn(state.key, state.index);
	};

	#cancel = (e: PointerEvent) => {
		if (this.#press && e.pointerId === this.#press.pointerId) this.#end();
	};

	#key = (e: KeyboardEvent) => {
		if (e.key !== 'Escape' || !this.#press?.started) return;
		e.preventDefault();
		e.stopPropagation();
		this.#end();
	};

	#end() {
		const was = this.#press;
		this.#press = null;
		cancelAnimationFrame(this.#frame);
		window.removeEventListener('pointermove', this.#move);
		window.removeEventListener('pointerup', this.#up);
		window.removeEventListener('pointercancel', this.#cancel);
		window.removeEventListener('keydown', this.#key, true);
		const had = this.drag !== null;
		this.drag = null;
		if (was?.started || had) this.#opts.onend?.();
	}

	/** One frame: scroll the board / page when the pointer is at an edge, then find the slot under the pointer. */
	#tick = () => {
		if (!this.#press?.started) return;
		const root = this.#opts.root();
		if (root) {
			const r = root.getBoundingClientRect();
			root.scrollLeft += speed(this.#x - r.left, r.right - this.#x);
		}
		window.scrollBy(0, speed(this.#y, window.innerHeight - this.#y));
		this.#measure();
		this.#frame = requestAnimationFrame(this.#tick);
	};

	/** Works out what is dragged and which slot the pointer is over, and publishes it as `drag`. */
	#measure() {
		const press = this.#press;
		const root = this.#opts.root();
		if (!press || !root) return;
		const x = this.#x;
		const y = this.#y;
		const columns = [...root.querySelectorAll<HTMLElement>('[data-col-key]')];
		const s = press.subject;
		if (s.kind === 'column') {
			const mids = columns.map((c) => mid(c.getBoundingClientRect(), 'x'));
			this.#publish({ kind: 'column', key: s.key, label: s.label, x, y, index: insertionIndex(mids, x) });
			return;
		}
		const box = root.getBoundingClientRect();
		const inside = y >= box.top - 40 && y <= box.bottom + 40 && x >= box.left - 8 && x <= box.right + 8;
		const col = inside ? columns.find((c) => within(c.getBoundingClientRect(), x)) : undefined;
		let overKey: string | null = col?.dataset.colKey ?? null;
		if (overKey !== null && overKey !== s.fromKey && !this.#opts.crossColumns()) overKey = null;
		let index = 0;
		if (col && overKey !== null) {
			const cards = [...col.querySelectorAll<HTMLElement>('[data-testid="card"]')];
			index = insertionIndex(cards.map((c) => mid(c.getBoundingClientRect(), 'y')), y);
		}
		this.#publish({ kind: 'card', rowId: s.rowId, fromKey: s.fromKey, label: s.label, x, y, overKey, index });
	}

	#publish(next: DragState) {
		const cur = this.drag;
		const same =
			cur !== null &&
			cur.kind === next.kind &&
			cur.x === next.x &&
			cur.y === next.y &&
			cur.index === next.index &&
			(cur.kind === 'card' && next.kind === 'card' ? cur.overKey === next.overKey && cur.rowId === next.rowId : true);
		if (!same) this.drag = next;
	}
}

const mid = (r: DOMRect, axis: 'x' | 'y') => (axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2);
const within = (r: DOMRect, x: number) => x >= r.left && x <= r.right;
/** Scroll speed (px per frame) for a pointer `before` px from the start edge and `after` px from the end edge. */
function speed(before: number, after: number): number {
	if (before < EDGE) return -Math.round(MAX_SPEED * Math.min(1, (EDGE - Math.max(before, 0)) / EDGE));
	if (after < EDGE) return Math.round(MAX_SPEED * Math.min(1, (EDGE - Math.max(after, 0)) / EDGE));
	return 0;
}
