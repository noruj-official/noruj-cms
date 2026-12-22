<script lang="ts">
	import type { SlashItem } from './slash-items.js';

	let {
		items,
		selected,
		listId,
		query,
		onpick,
		onhover
	}: { items: SlashItem[]; selected: number; listId: string; query: string; onpick: (index: number) => void; onhover: (index: number) => void } = $props();

	let list: HTMLDivElement;
	// Keep the highlighted row in view while arrowing through a long list.
	$effect(() => {
		void selected; // re-run whenever the highlight moves
		list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
	});
</script>

<div
	bind:this={list}
	id={listId}
	role="listbox"
	aria-label="Insert a block"
	data-testid="slash-menu"
	class="max-h-72 w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1 text-sm text-neutral-900 shadow-xl dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
>
	{#each items as item, i (item.id)}
		<button
			type="button"
			role="option"
			tabindex="-1"
			id="{listId}-{item.id}"
			aria-selected={i === selected}
			data-testid="slash-item"
			data-item={item.id}
			class="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left {i === selected ? 'bg-neutral-100 dark:bg-neutral-800' : ''}"
			onmousedown={(e) => e.preventDefault()}
			onclick={() => onpick(i)}
			onmousemove={() => i !== selected && onhover(i)}
		>
			<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-white text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200" aria-hidden="true">{item.icon}</span>
			<span class="min-w-0">
				<span class="block truncate font-medium">{item.title}</span>
				<span class="block truncate text-xs text-neutral-600 dark:text-neutral-400">{item.hint}</span>
			</span>
		</button>
	{:else}
		<div class="px-3 py-2 text-neutral-600 dark:text-neutral-400" role="presentation" data-testid="slash-empty">No blocks match "{query}"</div>
	{/each}
</div>
