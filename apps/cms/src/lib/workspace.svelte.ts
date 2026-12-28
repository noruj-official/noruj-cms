import { goto } from '$app/navigation';
import type { RecentPage } from './components/shell/types.js';
import { api } from './api.js';
import type { MovePageInput, Page, PageSummary } from './schemas.js';

const OPEN_PREFIX = 'flow:open:';
const RECENT_OPEN_KEY = 'flow:recent-open';
/** How many opened pages the client keeps (the sidebar shows 5, home 6, the search dialog 6). */
const RECENTS_FETCH = 20;

/** Client-side cache of the sidebar tree. The server is the source of truth; every mutation re-syncs. */
class Workspace {
	pages = $state<PageSummary[]>([]);
	loaded = $state(false);
	/** The Ctrl+K search dialog. */
	searchOpen = $state(false);
	/** The Shortcuts dialog (the "?" key, the sidebar's Shortcuts button). */
	shortcutsOpen = $state(false);
	/** In-flight guards and confirmation dialog state for creating untitled items and moving pages to Trash. */
	creating = $state(false);
	trashing = $state(false);
	pendingCreate = $state<{ kind: 'doc' | 'project'; parent_id: string | null; existingId: string } | null>(null);
	pendingTrash = $state<{ id: string; currentId?: string; title: string; kind: 'doc' | 'project' } | null>(null);
	/** Whether the sidebar's "Recent" section is expanded (remembered in localStorage). */
	recentOpen = $state(true);
	/** Pages the user opened, newest first (GET /api/recents, plus visits made in this session). May name pages that are gone: use `recentPages`. */
	recents = $state<RecentPage[]>([]);
	/** The favorites in the order the server holds them (ids). Favorites missing here are shown after these. */
	favoriteOrder = $state<string[]>([]);

	/** Registered by the open page: saves its pending edits so a refresh never shows (or races) stale server data. */
	flushers = new Set<() => Promise<unknown>>();

	/** Expand/collapse choices of the sidebar tree by page id, mirrored in localStorage as `flow:open:<id>` = 1 | 0. */
	#open = $state<Record<string, boolean>>({});

	constructor() {
		// Browser only: on the server there is no localStorage, and the tree is not rendered there (pages load client-side).
		if (typeof localStorage === 'undefined') return;
		try {
			for (let i = 0; i < localStorage.length; i++) {
				const k = localStorage.key(i);
				if (!k?.startsWith(OPEN_PREFIX)) continue;
				const v = localStorage.getItem(k);
				if (v === '1' || v === '0') this.#open[k.slice(OPEN_PREFIX.length)] = v === '1';
			}
			this.recentOpen = localStorage.getItem(RECENT_OPEN_KEY) !== '0';
		} catch {
			/* storage blocked: expansion just is not remembered */
		}
	}

	hydrate(data: { pages: PageSummary[]; recents: RecentPage[]; favorites: string[] }) {
		this.pages = data.pages;
		this.recents = data.recents;
		this.favoriteOrder = data.favorites;
		this.#favKey = data.pages
			.filter((p) => p.favorite)
			.map((p) => p.id)
			.sort()
			.join(',');
		this.#favSeq++;
		this.#booted = true;
		this.loaded = true;
	}

	async refresh() {
		await Promise.all([...this.flushers].map((flush) => flush().catch(() => {})));
		if (!this.#booted) {
			this.#booted = true; // the very first refresh also reads the opened-pages list (once; visits keep it current)
			void this.loadRecents();
		}
		this.pages = await api<PageSummary[]>('/api/pages');
		this.loaded = true;
		void this.syncFavorites();
	}

	#booted = false;

	// ---- favorites: the order lives on the server (favorites_order); it is re-read only when the SET of favorites changed
	#favKey: string | null = null;
	#favSeq = 0;

	/** Identifies the SET of favorite pages (not their order): changes when one is starred, unstarred, trashed or restored. */
	favoriteKey = $derived(
		this.pages
			.filter((p) => p.favorite)
			.map((p) => p.id)
			.sort()
			.join(',')
	);

	/** Re-reads the favorites order when the set of favorite pages is not the one it was last read for (or when forced). */
	async syncFavorites(force = false) {
		const key = this.favoriteKey;
		if (!force && key === this.#favKey) return;
		this.#favKey = key;
		const seq = ++this.#favSeq;
		try {
			const list = await api<PageSummary[]>('/api/favorites');
			if (seq === this.#favSeq) this.favoriteOrder = list.map((p) => p.id);
		} catch {
			if (seq === this.#favSeq) this.#favKey = null; // try again at the next refresh
		}
	}

	/** Stores a new favorites order (the sidebar shows it at once). A failure re-reads the server's order and rethrows. */
	async reorderFavorites(ids: string[]) {
		const previous = this.favoriteOrder;
		this.favoriteOrder = ids;
		this.#favSeq++; // a read that started before this must not overwrite it
		try {
			await api('/api/favorites/order', { method: 'PUT', json: { ids } });
		} catch (e) {
			this.favoriteOrder = previous;
			await this.syncFavorites(true);
			throw e;
		}
	}

	#favorites = $derived.by(() => {
		const rank = new Map(this.favoriteOrder.map((id, i) => [id, i]));
		const faves = this.pages.filter((p) => p.favorite);
		// Known ids in server order; favorites the server has not ranked yet (just starred) follow, in tree order.
		return faves.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
	});

	// ---- recents: pages that were OPENED
	async loadRecents() {
		try {
			this.recents = await api<RecentPage[]>(`/api/recents?limit=${RECENTS_FETCH}`);
		} catch {
			/* the lists just stay as they are */
		}
	}

	/** Tells the server the user opened a page (it appears in Recent). Failures are ignored: this is only a convenience. */
	async recordVisit(id: string) {
		try {
			const r = await api<{ opened_at: number | null }>(`/api/pages/${id}/visit`, { method: 'POST' });
			if (r.opened_at === null) return;
			const p = this.byId(id);
			if (!p) return void (await this.loadRecents());
			this.recents = [{ ...p, opened_at: r.opened_at }, ...this.recents.filter((x) => x.id !== id)].slice(0, RECENTS_FETCH);
		} catch {
			/* ignored on purpose */
		}
	}

	/** Opened pages that still exist, newest first, with their current title and icon. */
	get recentPages(): PageSummary[] {
		const out: PageSummary[] = [];
		for (const r of this.recents) {
			const p = this.#byId.get(r.id);
			if (p) out.push(p);
		}
		return out;
	}

	setRecentOpen(open: boolean) {
		this.recentOpen = open;
		try {
			localStorage.setItem(RECENT_OPEN_KEY, open ? '1' : '0');
		} catch {
			/* storage blocked: kept for this session only */
		}
	}

	/** Update a page's sidebar entry without a round trip (e.g. while typing a title). */
	patchLocal(id: string, patch: Partial<PageSummary>) {
		this.pages = this.pages.map((p) => (p.id === id ? { ...p, ...patch } : p));
	}

	// Pages grouped by parent, each group in display order. Rebuilt only when `pages` changes.
	#byParent = $derived.by(() => {
		const groups = new Map<string | null, PageSummary[]>();
		for (const p of this.pages) {
			const g = groups.get(p.parent_id);
			if (g) g.push(p);
			else groups.set(p.parent_id, [p]);
		}
		for (const g of groups.values()) g.sort((a, b) => a.position - b.position); // stable: ties keep server order
		return groups;
	});
	#byId = $derived(new Map(this.pages.map((p) => [p.id, p])));

	childrenOf(parent: string | null): PageSummary[] {
		return this.#byParent.get(parent) ?? [];
	}

	byId(id: string): PageSummary | undefined {
		return this.#byId.get(id);
	}

	/** The live favorites in their manual order. */
	get favorites(): PageSummary[] {
		return this.#favorites;
	}

	/** The stored expand/collapse choice for a page; undefined = never chosen. */
	openState(id: string): boolean | undefined {
		return this.#open[id];
	}

	setOpen(id: string, open: boolean) {
		this.#open[id] = open;
		try {
			localStorage.setItem(OPEN_PREFIX + id, open ? '1' : '0');
		} catch {
			/* storage blocked or full: keep the in-memory choice */
		}
	}

	/** Pages that have sub-pages, i.e. the ones that can be expanded or collapsed. */
	get parentIds(): string[] {
		const out: string[] = [];
		for (const [parent, kids] of this.#byParent) if (parent !== null && kids.length > 0) out.push(parent);
		return out;
	}

	/** Collapses every page that has sub-pages (stored per page like a click on its arrow). */
	collapseAll() {
		for (const id of this.parentIds) if (this.#open[id] !== false) this.setOpen(id, false);
	}

	/** Expands every page that has sub-pages. */
	expandAll() {
		for (const id of this.parentIds) if (this.#open[id] !== true) this.setOpen(id, true);
	}

	/** Expands a page and all of its ancestors, so that everything inside it is on screen. */
	expandPath(id: string) {
		let n = this.byId(id);
		for (let guard = 0; n && guard < 10_000; guard++) {
			if (this.#open[n.id] !== true) this.setOpen(n.id, true);
			n = n.parent_id ? this.byId(n.parent_id) : undefined;
		}
	}

	async create(kind: 'doc' | 'project', parent_id: string | null = null, opts?: { force?: boolean }) {
		if (this.creating) return null;
		if (!opts?.force) {
			const existing = this.pages.find(
				(p) =>
					p.kind === kind &&
					p.parent_id === parent_id &&
					(!p.title || p.title.trim() === '' || p.title.trim().toLowerCase() === 'untitled')
			);
			if (existing) {
				this.pendingCreate = { kind, parent_id, existingId: existing.id };
				return null;
			}
		}
		this.creating = true;
		try {
			const page = await api<Page>('/api/pages', { method: 'POST', json: { kind, parent_id } });
			// Show the new page in the tree and open it at once without a redundant full workspace refresh.
			const { cover_key: _c, content: _b, schema: _s, trashed_at: _t, created_at: _a, ...summary } = page;
			if (!this.pages.some((p) => p.id === page.id)) this.pages = [...this.pages, summary];
			await goto(`/p/${page.id}`);
			return page;
		} finally {
			this.creating = false;
		}
	}

	async confirmCreate() {
		const req = this.pendingCreate;
		this.pendingCreate = null;
		if (!req) return null;
		return this.create(req.kind, req.parent_id, { force: true });
	}

	cancelCreate() {
		this.pendingCreate = null;
	}

	async trash(id: string, currentId?: string, opts?: { force?: boolean }) {
		if (this.trashing) return;
		if (!opts?.force) {
			const p = this.byId(id);
			this.pendingTrash = {
				id,
				currentId,
				title: p?.title?.trim() || 'Untitled',
				kind: p?.kind === 'project' ? 'project' : 'doc'
			};
			return;
		}
		this.trashing = true;
		try {
			await api(`/api/pages/${id}`, { method: 'DELETE' });
			await this.refresh();
			if (currentId === id) await goto('/');
		} finally {
			this.trashing = false;
		}
	}

	async confirmTrash() {
		const req = this.pendingTrash;
		this.pendingTrash = null;
		if (!req) return;
		await this.trash(req.id, req.currentId, { force: true });
	}

	cancelTrash() {
		this.pendingTrash = null;
	}

	async toggleFavorite(p: PageSummary) {
		const previous = p.favorite;
		this.patchLocal(p.id, { favorite: !previous });
		try {
			await api(`/api/pages/${p.id}`, { method: 'PATCH', json: { favorite: !previous } });
			void this.syncFavorites(); // the server appends a new favorite to the order
		} catch (e) {
			this.patchLocal(p.id, { favorite: previous });
			throw e;
		}
	}

	/** Sets a page's title from the sidebar. (A page that is open keeps showing its own copy until it is reopened.) */
	async rename(id: string, title: string) {
		await api(`/api/pages/${id}`, { method: 'PATCH', json: { title } });
		this.patchLocal(id, { title });
	}

	/** Moves a page: `parent_id` (null = top level) plus optionally `before_id` / `after_id` / `index`. */
	async move(id: string, dest: MovePageInput) {
		await api<Page>(`/api/pages/${id}/move`, { method: 'POST', json: dest });
		if (dest.parent_id) this.expandPath(dest.parent_id); // show where it went
		await this.refresh();
	}

	/** Copies a page (and, by default, everything under it) right after the original. Resolves to the new page. */
	async duplicate(id: string, include_children = true) {
		const copy = await api<Page>(`/api/pages/${id}/duplicate`, { method: 'POST', json: { include_children } });
		await this.refresh();
		return copy;
	}
}

export const workspace = new Workspace();
