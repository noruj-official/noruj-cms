<script lang="ts">
	// One board card. Quiet by default: the title (editable), the properties the view shows (read-only), an optional cover,
	// "Open", a visible "..." menu and a "Move card" list (the keyboard / touch way to change column). A mouse or pen drags the
	// card from any quiet part of it, a finger from the grip. All keyboard shortcuts are handled once, by the board.
	import { Layers, OctagonAlert } from '@lucide/svelte';
	import Select from '#lib/components/ui/Select.svelte';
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
	const sprint = $derived(row.sprint_id ? store.sprints.find((s) => s.id === row.sprint_id) ?? null : null);
	const blockedStatus = $derived(store.blockedStatusById.get(row.id));
</script>

<!-- A card is a keyboard stop of the board (arrows, ",", ".", Enter, Delete, "n" are handled on the board), and the pointer drags it from here. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<article
	class={[
		'relative overflow-hidden rounded-xl border bg-surface shadow-xs transition-all duration-150 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
		dragging
			? 'border-dashed border-accent/70 bg-accent-soft/20 opacity-45'
			: 'border-border hover:border-accent/40'
	]}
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
					class="flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-muted select-none max-sm:h-10 max-sm:w-8"
					data-drag-handle
					data-testid="card-grip"
					aria-hidden="true"
				>
					<svg viewBox="0 0 8 14" class="h-3.5 w-2" fill="currentColor"><circle cx="2" cy="2" r="1.1" /><circle cx="6" cy="2" r="1.1" /><circle cx="2" cy="7" r="1.1" /><circle cx="6" cy="7" r="1.1" /><circle cx="2" cy="12" r="1.1" /><circle cx="6" cy="12" r="1.1" /></svg>
				</span>
			{/if}
			{#if row.issue_key}
				<span class="shrink-0 rounded bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
					{row.issue_key}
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
				class="shrink-0 cursor-pointer rounded-md px-1.5 py-1 text-xs text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10 max-sm:px-2.5"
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

		{#if props.length > 0 || sprint || blockedStatus?.isBlocked}
			<div class="mt-1 space-y-1 px-2 pb-1">
				{#if sprint || blockedStatus?.isBlocked}
					<div class="flex flex-wrap items-center gap-1">
						{#if sprint}
							<span class="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
								<Layers size={10} aria-hidden="true" />
								<span class="truncate">{sprint.name}</span>
							</span>
						{/if}
						{#if blockedStatus?.isBlocked}
							<span
								class="inline-flex items-center gap-1 rounded-full border border-red-300/70 bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
								title="Blocked by {blockedStatus.blockedBy.length} {blockedStatus.blockedBy.length === 1 ? 'issue' : 'issues'}"
								data-testid="card-blocked-badge"
							>
								<OctagonAlert size={10} aria-hidden="true" />
								<span>Blocked</span>
							</span>
						{/if}
					</div>
				{/if}
				{#each props as p (p.id)}
					<CardValue property={p} {row} />
				{/each}
			</div>
		{/if}

		{#if canMove && !readonly}
			<div class="mt-1 px-1 pb-0.5">
				<Select
					value={colKey}
					options={columns.map((target) => ({ value: target.key, label: target.label }))}
					ariaLabel="Move card"
					size="sm"
					class="border-transparent bg-transparent text-muted hover:border-border hover:bg-surface-alt"
					onValueChange={(next) => {
						if (next && next !== colKey) onmove(row, colKey, next);
					}}
				/>
			</div>
		{/if}
	</div>
</article>
