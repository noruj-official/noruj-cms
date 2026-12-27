<script lang="ts">
	import { ChevronRight, Lock, MoreHorizontal, Plus, Trash2 } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { workspace } from '#lib/workspace.svelte.js';
	import type { PageSummary } from '#lib/schemas.js';
	import RenameInput from './tree/RenameInput.svelte';
	import { getTree } from './tree/controller.svelte.js';
	import TreeItem from './TreeItem.svelte';

	let {
		item,
		depth = 0,
		currentId,
		setSize = 1,
		posInSet = 1
	}: { item: PageSummary; depth?: number; currentId: string | null; setSize?: number; posInSet?: number } = $props();

	const ctl = getTree();
	let rowEl = $state<HTMLElement | null>(null);

	const kids = $derived(workspace.childrenOf(item.id));
	const open = $derived(kids.length > 0 && ctl.isOpen(item.id));
	const renaming = $derived(ctl.renamingId === item.id);
	const label = $derived(item.title || 'Untitled');
	const isTabStop = $derived(ctl.tabStop === item.id);
	// The row buttons show on hover; they also show while keyboard focus is in this row or its menu is open.
	const showActions = $derived((ctl.treeFocused && ctl.focusId === item.id) || ctl.menu?.id === item.id);
	const ring = $derived(ctl.treeFocused && ctl.focusVisible && ctl.focusId === item.id && !renaming);
	const drop = $derived(ctl.drop?.id === item.id ? ctl.drop.zone : null);

	const smallButton =
		'grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors duration-100 hover:bg-surface hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
	const hoverOnly = (always = false) =>
		showActions || always
			? 'opacity-100'
			: 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity duration-150';

	async function addChild() {
		await ctl.addChild(item.id);
	}
	function openMenuFromButton(e: MouseEvent) {
		const btn = e.currentTarget as HTMLElement;
		if (ctl.menu?.id === item.id) return ctl.closeMenu();
		const r = btn.getBoundingClientRect();
		ctl.openMenu(item.id, { x: r.left, y: r.bottom, top: r.top }, btn);
	}
	function onContextMenu(e: MouseEvent) {
		e.preventDefault();
		if (ctl.menu?.id === item.id) return; // the keyboard already opened it (the Menu key fires this event as well)
		ctl.openMenu(item.id, { x: e.clientX, y: e.clientY }, e.currentTarget as HTMLElement);
	}
</script>

<div
	role="treeitem"
	tabindex={isTabStop ? 0 : -1}
	aria-level={depth + 1}
	aria-setsize={setSize}
	aria-posinset={posInSet}
	aria-expanded={kids.length > 0 ? open : undefined}
	aria-selected={currentId === item.id}
	aria-label={label}
	data-tree-id={item.id}
	class="outline-none"
	oncontextmenu={onContextMenu}
>
	<div
		bind:this={rowEl}
		class={[
			'group relative flex h-[30px] items-center gap-1.5 rounded-lg pr-1 pl-1.5 text-[13px] transition-colors duration-150',
			currentId === item.id
				? 'bg-surface-alt font-medium text-text shadow-[inset_0_0_0_1px_var(--border)]'
				: 'text-muted hover:bg-surface-alt/70 hover:text-text',
			ring && 'ring-1 ring-accent ring-inset',
			drop === 'inside' && 'bg-accent-soft ring-1 ring-accent ring-inset',
			drop === 'before' && 'shadow-[inset_0_2px_0_0_var(--accent)]',
			drop === 'after' && 'shadow-[inset_0_-2px_0_0_var(--accent)]',
			ctl.dragId === item.id && 'opacity-50'
		]}
		role="presentation"
		data-testid="tree-item"
		data-row
		data-page-id={item.id}
		data-drop={drop}
		draggable={!renaming}
		ondragstart={(e) => ctl.dragStart(e, item)}
		ondragover={(e) => rowEl && ctl.dragOver(e, item, rowEl)}
		ondrop={(e) => rowEl && ctl.dropOn(e, item, rowEl)}
		ondragend={() => ctl.dragEnd()}
	>
		{#if kids.length > 0}
			<button
				type="button"
				tabindex="-1"
				class={['grid', smallButton]}
				aria-label={open ? 'Collapse' : 'Expand'}
				data-testid="tree-toggle"
				onclick={() => ctl.toggle(item.id)}
			>
				<ChevronRight size={13} class={['transition-transform duration-150', open && 'rotate-90']} aria-hidden="true" />
			</button>
		{/if}
		{#if renaming}
			<PageIcon icon={item.icon} kind={item.kind} class="shrink-0" />
			<RenameInput value={item.title} oncommit={(t) => ctl.commitRename(item.id, t)} oncancel={() => ctl.cancelRename()} />
		{:else}
			<a
				href="/p/{item.id}"
				draggable="false"
				tabindex="-1"
				aria-current={currentId === item.id ? 'page' : undefined}
				class="flex min-w-0 flex-1 items-center gap-1.5 truncate"
				ondblclick={(e) => {
					e.preventDefault();
					ctl.startRename(item.id);
				}}
			>
				<PageIcon icon={item.icon} kind={item.kind} />
				<span class="truncate">{item.title || 'Untitled'}</span>
			</a>
		{/if}
		{#if item.locked && !renaming}
			<span class="shrink-0 px-0.5 text-muted" title="Locked" aria-label="Locked" data-testid="tree-lock-icon">
				<Lock size={11} aria-hidden="true" />
			</span>
		{/if}
		{#if !renaming}
			<button type="button" tabindex="-1" class={[hoverOnly(), smallButton]} aria-label="Add a page inside" title="Add a page inside" onclick={addChild}>
				<Plus size={13} aria-hidden="true" />
			</button>
		{/if}
		{#if !renaming}
			<button type="button" tabindex="-1" class={[hoverOnly(), smallButton]} aria-label="Move to trash" title="Move to trash" onclick={() => ctl.trash(item.id)}>
				<Trash2 size={12} aria-hidden="true" />
			</button>
			<button
				type="button"
				tabindex={isTabStop ? 0 : -1}
				class={[hoverOnly(), 'pointer-coarse:grid', smallButton]}
				aria-label="Page actions"
				aria-haspopup="menu"
				aria-expanded={ctl.menu?.id === item.id}
				title="Page actions"
				data-testid="page-menu-button"
				onclick={openMenuFromButton}
			>
				<MoreHorizontal size={13} aria-hidden="true" />
			</button>
		{/if}
	</div>
	{#if open}
		<div
			role="group"
			transition:slide={{ duration: 150, easing: cubicOut }}
			class="ml-3 space-y-px border-l border-border/75 pl-2"
		>
			{#each kids as child, i (child.id)}
				<TreeItem item={child} depth={depth + 1} {currentId} setSize={kids.length} posInSet={i + 1} />
			{/each}
		</div>
	{/if}
</div>
