<script lang="ts">
	import { ArrowDown, ArrowUp, Columns3, Download, Upload } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { api } from '#lib/api.js';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import type { View } from '#lib/db/types.js';
	import type { CsvPreview } from './csv-import.js';
	import ImportDialog from './ImportDialog.svelte';
	import { movedOrder, orderedProperties } from './schema-ops.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	let open = $state(false);
	let csvInput = $state<HTMLInputElement>();
	let importing = $state(false);
	let importErr = $state<string | null>(null);
	let plan = $state<{ file: File; preview: CsvPreview } | null>(null);

	async function onCsvUpload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || store.readOnly) return;
		importing = true;
		importErr = null;
		try {
			// Ask what is in the file first (nothing is written); the dialog then lets the user decide per column.
			const form = new FormData();
			form.set('file', file);
			const preview = await api<CsvPreview>(`/api/pages/${store.pageId}/import/csv?preview=1`, { method: 'POST', body: form });
			plan = { file, preview };
			open = false;
		} catch (err) {
			importErr = err instanceof Error ? err.message : 'Import failed';
		} finally {
			importing = false;
		}
	}

	const readonly = $derived(store.readOnly);
	const ordered = $derived(orderedProperties(store.schema, view));
	const hiddenSet = $derived(new Set(view.hidden ?? []));

	function toggleHidden(propId: string) {
		if (readonly) return;
		const next = hiddenSet.has(propId) ? (view.hidden ?? []).filter((id) => id !== propId) : [...(view.hidden ?? []), propId];
		store.updateView({ hidden: next.length ? next : undefined });
	}

	function move(propId: string, delta: -1 | 1) {
		if (readonly) return;
		const ids = ordered.map((p) => p.id);
		const idx = ids.indexOf(propId);
		if (idx <= 0) return;
		const target = idx + delta;
		if (target < 1 || target >= ids.length) return;
		const beforeId = delta === -1 ? ids[target]! : (ids[target + 1] ?? null);
		store.updateView({ order: movedOrder(store.schema, view, propId, beforeId) });
	}

	const toolBtn =
		'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 aria-expanded:bg-surface-alt aria-expanded:text-text max-sm:min-h-10 max-sm:px-3';

	const moveBtn =
		'rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-text disabled:cursor-not-allowed disabled:opacity-30';

	const actionRow =
		'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-text transition-colors hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-50';
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button type="button" {...props} class={toolBtn} data-testid="db-properties">
				<Columns3 size={14} aria-hidden="true" />
				Properties
			</button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Portal>
		<Popover.Content
			sideOffset={6}
			align="start"
			collisionPadding={12}
			class="z-30 max-h-[calc(100dvh-8rem)] w-64 max-w-[calc(100vw-1.5rem)] space-y-2 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3 text-xs text-text shadow-lg focus:outline-none"
			aria-label="Visible properties"
			data-testid="db-properties-popover"
		>
			{#if view.type === 'table'}
				<div class="flex items-center justify-between gap-2 border-b border-border pb-2.5">
					<label for="db-freeze-toggle-{view.id}" class="cursor-pointer font-medium text-text select-none">
						Freeze title column
					</label>
					<Checkbox
						id="db-freeze-toggle-{view.id}"
						checked={!!view.freeze}
						disabled={readonly}
						onCheckedChange={(checked) => store.updateView({ freeze: checked || undefined })}
						data-testid="db-freeze-toggle"
					/>
				</div>
			{/if}

			<div class="space-y-0.5">
				{#each ordered as p, i (p.id)}
					{const isTitle = $derived(p.type === 'title')}
					{const visible = $derived(isTitle || !hiddenSet.has(p.id))}
					<div
						class="flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-alt"
						data-testid="db-prop-item-{p.id}"
					>
						<Checkbox
							id="db-prop-toggle-{view.id}-{p.id}"
							checked={visible}
							disabled={readonly || isTitle}
							aria-label="Show {p.name}"
							onCheckedChange={() => toggleHidden(p.id)}
							data-testid="db-prop-toggle-{p.id}"
						/>
						<label
							for="db-prop-toggle-{view.id}-{p.id}"
							class="min-w-0 flex-1 cursor-pointer truncate text-text select-none"
						>
							{p.name}
						</label>
						{#if !isTitle && !readonly}
							<div class="flex shrink-0 items-center gap-0.5">
								<button
									type="button"
									class={moveBtn}
									aria-label="Move {p.name} up"
									disabled={i <= 1}
									onclick={() => move(p.id, -1)}
									data-testid="db-prop-up-{p.id}"
								>
									<ArrowUp size={12} aria-hidden="true" />
								</button>
								<button
									type="button"
									class={moveBtn}
									aria-label="Move {p.name} down"
									disabled={i === ordered.length - 1}
									onclick={() => move(p.id, 1)}
									data-testid="db-prop-down-{p.id}"
								>
									<ArrowDown size={12} aria-hidden="true" />
								</button>
							</div>
						{/if}
					</div>
				{/each}
			</div>

			<div class="space-y-0.5 border-t border-border pt-2">
				{#if !readonly}
					<button
						type="button"
						class={actionRow}
						disabled={importing}
						onclick={() => csvInput?.click()}
						data-testid="db-import-csv"
					>
						<Upload size={13} class="text-muted" aria-hidden="true" />
						{importing ? 'Importing CSV...' : 'Import CSV into database...'}
					</button>
					<input bind:this={csvInput} type="file" accept=".csv,text/csv" class="hidden" onchange={onCsvUpload} data-testid="db-import-csv-input" />
					{#if importErr}
						<p class="px-2 text-red-600 dark:text-red-400" role="alert">{importErr}</p>
					{/if}
				{/if}
				<a
					href="/api/pages/{store.pageId}/export?format=csv"
					download
					class={actionRow}
					data-testid="db-export-csv"
				>
					<Download size={13} class="text-muted" aria-hidden="true" />
					Export CSV (all rows)
				</a>
				<a
					href="/api/pages/{store.pageId}/export?format=csv&view={view.id}"
					download
					class={actionRow}
					data-testid="db-export-csv-view"
				>
					<Download size={13} class="text-muted" aria-hidden="true" />
					Export CSV (this view)
				</a>
			</div>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>

{#if plan}
	<ImportDialog {store} file={plan.file} preview={plan.preview} onclose={() => (plan = null)} />
{/if}
