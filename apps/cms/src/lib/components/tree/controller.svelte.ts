import { goto } from '$app/navigation';
import { page } from '$app/state';
import { createContext, tick } from 'svelte';
import type { PageSummary } from '#lib/schemas.js';
import { workspace } from '#lib/workspace.svelte.js';
import { resolveDrop, visibleIds, zoneFor, type DropZone, type MoveDest } from './drop.js';
import { describeError } from './errors.js';

/** Drag-and-drop payload type: only drags that start in the tree are accepted by it. */
const DRAG_TYPE = 'application/x-flow-page';
/** How long a dragged page must hover over a collapsed parent before it opens. */
const HOVER_OPEN_MS = 700;

export type MenuState = {
	id: string;
	x: number;
	y: number;
	/** top of the anchor, to flip the menu above it */
	top: number;
	/** what had focus when it opened (gets it back when the menu closes) */
	opener: HTMLElement | null;
};
export type DropState = { id: string; zone: DropZone; dest: MoveDest };

/**
 * State and behaviour shared by the pieces of one sidebar tree: the rows, the actions menu, the "Move to…" picker,
 * drag and drop, rename, keyboard navigation. One instance per Sidebar (the phone layout renders a second sidebar).
 */
export class TreeController {
	/** The element holding the tree (set by the Sidebar); used to find rows when moving focus. */
	root = $state.raw<HTMLElement | null>(null);

	// ---- what is open, and where focus rests
	get currentId(): string | null {
		return page.params.id ?? null;
	}
	/** Ancestors of the page being viewed: expanded unless the user chose otherwise. */
	ancestors = $derived.by(() => {
		const out = new Set<string>();
		let n = this.currentId ? workspace.byId(this.currentId) : undefined;
		for (let guard = 0; n?.parent_id && guard < 10_000; guard++) {
			out.add(n.parent_id);
			n = workspace.byId(n.parent_id);
		}
		return out;
	});
	isOpen(id: string): boolean {
		return workspace.openState(id) ?? this.ancestors.has(id);
	}
	toggle(id: string) {
		workspace.setOpen(id, !this.isOpen(id));
	}
	/** Rows on screen, top to bottom. */
	visible = $derived.by(() => visibleIds((p) => workspace.childrenOf(p), (id) => this.isOpen(id)));

	/** The row that was last focused (roving tabindex), and whether focus is inside the tree right now. */
	focusId = $state<string | null>(null);
	treeFocused = $state(false);
	/** True when focus arrived by keyboard (so the row draws a focus ring; a mouse click does not). */
	focusVisible = $state(false);
	/** The one row in the Tab order: the last focused, else the open page, else the first. */
	tabStop = $derived.by(() => {
		if (this.focusId && this.visible.includes(this.focusId)) return this.focusId;
		const c = this.currentId;
		if (c && this.visible.includes(c)) return c;
		return this.visible[0] ?? null;
	});

	focusItem(id: string | null | undefined) {
		if (!id) return;
		this.focusId = id;
		this.root?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`)?.focus();
	}
	/** Focus a row once the DOM has caught up with a state change. */
	async focusItemSoon(id: string | null | undefined) {
		await tick();
		this.focusItem(id);
	}

	onFocusIn = (e: FocusEvent) => {
		const el = e.target as HTMLElement;
		const row = el.closest<HTMLElement>('[data-tree-id]');
		if (!row) return;
		this.focusId = row.dataset.treeId ?? null;
		this.treeFocused = true;
		this.focusVisible = el.matches(':focus-visible');
	};
	onFocusOut = (e: FocusEvent) => {
		if (!this.root?.contains(e.relatedTarget as Node | null)) this.treeFocused = false;
	};

	// ---- messages
	notice = $state<{ text: string } | null>(null);
	#noticeTimer: ReturnType<typeof setTimeout> | undefined;
	notify(e: unknown) {
		this.notice = { text: describeError(e) };
		clearTimeout(this.#noticeTimer);
		this.#noticeTimer = setTimeout(() => (this.notice = null), 7000);
	}
	/** Runs an action; a failure is shown in the sidebar and the tree is re-synced with the server. */
	async run(action: () => Promise<unknown>): Promise<boolean> {
		try {
			await action();
			return true;
		} catch (e) {
			this.notify(e);
			await workspace.refresh().catch(() => {});
			return false;
		}
	}

	// ---- actions menu
	menu = $state<MenuState | null>(null);
	openMenu(id: string, anchor: { x: number; y: number; top?: number }, opener: HTMLElement | null = null) {
		this.menu = { id, x: anchor.x, y: anchor.y, top: anchor.top ?? anchor.y, opener };
	}
	/** Closes the menu; focus goes back to what opened it (or to the row, if that is gone). */
	closeMenu(restoreFocus = true) {
		const m = this.menu;
		this.menu = null;
		if (!restoreFocus || !m) return;
		// Synchronously, while the opener (a hover-only button) is still displayed.
		if (m.opener?.isConnected && m.opener.checkVisibility()) m.opener.focus();
		else void this.focusItemSoon(m.id);
	}
	/** Opens the menu below a row (keyboard use: Shift+F10, the Menu key). */
	openMenuAtRow(id: string) {
		const treeitem = this.root?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`) ?? null;
		const r = treeitem?.querySelector('[data-row]')?.getBoundingClientRect();
		this.openMenu(id, r ? { x: r.left + 24, y: r.bottom, top: r.top } : { x: 16, y: 80 }, treeitem);
	}

	// ---- actions (used by the menu, the row buttons and the keyboard)
	async addChild(id: string) {
		workspace.expandPath(id);
		await this.run(() => workspace.create('doc', id));
	}
	async duplicate(id: string) {
		const ok = await this.run(async () => {
			const copy = await workspace.duplicate(id);
			this.focusId = copy.id;
		});
		if (ok) await this.focusItemSoon(this.focusId);
	}
	async trash(id: string) {
		const next = this.neighbourOf(id);
		this.focusId = null;
		await this.run(() => workspace.trash(id, this.currentId ?? undefined));
		if (this.treeFocused || document.activeElement === document.body) await this.focusItemSoon(next);
	}
	async toggleFavorite(id: string) {
		const p = workspace.byId(id);
		if (p) await this.run(() => workspace.toggleFavorite(p));
	}
	/** The row to focus when `id` disappears: the one after it, else the one before. */
	neighbourOf(id: string): string | null {
		const i = this.visible.indexOf(id);
		return this.visible[i + 1] ?? this.visible[i - 1] ?? null;
	}

	// ---- rename
	renamingId = $state<string | null>(null);
	startRename(id: string) {
		this.renamingId = id;
	}
	cancelRename() {
		const id = this.renamingId;
		this.renamingId = null;
		void this.focusItemSoon(id);
	}
	async commitRename(id: string, title: string) {
		if (this.renamingId !== id) return;
		this.renamingId = null;
		const cur = workspace.byId(id);
		const next = title.trim().slice(0, 300);
		if (cur && cur.title !== next) await this.run(() => workspace.rename(id, next)); // the open page follows the store
		await this.focusItemSoon(id);
	}

	// ---- "Move to…" picker
	moving = $state<string | null>(null);
	openPicker(id: string) {
		this.moving = id;
	}
	closePicker() {
		const id = this.moving;
		this.moving = null;
		void this.focusItemSoon(id);
	}

	// ---- drag and drop
	dragId = $state<string | null>(null);
	/** Where the drop line / highlight is drawn (null: nowhere, or the end-of-tree zone). */
	drop = $state<DropState | null>(null);
	dropEnd = $state(false);
	#hoverTimer: ReturnType<typeof setTimeout> | undefined;

	dragStart(e: DragEvent, item: PageSummary) {
		if (!e.dataTransfer) return;
		this.dragId = item.id;
		e.dataTransfer.effectAllowed = 'move';
		e.dataTransfer.setData(DRAG_TYPE, item.id);
	}
	dragEnd() {
		clearTimeout(this.#hoverTimer);
		this.dragId = null;
		this.drop = null;
		this.dropEnd = false;
	}

	/** Where would a drop on `item` land, given the pointer position? */
	#resolve(e: DragEvent, item: PageSummary, row: HTMLElement): DropState | null {
		if (!this.dragId) return null;
		const r = row.getBoundingClientRect();
		const zone = zoneFor(e.clientY - r.top, r.height, item.kind === 'doc');
		const dest = resolveDrop({ byId: (id) => workspace.byId(id), childrenOf: (p) => workspace.childrenOf(p) }, this.dragId, item.id, zone, this.isOpen(item.id));
		return dest ? { id: item.id, zone, dest } : null;
	}

	dragOver(e: DragEvent, item: PageSummary, row: HTMLElement) {
		if (!this.dragId) return; // not a drag that started in this tree (a file, a link, ...)
		const next = this.#resolve(e, item, row);
		this.dropEnd = false;
		if (!next) {
			this.drop = null;
			clearTimeout(this.#hoverTimer);
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
			return;
		}
		e.preventDefault(); // this is a valid drop target
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		const changed = this.drop?.id !== next.id || this.drop.zone !== next.zone;
		this.drop = next;
		if (changed) {
			clearTimeout(this.#hoverTimer);
			// Hovering "inside" a collapsed parent for a moment opens it, so the drop can go deeper.
			if (next.zone === 'inside' && !this.isOpen(item.id) && workspace.childrenOf(item.id).length > 0) {
				this.#hoverTimer = setTimeout(() => workspace.setOpen(item.id, true), HOVER_OPEN_MS);
			}
		}
	}
	async dropOn(e: DragEvent, item: PageSummary, row: HTMLElement) {
		const id = this.dragId;
		const target = this.#resolve(e, item, row);
		if (!id || !target) return;
		e.preventDefault();
		this.dragEnd();
		if (await this.run(() => workspace.move(id, target.dest))) await this.focusItemSoon(id);
	}
	/** Leaving the tree altogether clears the drop marker. */
	dragLeave(e: DragEvent) {
		if (!this.root?.contains(e.relatedTarget as Node | null)) {
			this.drop = null;
			this.dropEnd = false;
			clearTimeout(this.#hoverTimer);
		}
	}
	/** The blank area under the last page: dropping there puts the page last at the top level. */
	endDragOver(e: DragEvent) {
		if (!this.dragId) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		this.drop = null;
		this.dropEnd = true;
		clearTimeout(this.#hoverTimer);
	}
	async endDrop(e: DragEvent) {
		const id = this.dragId;
		if (!id) return;
		e.preventDefault();
		this.dragEnd();
		if (await this.run(() => workspace.move(id, { parent_id: null }))) await this.focusItemSoon(id);
	}

	// ---- keyboard (WAI-ARIA tree pattern), attached to the tree element
	onKeydown = (e: KeyboardEvent) => {
		const el = e.target as HTMLElement;
		if (el.getAttribute('role') !== 'treeitem') return; // keys typed in the rename box or on a button are theirs
		const id = el.dataset.treeId;
		const item = id ? workspace.byId(id) : undefined;
		if (!id || !item) return;
		const i = this.visible.indexOf(id);
		const hasKids = item.kind === 'doc' && workspace.childrenOf(id).length > 0;
		const open = this.isOpen(id);

		if (e.altKey && !e.ctrlKey && !e.metaKey) return void this.#reorderKey(e, item);
		if (e.ctrlKey || e.metaKey || e.altKey) return;

		let handled = true;
		switch (e.key) {
			case 'ArrowDown':
				this.focusItem(this.visible[i + 1]);
				break;
			case 'ArrowUp':
				this.focusItem(this.visible[i - 1]);
				break;
			case 'Home':
				this.focusItem(this.visible[0]);
				break;
			case 'End':
				this.focusItem(this.visible[this.visible.length - 1]);
				break;
			case 'ArrowRight':
				if (hasKids && !open) workspace.setOpen(id, true);
				else if (hasKids) this.focusItem(workspace.childrenOf(id)[0]?.id);
				break;
			case 'ArrowLeft':
				if (hasKids && open) workspace.setOpen(id, false);
				else if (item.parent_id) this.focusItem(item.parent_id);
				break;
			case 'Enter':
			case ' ':
				void goto(`/p/${id}`);
				break;
			case 'F2':
				this.startRename(id);
				break;
			case 'ContextMenu':
				this.openMenuAtRow(id);
				break;
			case 'F10':
				if (e.shiftKey) this.openMenuAtRow(id);
				else handled = false;
				break;
			default:
				handled = false;
		}
		if (handled) e.preventDefault();
	};

	/** Alt+Up / Alt+Down: swap with the neighbouring sibling. Alt+Left: out of the parent. Alt+Right: into the sibling above. */
	#reorderKey(e: KeyboardEvent, item: PageSummary) {
		const sibs = workspace.childrenOf(item.parent_id);
		const at = sibs.findIndex((s) => s.id === item.id);
		let dest: MoveDest | null = null;
		if (e.key === 'ArrowUp' && at > 0) dest = { parent_id: item.parent_id, before_id: sibs[at - 1]!.id };
		else if (e.key === 'ArrowDown' && at < sibs.length - 1) dest = { parent_id: item.parent_id, after_id: sibs[at + 1]!.id };
		else if (e.key === 'ArrowLeft' && item.parent_id) {
			const parent = workspace.byId(item.parent_id);
			if (parent) dest = { parent_id: parent.parent_id, after_id: parent.id };
		} else if (e.key === 'ArrowRight' && at > 0 && sibs[at - 1]!.kind === 'doc') dest = { parent_id: sibs[at - 1]!.id };
		if (!dest) return;
		e.preventDefault();
		const d = dest;
		void this.run(() => workspace.move(item.id, d)).then(async (ok) => {
			if (ok) await this.focusItemSoon(item.id);
		});
	}

	dispose() {
		clearTimeout(this.#hoverTimer);
		clearTimeout(this.#noticeTimer);
	}
}

export const [getTree, setTree] = createContext<TreeController>();
