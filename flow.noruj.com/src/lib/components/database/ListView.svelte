<script lang="ts">
	import { Layers, X } from '@lucide/svelte';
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
		<p class="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
			{store.rows.length === 0 ? 'No items yet. Click New to add one.' : 'No items match this view.'}
		</p>
	{:else}
		<ul class="divide-y divide-border rounded-xl border border-border bg-surface shadow-xs">
			{#each renderedRows as row (row.id)}
				<li
					animate:flip={{ duration: 220, easing: cubicOut }}
					class="flex flex-wrap items-center gap-2 px-3 py-2 transition-colors hover:bg-surface-alt/50"
					data-testid="list-row"
					data-row-id={row.id}
				>
					<button
						type="button"
						class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-sm font-medium text-text hover:text-accent hover:underline"
						onclick={() => store.openRow(row.id)}
						data-testid="open-row"
					>
						{#if row.icon}<PageIcon icon={row.icon} />{/if}
						{#if row.issue_key}
							<span class="shrink-0 rounded bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
								{row.issue_key}
							</span>
						{/if}
						<span class="truncate">{(row.props[titleProp.id] as string) || 'Untitled'}</span>
					</button>
					<div class="flex flex-wrap items-center gap-2 text-xs">
						{const sprint = $derived(row.sprint_id ? store.sprints.find((s) => s.id === row.sprint_id) ?? null : null)}
						{#if sprint}
							<span class="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
								<Layers size={10} aria-hidden="true" />
								<span class="truncate">{sprint.name}</span>
							</span>
						{/if}
						{#each cardProps as cp (cp.id)}
							<div class="max-w-[10rem] min-w-0">
								<Cell {store} property={cp} {row} variant="card" />
							</div>
						{/each}
						{#if !readonly}
							<button
								type="button"
								class="inline-flex cursor-pointer items-center justify-center rounded p-1 text-muted transition-colors hover:bg-surface-alt hover:text-red-600 dark:hover:text-red-400"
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
		<div class="mt-3 flex items-center justify-between text-xs text-muted">
			<span>Showing {renderedRows.length} of {visibleRows.length} items</span>
			<button
				type="button"
				class="cursor-pointer rounded-md border border-border bg-surface px-2.5 py-1 text-text hover:bg-surface-alt"
				onclick={() => (renderLimit += PAGE_SIZE)}
				data-testid="db-show-more"
			>
				Show more
			</button>
		</div>
	{/if}
</div>
