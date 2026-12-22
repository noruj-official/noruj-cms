<script lang="ts">
	import { X } from '@lucide/svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import type { View } from '#lib/db/types.js';
	import PageIcon from '../page/PageIcon.svelte';
	import Cell from './cells/Cell.svelte';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	const PAGE_SIZE = 200;
	let renderLimit = $state(PAGE_SIZE);

	const readonly = $derived(store.readOnly);
	const titleProp = $derived(store.titleProperty);
	const visibleRows = $derived(store.visibleRows);
	const renderedRows = $derived(visibleRows.slice(0, renderLimit));
	const cardProps = $derived.by(() => {
		const ids = view.cardProps ?? store.visibleProperties.filter((p) => p.type !== 'title').slice(0, 3).map((p) => p.id);
		return ids.map((id) => store.propertyById(id)).filter((p): p is NonNullable<typeof p> => !!p && p.type !== 'title');
	});
</script>

<div data-testid="list-view" data-view={view.id}>
	{#if renderedRows.length === 0}
		<p class="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
			{store.rows.length === 0 ? 'No rows yet.' : 'No rows match this view.'}
		</p>
	{:else}
		<ul class="divide-y divide-border rounded-xl border border-border bg-surface shadow-sm">
			{#each renderedRows as row (row.id)}
				<li
					animate:flip={{ duration: 220, easing: cubicOut }}
					class="flex flex-wrap items-center gap-2 px-3 py-2 transition-colors hover:bg-surface-alt/50"
					data-testid="list-row"
					data-row-id={row.id}
				>
					<button
						type="button"
						class="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-neutral-900 hover:underline dark:text-neutral-100"
						onclick={() => store.openRow(row.id)}
						data-testid="open-row"
					>
						{#if row.icon}<PageIcon icon={row.icon} />{/if}
						<span class="truncate">{(row.props[titleProp.id] as string) || 'Untitled'}</span>
					</button>
					<div class="flex flex-wrap items-center gap-2 text-xs">
						{#each cardProps as cp (cp.id)}
							<div class="max-w-[10rem] min-w-0">
								<Cell {store} property={cp} {row} variant="card" />
							</div>
						{/each}
						{#if !readonly}
							<button
								type="button"
								class="inline-flex items-center justify-center rounded p-1 text-neutral-600 hover:text-red-600 dark:text-neutral-400"
								aria-label="Delete row"
								onclick={() => store.deleteRows([row.id])}
							>
								<X size={12} aria-hidden="true" />
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	{#if visibleRows.length > renderedRows.length}
		<div class="mt-3 flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
			<span>Showing {renderedRows.length} of {visibleRows.length} rows</span>
			<button
				type="button"
				class="rounded-md border border-neutral-300 px-2.5 py-1 text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800"
				onclick={() => (renderLimit += PAGE_SIZE)}
				data-testid="db-show-more"
			>
				Show more
			</button>
		</div>
	{/if}
</div>
