<script lang="ts">
	import { Pencil, Plus, Tag, Trash2, X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import { slugifyLabTitle, type LabCategory } from '#lib/noruj-lab.js';

	const ICON_OPTIONS = [
		{ value: 'sparkles', label: 'Sparkles (AI)' },
		{ value: 'bot', label: 'Bot (Robotics)' },
		{ value: 'cpu', label: 'CPU (Electronics)' },
		{ value: 'car', label: 'Car (Automotive)' },
		{ value: 'zap', label: 'Zap (Energy)' },
		{ value: 'code', label: 'Code (Software)' },
		{ value: 'wrench', label: 'Wrench (Engineering)' },
		{ value: 'tag', label: 'Tag (General)' }
	] as const;

	let categories = $state<LabCategory[]>([]);
	let loading = $state(true);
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

	async function load() {
		loading = true;
		errorMsg = '';
		try {
			const res = await api<{ categories: LabCategory[] }>('/api/lab/categories');
			categories = res.categories;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to load categories';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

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
			errorMsg = err instanceof Error ? err.message : 'Could not delete category';
			pendingDelete = null;
		} finally {
			busy = false;
		}
	}
</script>

<div class="mx-auto max-w-4xl px-6 py-8">
	<div class="mb-6 flex items-center justify-between gap-4">
		<div>
			<p class="font-mono text-xs uppercase tracking-wider text-accent">noruj.com</p>
			<h1 class="text-2xl font-bold tracking-tight">Lab Categories</h1>
		</div>
		<button
			type="button"
			class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"
			onclick={openNew}
		>
			<Plus size={15} /> Add category
		</button>
	</div>

	{#if errorMsg && !sheetOpen}
		<p role="alert" class="mb-4 rounded-lg bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-muted">Loading categories…</p>
	{:else}
		<div class="grid gap-2.5">
			{#each categories as cat (cat.id)}
				<div
					animate:flip={{ duration: 240, easing: cubicOut }}
					class="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3 shadow-sm"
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
							title={(cat.postCount ?? 0) > 0 ? 'Reassign posts before deleting' : 'Delete category'}
							class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
							aria-label="Delete category"
							onclick={() => (pendingDelete = cat)}
						>
							<Trash2 size={13} />
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

<Sheet bind:open={sheetOpen} side="right" widthClass="w-[min(92vw,420px)]" ariaLabel="Category editor">
	<div class="flex items-center justify-between border-b border-border px-5 py-4">
		<h2 class="text-base font-semibold">{editId ? `Edit “${editId}”` : 'New category'}</h2>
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
				<Select id="cat-icon" bind:value={catIcon} options={ICON_OPTIONS} ariaLabel="Category icon" />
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
	title="Delete category?"
	message={pendingDelete ? `Remove “${pendingDelete.label}” from Noruj Lab?` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
