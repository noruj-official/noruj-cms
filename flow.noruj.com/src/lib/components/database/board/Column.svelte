<script lang="ts">
	// One board column: header (grip, name, count, add-at-top, "..." menu), its cards, and "New" at the bottom. The name turns
	// into a field while it is renamed. A mouse or pen drags the column from the quiet part of its header, a finger from the grip.
	import { Plus } from '@lucide/svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import type { Group } from '#lib/db/group.js';
	import type { Color, Property, RowSummary } from '#lib/db/types.js';
	import { CHIP } from '../chips.js';
	import type { DatabaseStore } from '../store.svelte.js';
	import Card from './Card.svelte';
	import ColumnMenu from './ColumnMenu.svelte';
	import type { BoardDnd } from './dnd.svelte.js';
	import { COLUMN_WIDTH, isNoopDrop, type CardSize } from './helpers.js';
	import { menuButton } from './menu-styles.js';

	let {
		store,
		col,
		columns,
		props,
		size,
		coverProp,
		editable,
		canMove,
		canRename,
		position,
		count,
		renaming,
		dnd,
		cardDropIndex,
		columnDropBefore,
		columnDropAfter,
		onstartrename,
		onrename,
		oncolor,
		onhide,
		onshift,
		ondeletecolumn,
		onadd,
		onmove,
		ondelete,
		onduplicate
	}: {
		store: DatabaseStore;
		col: Group<RowSummary>;
		columns: { key: string; label: string }[];
		props: Property[];
		size: CardSize;
		coverProp: string | undefined;
		/** the database can be changed (not locked / trashed) */
		editable: boolean;
		/** cards can be moved to another column / created inside this one (the grouped value can be written) */
		canMove: boolean;
		/** the grouping is by select / multi-select: this column is an option that can be renamed, recoloured and deleted */
		canRename: boolean;
		/** 0-based place among the visible columns, and how many there are */
		position: number;
		count: number;
		renaming: boolean;
		dnd: BoardDnd;
		/** the slot a dragged card would land in inside this column, or null */
		cardDropIndex: number | null;
		columnDropBefore: boolean;
		columnDropAfter: boolean;
		onstartrename: (key: string) => void;
		/** the rename field was finished: the new text, or null to keep the old name; `refocus` = by keyboard (focus goes back to the menu button) */
		onrename: (key: string, name: string | null, refocus: boolean) => void;
		oncolor: (key: string, color: Color) => void;
		onhide: (key: string) => void;
		onshift: (key: string, dir: -1 | 1) => void;
		ondeletecolumn: (key: string) => void;
		onadd: (key: string, where: 'top' | 'bottom') => void;
		onmove: (row: RowSummary, from: string, to: string) => void;
		ondelete: (row: RowSummary, colKey: string) => void;
		onduplicate: (row: RowSummary) => void;
	} = $props();

	const isNone = $derived(col.key === 'none');
	const dragged = $derived(dnd.drag?.kind === 'column' && dnd.drag.key === col.key);
	const over = $derived(dnd.drag?.kind === 'card' && dnd.drag.overKey === col.key && dnd.drag.fromKey !== col.key);
	const overSame = $derived(dnd.drag?.kind === 'card' && dnd.drag.overKey === col.key && dnd.drag.fromKey === col.key);
	const focusAndSelect = (node: HTMLInputElement) => {
		node.focus();
		node.select();
	};
	const indicator = 'pointer-events-none absolute z-10 rounded-full bg-accent shadow-[0_0_0_2px_var(--surface)]';
</script>

<section
	class={[
		'relative shrink-0 rounded-xl border p-2 transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
		COLUMN_WIDTH[size],
		over
			? 'border-accent bg-accent-soft/35 ring-2 ring-accent/50 ring-inset'
			: overSame
				? 'border-accent/40 bg-surface-alt'
				: 'border-border/60 bg-surface-alt',
		dragged && 'opacity-45 ring-2 ring-accent/40 ring-dashed'
	]}
	tabindex="-1"
	aria-label={col.label}
	data-testid="column-{col.key}"
	data-col-key={col.key}
>
	{#if columnDropBefore}
		<span class="{indicator} inset-y-1 -left-[7px] w-1" data-testid="column-drop-indicator" aria-hidden="true"></span>
	{/if}
	{#if columnDropAfter}
		<span class="{indicator} inset-y-1 -right-[7px] w-1" data-testid="column-drop-indicator" aria-hidden="true"></span>
	{/if}

	<div
		class="mb-2 flex min-h-8 items-center gap-1 px-0.5 text-sm font-medium max-sm:min-h-10"
		role="presentation"
		onpointerdown={(e) => dnd.begin(e, { kind: 'column', key: col.key, label: col.label })}
		data-testid="column-header-{col.key}"
	>
		{#if editable}
			<span
				class="flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-muted select-none max-sm:h-10 max-sm:w-8"
				data-drag-handle
				data-testid="column-grip"
				aria-hidden="true"
			>
				<svg viewBox="0 0 8 14" class="h-3.5 w-2" fill="currentColor"><circle cx="2" cy="2" r="1.1" /><circle cx="6" cy="2" r="1.1" /><circle cx="2" cy="7" r="1.1" /><circle cx="6" cy="7" r="1.1" /><circle cx="2" cy="12" r="1.1" /><circle cx="6" cy="12" r="1.1" /></svg>
			</span>
		{/if}
		{#if renaming}
			<input
				class="min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1 text-sm text-text focus:ring-1 focus:ring-accent"
				value={col.label}
				maxlength="100"
				aria-label="Column name"
				data-testid="column-rename-input"
				{@attach focusAndSelect}
				onkeydown={(e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						onrename(col.key, e.currentTarget.value, true);
					} else if (e.key === 'Escape') {
						e.preventDefault();
						e.stopPropagation();
						onrename(col.key, null, true);
					}
				}}
				onblur={(e) => onrename(col.key, e.currentTarget.value, false)}
			/>
		{:else}
			<h3 class="flex min-w-0 flex-1 items-center gap-2">
				<span class="min-w-0 truncate rounded-full px-2 py-0.5 text-xs {CHIP[col.color ?? 'gray']}" data-testid="column-title">{col.label}</span>
				<span class="shrink-0 text-xs text-muted" data-testid="column-count">{col.rows.length}</span>
			</h3>
		{/if}
		{#if editable}
			{#if canMove}
				<button
					type="button"
					class={menuButton}
					aria-label="Add a card at the top of {col.label}"
					onclick={() => onadd(col.key, 'top')}
					data-testid="add-card-top-{col.key}"
				>
					<Plus size={14} aria-hidden="true" />
				</button>
			{/if}
			<ColumnMenu
				label={col.label}
				color={col.color}
				canRename={canRename && !isNone}
				canDelete={canRename && !isNone}
				canLeft={position > 0}
				canRight={position < count - 1}
				onrename={() => onstartrename(col.key)}
				oncolor={(c) => oncolor(col.key, c)}
				onhide={() => onhide(col.key)}
				onmove={(dir) => onshift(col.key, dir)}
				ondelete={() => ondeletecolumn(col.key)}
			/>
		{/if}
	</div>

	<div class="relative min-h-10 space-y-2" data-testid="column-cards-{col.key}">
		{#if col.rows.length === 0 && cardDropIndex === 0}
			<span class="{indicator} inset-x-0 top-1 h-1" data-testid="card-drop-indicator" aria-hidden="true"></span>
			<div class="flex h-12 items-center justify-center rounded-lg border border-dashed border-accent/60 bg-accent-soft/40 text-xs font-medium text-accent">
				Drop here
			</div>
		{/if}
		{#each col.rows as row, i (row.id)}
			<div class="relative" animate:flip={{ duration: 220, easing: cubicOut }}>
				{#if cardDropIndex === i}
					<span class="{indicator} inset-x-0 -top-[5px] h-1" data-testid="card-drop-indicator" aria-hidden="true"></span>
				{/if}
				<Card
					{store}
					{row}
					colKey={col.key}
					{columns}
					{props}
					{size}
					{coverProp}
					{canMove}
					dragging={dnd.drag?.kind === 'card' && dnd.drag.rowId === row.id && dnd.drag.fromKey === col.key}
					{dnd}
					{onmove}
					{ondelete}
					{onduplicate}
				/>
				{#if cardDropIndex === col.rows.length && i === col.rows.length - 1}
					<span class="{indicator} inset-x-0 -bottom-[5px] h-1" data-testid="card-drop-indicator" aria-hidden="true"></span>
				{/if}
			</div>
		{/each}
		{#if col.rows.length === 0}
			{#if cardDropIndex === 0}
				<span class="{indicator} inset-x-0 top-0 h-1" data-testid="card-drop-indicator" aria-hidden="true"></span>
			{:else if !editable}
				<p class="px-2 py-1 text-xs text-muted">No cards</p>
			{/if}
		{/if}
	</div>

	{#if editable && canMove}
		<button
			type="button"
			class="mt-2 inline-flex w-full items-center gap-1 rounded-md px-2 py-1 text-left text-sm text-muted hover:bg-surface hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10"
			onclick={() => onadd(col.key, 'bottom')}
			data-testid="add-card-{col.key}"
		>
			<Plus size={14} aria-hidden="true" />
			New
		</button>
	{/if}
</section>
