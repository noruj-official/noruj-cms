<script lang="ts">
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import { dbApi } from '#lib/api.js';
	import { LIMITS, type Property, type RowSummary } from '#lib/db/types.js';
	import type { DatabaseStore } from '../store.svelte.js';

	let {
		store,
		property,
		row,
		variant = 'grid'
	}: { store: DatabaseStore; property: Property; row: RowSummary; variant?: 'grid' | 'form' | 'card' } = $props();

	let open = $state(false);
	let targetRows = $state<RowSummary[]>([]);
	let loadedDb = $state<string | null>(null);
	let query = $state('');

	const targetDbId = $derived(property.config?.databaseId);
	const chosen = $derived<string[]>(Array.isArray(row.props[property.id]) ? (row.props[property.id] as string[]) : []);
	const readonly = $derived(store.readOnly);

	const effectiveRows = $derived(targetDbId === store.pageId ? store.rows : targetRows);
	const titleById = $derived(new Map(effectiveRows.map((r) => [r.id, (r.props.title as string) || 'Untitled'])));
	/** The linked rows are known (the target database is loaded): an id that is not among them points at a deleted row. */
	const targetKnown = $derived(targetDbId === store.pageId || (!!targetDbId && loadedDb === targetDbId));
	const filtered = $derived(
		query.trim()
			? effectiveRows.filter((r) => ((r.props.title as string) || 'Untitled').toLowerCase().includes(query.trim().toLowerCase()))
			: effectiveRows
	);

	async function ensureLoaded() {
		if (!targetDbId || targetDbId === store.pageId || loadedDb === targetDbId) return;
		try {
			targetRows = await dbApi.listRows(targetDbId);
			loadedDb = targetDbId;
		} catch {
			targetRows = [];
		}
	}

	$effect(() => {
		if (chosen.length > 0 && targetDbId && targetDbId !== store.pageId && loadedDb !== targetDbId) {
			void ensureLoaded();
		}
	});

	function handleOpenChange(next: boolean) {
		if (next && !readonly && targetDbId) {
			open = true;
			void ensureLoaded();
		} else {
			open = false;
		}
	}

	function toggleRow(id: string) {
		if (readonly) return;
		// Ids of deleted rows are dropped on the way: the server refuses a relation to a row that does not exist.
		const live = targetKnown ? chosen.filter((x) => titleById.has(x)) : chosen;
		const next = live.includes(id) ? live.filter((x) => x !== id) : live.length < LIMITS.relationRows ? [...live, id] : live;
		store.setCell(row.id, property.id, next.length ? next : null);
	}
</script>

<Popover.Root {open} onOpenChange={handleOpenChange}>
	<Popover.Trigger
		type="button"
		disabled={readonly || !targetDbId}
		aria-label={property.name}
		class="{variant === 'form'
			? 'w-full rounded-md border border-border px-2 py-1.5 text-left text-sm'
			: 'w-full truncate rounded px-2 py-1.5 text-left text-sm hover:bg-surface-alt'} text-text focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
		data-testid="cell-{property.id}"
	>
		{#if !targetDbId}
			<span class="text-xs text-muted">No target DB</span>
		{:else if chosen.length === 0}
			<span class="text-muted">{readonly ? '' : 'Link rows...'}</span>
		{:else}
			{#each chosen as id, i (id)}
				{#if titleById.has(id)}<span>{titleById.get(id)}</span>{:else if targetKnown}<span class="text-muted italic" title="This row no longer exists" data-testid="rel-dangling">Deleted row</span>{:else}<span>Row</span>{/if}{i < chosen.length - 1 ? ', ' : ''}
			{/each}
		{/if}
	</Popover.Trigger>

	{#if !readonly && targetDbId}
		<Popover.Portal>
			<Popover.Content forceMount side="bottom" align="start" sideOffset={4} collisionPadding={12}>
				{#snippet child({ wrapperProps, props, open: isOpen })}
					{#if isOpen}
						<div {...wrapperProps}>
							<div
								{...props}
								transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
								class="z-50 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-surface p-2 text-xs text-text shadow-lg outline-none"
								role="dialog"
								aria-label="Link {property.name}"
								data-testid="db-relation-popover"
							>
								<input
									type="search"
									class="mb-2 w-full rounded border border-border bg-surface px-2 py-1 text-xs text-text placeholder:text-muted focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
									placeholder="Search rows..."
									bind:value={query}
								/>
								<div class="max-h-48 space-y-1 overflow-y-auto">
									{#each filtered as r (r.id)}
										<label class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-surface-alt">
											<Checkbox checked={chosen.includes(r.id)} onCheckedChange={() => toggleRow(r.id)} />
											<span class="truncate">{(r.props.title as string) || 'Untitled'}</span>
										</label>
									{:else}
										<p class="px-1.5 py-2 text-muted">No matching rows.</p>
									{/each}
								</div>
							</div>
						</div>
					{/if}
				{/snippet}
			</Popover.Content>
		</Popover.Portal>
	{/if}
</Popover.Root>
