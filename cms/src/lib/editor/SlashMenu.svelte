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
	class="max-h-72 w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-border bg-surface p-1 text-sm text-text shadow-xl"
>
	{#each items as item, i (item.id)}
		{const active = $derived(i === selected)}
		<button
			type="button"
			role="option"
			tabindex="-1"
			id="{listId}-{item.id}"
			aria-selected={active}
			data-testid="slash-item"
			data-item={item.id}
			class={[
				'flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors',
				active ? 'bg-accent-soft text-accent' : 'text-text hover:bg-surface-alt'
			]}
			onmousedown={(e) => e.preventDefault()}
			onclick={() => onpick(i)}
			onmousemove={() => !active && onhover(i)}
		>
			<span
				class={[
					'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-xs font-semibold',
					active ? 'border-accent/25 bg-surface text-accent' : 'border-border bg-surface-alt text-text'
				]}
				aria-hidden="true"
			>{item.icon}</span>
			<span class="min-w-0">
				<span class="block truncate font-medium">{item.title}</span>
				<span class={['block truncate text-xs', active ? 'text-accent/80' : 'text-muted']}>{item.hint}</span>
			</span>
		</button>
	{:else}
		<div class="px-3 py-2 text-muted" role="presentation" data-testid="slash-empty">No blocks match "{query}"</div>
	{/each}
</div>
