<script lang="ts">
	import { X } from '@lucide/svelte';
	import { uploadImage } from '#lib/api.js';
	import { LIMITS, type Property, type RowSummary } from '#lib/db/types.js';
	import { iconFileKey } from '#lib/page-icon.js';
	import type { DatabaseStore } from '../store.svelte.js';

	let {
		store,
		property,
		row
	}: { store: DatabaseStore; property: Property; row: RowSummary; variant?: 'grid' | 'form' | 'card' } = $props();

	let fileInput = $state<HTMLInputElement>();
	let uploading = $state(false);
	let uploadErr = $state<string | null>(null);

	const items = $derived<string[]>(Array.isArray(row.props[property.id]) ? (row.props[property.id] as string[]) : []);
	const keys = $derived(items.map((v) => ({ raw: v, key: iconFileKey(v) })).filter((x): x is { raw: string; key: string } => x.key !== null));
	const readonly = $derived(store.readOnly);

	async function onUpload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		if (files.length === 0 || readonly) return;
		uploading = true;
		uploadErr = null;
		try {
			const added: string[] = [];
			for (const file of files) {
				if (items.length + added.length >= LIMITS.mediaFiles) break;
				const res = await uploadImage(file);
				added.push(`file:${res.key}`);
			}
			if (added.length) store.setCell(row.id, property.id, [...items, ...added]);
		} catch (err) {
			uploadErr = err instanceof Error ? err.message : 'Upload failed';
		} finally {
			uploading = false;
		}
	}

	function remove(raw: string) {
		if (readonly) return;
		const next = items.filter((x) => x !== raw);
		store.setCell(row.id, property.id, next.length ? next : null);
	}
</script>

<div class="flex flex-wrap items-center gap-1.5 px-1 py-0.5" data-testid="cell-{property.id}">
	{#each keys as item (item.raw)}
		<div class="group/img relative h-7 w-7 overflow-hidden rounded border border-neutral-200 dark:border-neutral-700">
			<img src="/api/files/{item.key}" alt="" class="h-full w-full object-cover" />
			{#if !readonly}
				<button
					type="button"
					class="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 group-hover/img:opacity-100 focus:opacity-100"
					aria-label="Remove image"
					onclick={() => remove(item.raw)}
				>
					<X size={12} aria-hidden="true" />
				</button>
			{/if}
		</div>
	{/each}
	{#if !readonly && items.length < LIMITS.mediaFiles}
		<button
			type="button"
			class="rounded border border-dashed border-neutral-300 px-1.5 py-0.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-400 dark:hover:bg-neutral-800"
			disabled={uploading}
			onclick={() => fileInput?.click()}
			data-testid="db-media-upload"
		>
			{uploading ? '...' : '+ Image'}
		</button>
		<input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" multiple class="hidden" onchange={onUpload} />
	{/if}
	{#if uploadErr}
		<span class="text-xs text-red-600 dark:text-red-400" role="alert">{uploadErr}</span>
	{/if}
</div>
