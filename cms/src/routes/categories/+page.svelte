<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Check, Pencil, Plus, Tag, Trash2, X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import { slugifyLabTitle, type LabCategory, type TaxonomyLabels } from '#lib/lab.js';
	import type { PageProps } from './$types';

	const ICON_OPTIONS = [
		{ value: 'sparkles', label: 'Sparkles' },
		{ value: 'bot', label: 'Bot' },
		{ value: 'cpu', label: 'CPU' },
		{ value: 'car', label: 'Car' },
		{ value: 'zap', label: 'Zap' },
		{ value: 'code', label: 'Code' },
		{ value: 'wrench', label: 'Wrench' },
		{ value: 'tag', label: 'Tag' }
	] as const;

	let { data }: PageProps = $props();

	let categories = $state<LabCategory[]>(untrack(() => data.categories));
	let labels = $state<TaxonomyLabels>(untrack(() => data.categoryLabels));
	let labelSingular = $state(untrack(() => data.categoryLabels.singular));
	let labelPlural = $state(untrack(() => data.categoryLabels.plural));
	let savingLabels = $state(false);
	let labelsSaved = $state(false);
	let labelsError = $state('');

	let sheetOpen = $state(false);
	let editId = $state<string | null>(null);
	let catId = $state('');
	let catLabel = $state('');
	let catShort = $state('');
	let catIcon = $state('tag');
	let catSortOrder = $state(0);
	let saving = $state(false);
	let errorMsg = $state('');
	let pendingDelete = $state<LabCategory | null>(null);
	let busy = $state(false);

	const labelsDirty = $derived(
		labelSingular.trim() !== labels.singular || labelPlural.trim() !== labels.plural
	);

	async function saveLabels(e: SubmitEvent) {
		e.preventDefault();
		if (savingLabels) return;
		savingLabels = true;
		labelsError = '';
		labelsSaved = false;
		try {
			const res = await api<{ categoryLabels: TaxonomyLabels }>('/api/lab/categories', {
				method: 'PUT',
				json: {
					singular: labelSingular.trim(),
					plural: labelPlural.trim()
				}
			});
			labels = res.categoryLabels;
			labelSingular = res.categoryLabels.singular;
			labelPlural = res.categoryLabels.plural;
			labelsSaved = true;
			setTimeout(() => (labelsSaved = false), 2000);
			await invalidateAll();
		} catch (err) {
			labelsError = err instanceof Error ? err.message : 'Could not save labels';
		} finally {
			savingLabels = false;
		}
	}

	async function load() {
		errorMsg = '';
		try {
			const res = await api<{ categories: LabCategory[]; categoryLabels?: TaxonomyLabels }>(
				'/api/lab/categories'
			);
			categories = res.categories;
			if (res.categoryLabels) {
				labels = res.categoryLabels;
			}
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : `Failed to load ${labels.plural.toLowerCase()}`;
		}
	}

	function openNew() {
		editId = null;
		catId = '';
		catLabel = '';
		catShort = '';
		catIcon = 'tag';
		catSortOrder = categories.length + 1;
		errorMsg = '';
		sheetOpen = true;
	}

	function openEdit(cat: LabCategory) {
		editId = cat.id;
		catId = cat.id;
		catLabel = cat.label;
		catShort = cat.short;
		catIcon = cat.icon;
		catSortOrder = cat.sortOrder;
		errorMsg = '';
		sheetOpen = true;
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		saving = true;
		errorMsg = '';
		try {
			await api('/api/lab/categories', {
				method: editId ? 'PATCH' : 'POST',
				json: {
					id: editId ?? catId.trim(),
					label: catLabel.trim(),
					short: catShort.trim() || catLabel.trim(),
					icon: catIcon,
					sortOrder: Number(catSortOrder) || 0
				}
			});
			sheetOpen = false;
			await load();
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Save failed';
		} finally {
			saving = false;
		}
	}

	async function confirmDelete() {
		if (!pendingDelete) return;
		busy = true;
		errorMsg = '';
		try {
			await api(`/api/lab/categories?id=${encodeURIComponent(pendingDelete.id)}`, {
				method: 'DELETE'
			});
			pendingDelete = null;
			await load();
		} catch (err) {
			errorMsg =
				err instanceof Error ? err.message : `Could not delete ${labels.singular.toLowerCase()}`;
			pendingDelete = null;
		} finally {
			busy = false;
		}
	}
</script>

<div class="mx-auto max-w-5xl px-6 pt-1 pb-8">
	<div class="mb-6 flex items-center justify-between gap-4">
		<div>
			<p class="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">{data.siteHost}</p>
			<h1 class="mt-1 font-serif text-3xl font-normal tracking-tight sm:text-4xl">Lab {labels.plural}</h1>
		</div>
		<button
			type="button"
			class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-text px-3.5 py-2 text-sm font-medium text-bg shadow-xs transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
			onclick={openNew}
		>
			<Plus size={15} /> Add {labels.singular.toLowerCase()}
		</button>
	</div>

	<form
		class="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface-alt/50 p-4"
		onsubmit={saveLabels}
	>
		<div class="min-w-[140px] flex-1 space-y-1">
			<label for="taxonomy-singular" class="text-xs font-medium text-muted">Display name (singular)</label>
			<input
				id="taxonomy-singular"
				type="text"
				required
				maxlength="32"
				bind:value={labelSingular}
				placeholder="e.g. Domain"
				class="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text"
			/>
		</div>
		<div class="min-w-[140px] flex-1 space-y-1">
			<label for="taxonomy-plural" class="text-xs font-medium text-muted">Display name (plural)</label>
			<input
				id="taxonomy-plural"
				type="text"
				required
				maxlength="32"
				bind:value={labelPlural}
				placeholder="e.g. Domains"
				class="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text"
			/>
		</div>
		<button
			type="submit"
			disabled={savingLabels || (!labelsDirty && !labelsError)}
			class="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium text-text hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-50"
		>
			{#if labelsSaved}
				<Check size={14} class="text-emerald-600" /> Saved
			{:else}
				{savingLabels ? 'Saving…' : 'Update label'}
			{/if}
		</button>
		{#if labelsError}
			<p role="alert" class="w-full text-xs text-red-700 dark:text-red-400">{labelsError}</p>
		{:else}
			<p class="w-full text-xs text-muted">
				Shown across {data.appName} and {data.siteHost} (for example, rename “Categories” to “Domains”).
			</p>
		{/if}
	</form>

	{#if errorMsg && !sheetOpen}
		<p role="alert" class="mb-4 rounded-lg bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	<div class="grid gap-2.5">
		{#each categories as cat (cat.id)}
			<div
				animate:flip={{ duration: 240, easing: cubicOut }}
				class="flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs transition-colors hover:border-border-strong"
			>
				<div class="flex items-center gap-3">
					<span class="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent">
						<Tag size={15} />
					</span>
					<div>
						<p class="text-sm font-semibold">{cat.label}</p>
						<p class="font-mono text-xs text-muted">
							{cat.id} · {cat.short} · order {cat.sortOrder} · {cat.postCount ?? 0} posts
						</p>
					</div>
				</div>
				<div class="flex items-center gap-1.5">
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
						onclick={() => openEdit(cat)}
					>
						<Pencil size={12} /> Edit
					</button>
					<button
						type="button"
						disabled={(cat.postCount ?? 0) > 0}
						title={(cat.postCount ?? 0) > 0
							? 'Reassign posts before deleting'
							: `Delete ${labels.singular.toLowerCase()}`}
						class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
						aria-label="Delete {labels.singular.toLowerCase()}"
						onclick={() => (pendingDelete = cat)}
					>
						<Trash2 size={13} />
					</button>
				</div>
			</div>
		{:else}
			<p class="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-8 text-center text-sm text-muted">
				No {labels.plural.toLowerCase()} yet. Click “Add {labels.singular.toLowerCase()}” to create one.
			</p>
		{/each}
	</div>
</div>

<Sheet bind:open={sheetOpen} side="right" widthClass="w-[min(92vw,420px)]" ariaLabel="{labels.singular} editor">
	<div class="flex items-center justify-between border-b border-border px-5 py-4">
		<h2 class="text-base font-semibold">
			{editId ? `Edit “${editId}”` : `New ${labels.singular.toLowerCase()}`}
		</h2>
		<button
			type="button"
			class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt"
			aria-label="Close"
			onclick={() => (sheetOpen = false)}
		>
			<X size={18} />
		</button>
	</div>
	<form class="space-y-4 p-5" onsubmit={save}>
		<div class="space-y-1">
			<label for="cat-label" class="text-xs font-medium text-muted">Full name</label>
			<input
				id="cat-label"
				type="text"
				required
				maxlength="80"
				value={catLabel}
				oninput={(e) => {
					catLabel = e.currentTarget.value;
					if (!editId) catId = slugifyLabTitle(catLabel).slice(0, 50);
					if (!editId && !catShort) catShort = catLabel.trim().slice(0, 30);
				}}
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
			/>
		</div>
		<div class="space-y-1">
			<label for="cat-short" class="text-xs font-medium text-muted">Short label</label>
			<input
				id="cat-short"
				type="text"
				required
				maxlength="30"
				bind:value={catShort}
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
			/>
		</div>
		<div class="space-y-1">
			<label for="cat-id" class="text-xs font-medium text-muted">ID (slug)</label>
			<input
				id="cat-id"
				type="text"
				required
				disabled={Boolean(editId)}
				pattern="[a-z0-9\-]+"
				bind:value={catId}
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-text disabled:opacity-60"
			/>
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div class="space-y-1">
				<label for="cat-icon" class="text-xs font-medium text-muted">Icon</label>
				<Select id="cat-icon" bind:value={catIcon} options={ICON_OPTIONS} ariaLabel="{labels.singular} icon" />
			</div>
			<div class="space-y-1">
				<label for="cat-order" class="text-xs font-medium text-muted">Order</label>
				<input
					id="cat-order"
					type="number"
					min="0"
					bind:value={catSortOrder}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				/>
			</div>
		</div>
		{#if errorMsg && sheetOpen}
			<p role="alert" class="rounded-lg bg-red-600/10 px-3 py-2 text-xs text-red-700 dark:text-red-400">
				{errorMsg}
			</p>
		{/if}
		<div class="flex justify-end gap-2 pt-2">
			<button
				type="button"
				class="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-alt"
				onclick={() => (sheetOpen = false)}
			>
				Cancel
			</button>
			<button
				type="submit"
				disabled={saving}
				class="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
			>
				{saving ? 'Saving…' : editId ? 'Update' : 'Create'}
			</button>
		</div>
	</form>
</Sheet>

<ConfirmDialog
	open={Boolean(pendingDelete)}
	title="Delete {labels.singular.toLowerCase()}?"
	message={pendingDelete ? `Remove “${pendingDelete.label}” from ${data.siteHost}?` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
