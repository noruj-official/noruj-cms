<script lang="ts">
	import { MoreHorizontal } from '@lucide/svelte';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { describeError } from '#lib/components/tree/errors.js';
	import type { PageSummary } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { onDestroy, tick } from 'svelte';
	import FavoriteMenu from './FavoriteMenu.svelte';
	import FavoritesMore from './FavoritesMore.svelte';
	import { moveRelative, shift } from './grouping.js';
	import { focusRing, iconButton, rowActive, rowHover, sectionLabel } from './styles.js';

	let { currentId }: { currentId: string | null } = $props();

	/** Favorites shown in the sidebar; the rest are behind "More". */
	const SHOWN = 6;
	const DRAG_TYPE = 'application/x-flow-favorite';

	const all = $derived(workspace.favorites);
	const order = $derived(all.map((p) => p.id));
	const shown = $derived(all.slice(0, SHOWN));
	const rest = $derived(all.slice(SHOWN));

	let root = $state<HTMLElement | null>(null);
	let notice = $state<string | null>(null);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(noticeTimer));

	function fail(e: unknown) {
		notice = describeError(e);
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), 7000);
	}

	/** Saves a new order, then puts focus back on what was moved (moving a node in the DOM drops focus). */
	async function commit(next: string[], focus?: { id: string; target: 'link' | 'menu' }) {
		if (next === order) return;
		const p = workspace.reorderFavorites(next).catch(fail);
		await tick();
		if (focus) refocus(focus.id, focus.target);
		await p;
	}
	function refocus(id: string, target: 'link' | 'menu') {
		const row = root?.querySelector<HTMLElement>(`[data-fav-id="${CSS.escape(id)}"]`);
		const el = row?.querySelector<HTMLElement>(target === 'link' ? '[data-testid="favorite-link"]' : '[data-testid="favorite-menu-button"]');
		if (el) el.focus();
		else root?.querySelector<HTMLElement>('[data-testid="favorites-more"]')?.focus(); // it moved behind "More"
	}

	// ---- the "…" menu
	let menu = $state<{ id: string; x: number; y: number; top: number; opener: HTMLElement } | null>(null);
	const menuItem = $derived(menu ? all.find((p) => p.id === menu!.id) : undefined);
	const menuIndex = $derived(menu ? order.indexOf(menu.id) : -1);
	$effect(() => {
		if (menu && !menuItem) menu = null; // the page was un-starred or trashed elsewhere
	});

	function toggleMenu(f: PageSummary, e: MouseEvent) {
		const btn = e.currentTarget as HTMLElement;
		if (menu?.id === f.id) return closeMenu(true);
		const r = btn.getBoundingClientRect();
		menu = { id: f.id, x: r.left, y: r.bottom, top: r.top, opener: btn };
	}
	function closeMenu(restoreFocus: boolean) {
		const m = menu;
		menu = null;
		if (restoreFocus && m?.opener.isConnected) m.opener.focus();
	}
	function act(fn: (id: string) => void) {
		const id = menu?.id;
		if (!id) return;
		closeMenu(false);
		fn(id);
	}
	const moveBy = (id: string, delta: -1 | 1, target: 'link' | 'menu') => void commit(shift(order, id, delta), { id, target });
	async function remove(id: string) {
		const p = workspace.byId(id);
		if (!p) return;
		const i = order.indexOf(id);
		const neighbour = order[i + 1] ?? order[i - 1];
		try {
			await workspace.toggleFavorite(p);
		} catch (e) {
			fail(e);
			await workspace.refresh().catch(() => {});
		}
		await tick();
		if (neighbour) refocus(neighbour, 'link'); // focus would otherwise fall back to the page
	}

	// ---- the keyboard path on the link itself: Alt+Up / Alt+Down move the favorite
	function onLinkKeydown(e: KeyboardEvent, f: PageSummary) {
		if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
		e.preventDefault();
		moveBy(f.id, e.key === 'ArrowUp' ? -1 : 1, 'link');
	}

	// ---- drag and drop within the section (a different payload type than the page tree's, so the two never mix)
	let dragId = $state<string | null>(null);
	let over = $state<{ id: string; after: boolean } | null>(null);

	function dragStart(e: DragEvent, f: PageSummary) {
		if (!e.dataTransfer) return;
		dragId = f.id;
		e.dataTransfer.effectAllowed = 'move';
		e.dataTransfer.setData(DRAG_TYPE, f.id);
		closeMenu(false);
	}
	function dragEnd() {
		dragId = null;
		over = null;
	}
	function dragOver(e: DragEvent, f: PageSummary) {
		if (!dragId) return; // not a drag that started here (a file, a tree row, ...)
		if (dragId === f.id) {
			over = null;
			return;
		}
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		over = { id: f.id, after: e.clientY > r.top + r.height / 2 };
	}
	function drop(e: DragEvent) {
		const id = dragId;
		const target = over;
		dragEnd();
		if (!id || !target) return;
		e.preventDefault();
		void commit(moveRelative(order, id, target.id, target.after), { id, target: 'link' });
	}

	// ---- "More"
	let more = $state<DOMRect | null>(null);
	/** A favorite behind "More" cannot be reached by the menu or by drag: this brings it to the top, into the list. */
	function toTop(id: string) {
		more = null;
		const first = order[0];
		if (first && first !== id) void commit(moveRelative(order, id, first, false), { id, target: 'link' });
	}
	function toggleMore(e: MouseEvent) {
		more = more ? null : (e.currentTarget as HTMLElement).getBoundingClientRect();
	}
	$effect(() => {
		if (rest.length === 0) more = null;
	});
</script>

{#if all.length}
	<section bind:this={root} aria-labelledby="fav-heading" data-testid="favorites">
		<h2 id="fav-heading" class="px-2 pt-2 pb-1 {sectionLabel}">Favorites</h2>
		<ul class="m-0 list-none space-y-0.5 p-0">
			{#each shown as f (f.id)}
				<li
					class={[
						'group relative rounded-lg',
						rowHover,
						currentId === f.id && rowActive,
						dragId === f.id && 'opacity-50',
						over?.id === f.id && (over.after ? 'shadow-[inset_0_-2px_0_0_var(--accent)]' : 'shadow-[inset_0_2px_0_0_var(--accent)]')
					]}
					data-fav-id={f.id}
					data-testid="favorite-item"
					draggable="true"
					ondragstart={(e) => dragStart(e, f)}
					ondragover={(e) => dragOver(e, f)}
					ondrop={drop}
					ondragend={dragEnd}
				>
					<a
						href="/p/{f.id}"
						draggable="false"
						data-testid="favorite-link"
						aria-current={currentId === f.id ? 'page' : undefined}
						class="flex items-center gap-1.5 truncate rounded-lg py-1 pr-8 pl-2 text-[13px] {focusRing}"
						onkeydown={(e) => onLinkKeydown(e, f)}
					>
						<PageIcon icon={f.icon} kind={f.kind} />
						<span class="truncate">{f.title || 'Untitled'}</span>
					</a>
					<button
						type="button"
						class={[
							'absolute top-1/2 right-1 -translate-y-1/2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100',
							menu?.id === f.id && 'opacity-100',
							iconButton
						]}
						aria-label="Actions for {f.title || 'Untitled'}"
						aria-haspopup="menu"
						aria-expanded={menu?.id === f.id}
						data-testid="favorite-menu-button"
						onclick={(e) => toggleMenu(f, e)}
					>
						<MoreHorizontal size={13} aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>

		{#if rest.length}
			<div class="relative mt-0.5">
				<button
					type="button"
					class="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs text-muted {rowHover} {focusRing}"
					aria-haspopup="dialog"
					aria-expanded={more !== null}
					data-testid="favorites-more"
					onclick={toggleMore}
				>
					<MoreHorizontal size={13} aria-hidden="true" />
					<span>More</span>
					<span class="rounded-full bg-surface-alt px-1.5 py-0.5 text-[10px] font-medium text-muted" data-testid="favorites-more-count">{rest.length}</span>
				</button>
				{#if more}
					<FavoritesMore items={rest} {currentId} anchor={more} onclose={() => (more = null)} ontop={toTop} />
				{/if}
			</div>
		{/if}

		{#if notice}
			<p role="alert" class="mt-1 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-300" data-testid="favorites-notice">{notice}</p>
		{/if}

		{#if menu && menuItem}
			<FavoriteMenu
				label={menuItem.title || 'Untitled'}
				anchor={menu}
				canUp={menuIndex > 0}
				canDown={menuIndex >= 0 && menuIndex < order.length - 1}
				onclose={closeMenu}
				onmoveup={() => act((id) => moveBy(id, -1, 'menu'))}
				onmovedown={() => act((id) => moveBy(id, 1, 'menu'))}
				onremove={() => act((id) => void remove(id))}
			/>
		{/if}
	</section>
{/if}
