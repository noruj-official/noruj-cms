<script lang="ts">
	// "Import CSV into this database": shows what the server found in the file (columns, the type it would give each one, sample
	// values, rows) BEFORE anything is written, and lets the user decide per column: fill an existing property, create a new one
	// (of a type of their choice) or skip it. Nothing is sent until "Import".
	import { Dialog } from 'bits-ui';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import Select from '#lib/components/ui/Select.svelte';
	import type { CsvImportResult as Result, CsvPreview } from './csv-import.js';
	import { PROPERTY_LABEL } from './schema-ops.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, file, preview, onclose }: { store: DatabaseStore; file: File; preview: CsvPreview; onclose: () => void } = $props();

	const IMPORT_TYPES = ['text', 'number', 'checkbox', 'date', 'url', 'select', 'multi_select'] as const;
	const importable = $derived(store.properties.filter((p) => p.type === 'title' || (IMPORT_TYPES as readonly string[]).includes(p.type)));

	// One decision per column, starting from what the server proposes: the property with the same name, else a new column of the inferred type.
	let targets = $state<string[]>(untrack(() => preview.columns.map((c) => c.match?.id ?? 'new')));
	let types = $state<string[]>(untrack(() => preview.columns.map((c) => c.inferred)));
	let busy = $state(false);
	let failure = $state<string | null>(null);
	let result = $state<Result | null>(null);

	const duplicateTarget = $derived.by(() => {
		const seen = new Set<string>();
		for (const t of targets) {
			if (t === 'new' || t === 'skip') continue;
			if (seen.has(t)) return store.propertyById(t)?.name ?? t;
			seen.add(t);
		}
		return null;
	});
	const imported = $derived(targets.filter((t) => t !== 'skip').length);
	const over = $derived((preview.existing_rows ?? 0) + preview.rows > preview.row_limit);
	const canImport = $derived(!busy && !result && imported > 0 && !duplicateTarget && !over && preview.rows > 0);

	async function run() {
		if (!canImport) return;
		busy = true;
		failure = null;
		try {
			const form = new FormData();
			form.set('file', file);
			form.set('mapping', JSON.stringify(targets.map((target, i) => (target === 'new' ? { target, type: types[i] } : { target }))));
			result = await api<Result>(`/api/pages/${store.pageId}/import/csv`, { method: 'POST', body: form });
			await store.refresh(true);
		} catch (e) {
			failure = e instanceof Error ? e.message : 'The import failed.';
		} finally {
			busy = false;
		}
	}

	const targetOptions = $derived([
		{ value: 'new', label: 'New property' },
		{ value: 'skip', label: 'Skip this column' },
		...importable.map((p) => ({ value: p.id, label: p.name }))
	]);
	const importTypeOptions = IMPORT_TYPES.map((t) => ({ value: t, label: PROPERTY_LABEL[t] ?? t }));
</script>

<Dialog.Root
	open={true}
	onOpenChange={(v) => {
		if (!v && !busy) onclose();
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px]" />
		<Dialog.Content
			class="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-1.5rem)] w-[min(42rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 space-y-3 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-4 text-neutral-900 shadow-2xl focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
			data-testid="db-import-dialog"
		>
			<Dialog.Title class="text-base font-semibold">Import {file.name}</Dialog.Title>
			<Dialog.Description class="text-sm text-neutral-600 dark:text-neutral-400" data-testid="db-import-summary">
				{preview.rows.toLocaleString('en-US')}
				{preview.rows === 1 ? 'row' : 'rows'} will be added to this project ({(preview.existing_rows ?? 0).toLocaleString('en-US')} now, at most {preview.row_limit.toLocaleString('en-US')}).
				Choose what each column of the file becomes.
			</Dialog.Description>

			{#if result}
				<div class="space-y-2 rounded-lg bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950 dark:text-green-100" role="status" data-testid="db-import-result">
					<p>
						Imported {result.rows.toLocaleString('en-US')} {result.rows === 1 ? 'row' : 'rows'}{result.added_properties > 0
							? ` and ${result.added_properties} new ${result.added_properties === 1 ? 'property' : 'properties'}`
							: ''}.
					</p>
					{#each result.warnings as w (w)}<p class="text-amber-900 dark:text-amber-200">{w}</p>{/each}
				</div>
			{:else}
				<ul class="space-y-2" aria-label="Columns of the file">
					{#each preview.columns as col, i (col.index)}
						<li class="rounded-lg border border-neutral-200 p-2.5 dark:border-neutral-700" data-testid="db-import-column">
							<div class="flex flex-wrap items-baseline justify-between gap-x-3">
								<span class="min-w-0 font-medium [overflow-wrap:anywhere]" data-testid="db-import-column-name">{col.name}</span>
								<span class="text-xs text-neutral-600 dark:text-neutral-400" data-testid="db-import-inferred">Looks like: {PROPERTY_LABEL[col.inferred] ?? col.inferred}</span>
							</div>
							{#if col.samples.length > 0}
								<p class="mt-0.5 truncate text-xs text-neutral-600 dark:text-neutral-400">e.g. {col.samples.join(' · ')}</p>
							{/if}
							<div class="mt-2 flex flex-wrap items-center gap-2">
								<div class="flex items-center gap-1.5 text-xs text-muted">
									<span>Goes to</span>
									<div class="w-40">
										<Select
											value={targets[i] ?? 'new'}
											options={targetOptions}
											ariaLabel="Target property"
											size="sm"
											testId="db-import-target-{i}"
											onValueChange={(next) => (targets[i] = next)}
										/>
									</div>
								</div>
								{#if targets[i] === 'new'}
									<div class="flex items-center gap-1.5 text-xs text-muted">
										<span>Type</span>
										<div class="w-36">
											<Select
												value={types[i] ?? 'text'}
												options={importTypeOptions}
												ariaLabel="Property type"
												size="sm"
												testId="db-import-type-{i}"
												onValueChange={(next) => (types[i] = next)}
											/>
										</div>
									</div>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
				{#if duplicateTarget}
					<p class="text-sm text-red-700 dark:text-red-300" role="alert">Two columns go to “{duplicateTarget}”. Pick a different property for one of them.</p>
				{/if}
				{#if over}
					<p class="text-sm text-red-700 dark:text-red-300" role="alert" data-testid="db-import-over">
						This would make {((preview.existing_rows ?? 0) + preview.rows).toLocaleString('en-US')} rows; a project holds at most {preview.row_limit.toLocaleString('en-US')}.
					</p>
				{/if}
			{/if}
			{#if failure}
				<p class="text-sm text-red-700 dark:text-red-300" role="alert" data-testid="db-import-error">{failure}</p>
			{/if}

			<div class="flex flex-wrap justify-end gap-2 pt-1">
				<button
					type="button"
					class="rounded-md px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100 max-sm:min-h-10 dark:text-neutral-300 dark:hover:bg-neutral-800"
					disabled={busy}
					onclick={onclose}
					data-testid="db-import-cancel"
				>
					{result ? 'Close' : 'Cancel'}
				</button>
				{#if !result}
					<button
						type="button"
						class="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50 max-sm:min-h-10 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
						disabled={!canImport}
						onclick={() => void run()}
						data-testid="db-import-confirm"
					>
						{busy ? 'Importing...' : `Import ${preview.rows.toLocaleString('en-US')} ${preview.rows === 1 ? 'row' : 'rows'}`}
					</button>
				{/if}
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
