<script lang="ts">
	// One board card. Quiet by default: the title (editable), the properties the view shows (read-only), an optional cover,
	// "Open", a visible "..." menu and a "Move card" list (the keyboard / touch way to change column). A mouse or pen drags the
	// card from any quiet part of it, a finger from the grip. All keyboard shortcuts are handled once, by the board.
	import type { Property, RowSummary } from '#lib/db/types.js';
	import type { DatabaseStore } from '../store.svelte.js';
	import { cellInput } from '../styles.js';
	import { cardCover } from './cover.js';
	import CardMenu from './CardMenu.svelte';
	import CardValue from './CardValue.svelte';
	import { COVER_HEIGHT, type CardSize } from './helpers.js';
	import type { BoardDnd } from './dnd.svelte.js';

	let {
		store,
		row,
		colKey,
		columns,
		props,
		size,
		coverProp,
		canMove,
		dragging,
		dnd,
		onmove,
		ondelete,
		onduplicate
	}: {
		store: DatabaseStore;
		row: RowSummary;
		colKey: string;
		columns: { key: string; label: string }[];
		props: Property[];
		size: CardSize;
		coverProp: string | undefined;
		canMove: boolean;
		dragging: boolean;
		dnd: BoardDnd;
		onmove: (row: RowSummary, from: string, to: string) => void;
		ondelete: (row: RowSummary, colKey: string) => void;
		onduplicate: (row: RowSummary) => void;
	} = $props();

	const readonly = $derived(store.readOnly);
	const title = $derived(typeof row.props[store.titleProperty.id] === 'string' ? (row.props[store.titleProperty.id] as string) : '');
	const cover = $derived(cardCover(row, { cover: coverProp }));
</script>

<!-- A card is a keyboard stop of the board (arrows, ",", ".", Enter, Delete, "n" are handled on the board), and the pointer drags it from here. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<article
	class="relative overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-800 {dragging
		? 'opacity-40'
		: ''}"
	tabindex="0"
	draggable="false"
	aria-label={title || 'Untitled'}
	data-testid="card"
	data-row-id={row.id}
	onpointerdown={(e) => dnd.begin(e, { kind: 'card', rowId: row.id, fromKey: colKey, label: title || 'Untitled' })}
	ondragstart={(e) => e.preventDefault()}
>
	{#if cover?.kind === 'preset'}
		<div class="w-full {COVER_HEIGHT[size]} {cover.cls}" data-testid="card-cover"></div>
	{:else if cover?.kind === 'file'}
		<img src="/api/files/{cover.key}" alt="" draggable="false" class="pointer-events-none w-full object-cover {COVER_HEIGHT[size]}" data-testid="card-cover" />
	{/if}

	<div class="p-1.5">
		<div class="flex items-center gap-0.5">
			{#if !readonly}
				<span
					class="flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-neutral-600 select-none max-sm:h-10 max-sm:w-8 dark:text-neutral-400"
					data-drag-handle
					data-testid="card-grip"
					aria-hidden="true"
				>
					<svg viewBox="0 0 8 14" class="h-3.5 w-2" fill="currentColor"><circle cx="2" cy="2" r="1.1" /><circle cx="6" cy="2" r="1.1" /><circle cx="2" cy="7" r="1.1" /><circle cx="6" cy="7" r="1.1" /><circle cx="2" cy="12" r="1.1" /><circle cx="6" cy="12" r="1.1" /></svg>
				</span>
			{/if}
			<input
				class={cellInput}
				placeholder="Untitled"
				value={title}
				{readonly}
				aria-label="Card title"
				onchange={(e) => store.setCell(row.id, store.titleProperty.id, e.currentTarget.value.trim() || null)}
			/>
			<button
				type="button"
				class="shrink-0 rounded-md px-1.5 py-1 text-xs text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 max-sm:px-2.5 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
				aria-label="Open row"
				onclick={() => store.openRow(row.id)}
				data-testid="open-row"
			>
				Open
			</button>
			{#if !readonly}
				<CardMenu onopen={() => store.openRow(row.id)} onduplicate={() => onduplicate(row)} ondelete={() => ondelete(row, colKey)} />
			{/if}
		</div>

		{#if props.length > 0}
			<div class="mt-1 space-y-1 px-2 pb-1">
				{#each props as p (p.id)}
					<CardValue property={p} {row} />
				{/each}
			</div>
		{/if}

		{#if canMove}
			<div class="mt-1 px-1">
				<select
					class="w-full min-w-0 rounded border-0 bg-transparent px-1 py-0.5 text-xs text-neutral-600 max-sm:min-h-10 dark:bg-neutral-800 dark:text-neutral-400"
					aria-label="Move card"
					disabled={readonly}
					value={colKey}
					onchange={(e) => onmove(row, colKey, e.currentTarget.value)}
				>
					{#each columns as target (target.key)}
						<option value={target.key}>{target.label}</option>
					{/each}
				</select>
			</div>
		{/if}
	</div>
</article>
