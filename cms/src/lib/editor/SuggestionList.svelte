<script lang="ts">
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import type { ListItem } from './suggestion-list.svelte.js';

	/**
	 * The list under the caret for `@` / `[[` (pages) and `:` (emoji). The editor keeps keyboard focus and points at the
	 * highlighted row with `aria-activedescendant`, so this is a plain listbox of options without roving focus.
	 */
	let {
		items,
		selected,
		listId,
		query,
		label,
		testid,
		emptyText,
		onpick,
		onhover
	}: {
		items: ListItem[];
		selected: number;
		listId: string;
		query: string;
		label: string;
		testid: string;
		emptyText: (query: string) => string;
		onpick: (index: number) => void;
		onhover: (index: number) => void;
	} = $props();

	let list: HTMLDivElement;
	// Keep the highlighted row in view while arrowing through a long list.
	$effect(() => {
		void selected;
		list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
	});
</script>

<div
	bind:this={list}
	id={listId}
	role="listbox"
	aria-label={label}
	data-testid="{testid}-menu"
	class="max-h-72 w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1 text-sm text-neutral-900 shadow-xl dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
>
	{#each items as item, i (item.id)}
		<button
			type="button"
			role="option"
			tabindex="-1"
			id="{listId}-{i}"
			aria-selected={i === selected}
			data-testid="{testid}-item"
			data-item={item.id}
			class="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left {i === selected ? 'bg-neutral-100 dark:bg-neutral-800' : ''}"
			onmousedown={(e) => e.preventDefault()}
			onclick={() => onpick(i)}
			onmousemove={() => i !== selected && onhover(i)}
		>
			<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-white text-lg dark:border-neutral-700 dark:bg-neutral-950" aria-hidden="true">
				{#if item.lead.type === 'page'}
					<PageIcon icon={item.lead.icon} kind={item.lead.kind} />
				{:else}
					{item.lead.char}
				{/if}
			</span>
			<span class="min-w-0">
				<span class="block truncate font-medium">{item.title}</span>
				{#if item.hint}<span class="block truncate text-xs text-neutral-600 dark:text-neutral-400">{item.hint}</span>{/if}
			</span>
		</button>
	{:else}
		<div class="px-3 py-2 text-neutral-600 dark:text-neutral-400" role="presentation" data-testid="{testid}-empty">{emptyText(query)}</div>
	{/each}
</div>
