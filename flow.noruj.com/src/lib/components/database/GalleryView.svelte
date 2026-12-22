<script lang="ts">
	import { Layers, X } from '@lucide/svelte';
	import type { RowSummary, View } from '#lib/db/types.js';
	import { iconFileKey } from '#lib/page-icon.js';
	import { COVER_PRESETS, type CoverPreset } from '#lib/page-settings.js';
	import { COVER_CLASS } from '../page/covers.js';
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
	const gridCols = $derived(
		view.cardSize === 'sm'
			? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
			: view.cardSize === 'lg'
				? 'grid-cols-1 sm:grid-cols-2'
				: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
	);

	function cardCover(row: RowSummary): { kind: 'preset'; cls: string } | { kind: 'file'; key: string } | null {
		if (view.cover && view.cover !== 'page') {
			const val = row.props[view.cover];
			if (Array.isArray(val) && typeof val[0] === 'string') {
				const key = iconFileKey(val[0]);
				if (key) return { kind: 'file', key };
			}
		}
		if (row.cover) {
			if ((COVER_PRESETS as readonly string[]).includes(row.cover)) return { kind: 'preset', cls: COVER_CLASS[row.cover as CoverPreset] };
			const key = iconFileKey(row.cover);
			if (key) return { kind: 'file', key };
		}
		return null;
	}
</script>

<div data-testid="gallery-view" data-view={view.id}>
	{#if renderedRows.length === 0}
		<p class="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
			{store.rows.length === 0 ? 'No items yet. Click New to add one.' : 'No items match this view.'}
		</p>
	{:else}
		<div class="grid gap-3 {gridCols}">
			{#each renderedRows as row (row.id)}
				{const cov = $derived(cardCover(row))}
				{const sprint = $derived(row.sprint_id ? store.sprints.find((s) => s.id === row.sprint_id) ?? null : null)}
				<article
					class="flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-sm"
					data-testid="gallery-card"
					data-row-id={row.id}
				>
					{#if cov?.kind === 'preset'}
						<div class="h-24 w-full {cov.cls}"></div>
					{:else if cov?.kind === 'file'}
						<img src="/api/files/{cov.key}" alt="" class="h-24 w-full object-cover" />
					{/if}
					<div class="flex flex-1 flex-col gap-1.5 p-3">
						<div class="flex items-start justify-between gap-2">
							<button
								type="button"
								class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left font-medium text-text hover:text-accent hover:underline"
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
							{#if !readonly}
								<button
									type="button"
									class="inline-flex cursor-pointer items-center justify-center rounded p-1 text-muted transition-colors hover:bg-surface-alt hover:text-red-600 dark:hover:text-red-400"
									aria-label="Delete card"
									onclick={() => store.deleteRows([row.id])}
								>
									<X size={12} aria-hidden="true" />
								</button>
							{/if}
						</div>
						{#if sprint}
							<span class="inline-flex w-fit items-center gap-1 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
								<Layers size={10} aria-hidden="true" />
								<span class="truncate">{sprint.name}</span>
							</span>
						{/if}
						{#each cardProps as cp (cp.id)}
							<div class="min-w-0 text-xs">
								<Cell {store} property={cp} {row} variant="card" />
							</div>
						{/each}
					</div>
				</article>
			{/each}
		</div>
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
