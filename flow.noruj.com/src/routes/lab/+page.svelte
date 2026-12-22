<script lang="ts">
	import { ExternalLink, FileText, Globe, Search, Trash2 } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import type { LabCategory, LabEntryView } from '#lib/noruj-lab.js';

	let entries = $state<LabEntryView[]>([]);
	let categories = $state<LabCategory[]>([]);
	let loading = $state(true);
	let search = $state('');
	let statusFilter = $state<'all' | 'published' | 'draft'>('all');
	let errorMsg = $state('');
	let pendingDelete = $state<LabEntryView | null>(null);
	let busy = $state(false);

	const catMap = $derived(Object.fromEntries(categories.map((c) => [c.id, c.short])));

	const filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return entries.filter((e) => {
			if (statusFilter !== 'all' && e.status !== statusFilter) return false;
			if (q && !e.title.toLowerCase().includes(q) && !e.slug.toLowerCase().includes(q)) return false;
			return true;
		});
	});

	async function load() {
		loading = true;
		errorMsg = '';
		try {
			const [eRes, cRes] = await Promise.all([
				api<{ entries: LabEntryView[] }>('/api/lab'),
				api<{ categories: LabCategory[] }>('/api/lab/categories')
			]);
			entries = eRes.entries;
			categories = cRes.categories;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to load Lab posts';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	async function toggleStatus(entry: LabEntryView) {
		const next = entry.status === 'published' ? 'draft' : 'published';
		await api('/api/lab', { method: 'PATCH', json: { id: entry.id, status: next } });
		entries = entries.map((e) => (e.id === entry.id ? { ...e, status: next } : e));
	}

	async function confirmDelete() {
		if (!pendingDelete) return;
		busy = true;
		try {
			await api(`/api/lab?id=${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' });
			entries = entries.filter((e) => e.id !== pendingDelete?.id);
			pendingDelete = null;
		} finally {
			busy = false;
		}
	}
</script>

<div class="mx-auto max-w-5xl px-6 py-8">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-4">
		<div>
			<p class="font-mono text-xs uppercase tracking-wider text-accent">noruj.com</p>
			<h1 class="text-2xl font-bold tracking-tight">Lab Posts</h1>
		</div>
		<div class="flex items-center gap-2 text-xs text-muted">
			<span class="rounded-full border border-border bg-surface-alt px-2.5 py-1 tabular-nums">
				{entries.filter((e) => e.status === 'published').length} published
			</span>
			<span class="rounded-full border border-border bg-surface-alt px-2.5 py-1 tabular-nums">
				{entries.filter((e) => e.status === 'draft').length} drafts
			</span>
		</div>
	</div>

	<div class="mb-5 flex flex-wrap items-center gap-3">
		<div class="relative min-w-52 flex-1">
			<Search size={15} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
			<input
				type="search"
				placeholder="Search posts…"
				bind:value={search}
				class="w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 text-sm text-text"
			/>
		</div>
		<div class="inline-flex rounded-lg border border-border bg-surface-alt p-1">
			{#each (['all', 'published', 'draft'] as const) as s (s)}
				<button
					type="button"
					class={[
						'cursor-pointer rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors',
						statusFilter === s ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text'
					]}
					onclick={() => (statusFilter = s)}
				>
					{s}
				</button>
			{/each}
		</div>
	</div>

	{#if errorMsg}
		<p role="alert" class="mb-4 rounded-lg bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-muted">Loading Lab posts…</p>
	{:else if filtered.length === 0}
		<div class="rounded-xl border border-dashed border-border bg-surface p-10 text-center">
			<Globe size={24} class="mx-auto mb-2 text-muted" />
			<p class="text-sm text-muted">
				{entries.length === 0
					? 'No Lab posts yet. Open any document and click “Publish to Lab”.'
					: 'No posts match your filters.'}
			</p>
		</div>
	{:else}
		<div class="grid gap-3">
			{#each filtered as entry (entry.id)}
				<div
					animate:flip={{ duration: 240, easing: cubicOut }}
					class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4 shadow-sm"
				>
					<div class="min-w-0 flex-1">
						<div class="mb-1 flex flex-wrap items-center gap-2">
							<span
								class={[
									'rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
									entry.status === 'published'
										? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
										: 'bg-surface-alt text-muted'
								]}
							>
								{entry.status}
							</span>
							<span class="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
								{catMap[entry.category] ?? entry.category}
							</span>
							{#if entry.featured}
								<span class="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
									Featured
								</span>
							{/if}
						</div>
						<h2 class="truncate text-base font-semibold">{entry.title}</h2>
						<p class="truncate font-mono text-xs text-muted">/lab/{entry.slug}</p>
					</div>
					<div class="flex flex-wrap items-center gap-2">
						{#if entry.sourcePageId}
							<a
								href="/p/{entry.sourcePageId}"
								class="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
							>
								<FileText size={13} /> Edit doc
							</a>
						{/if}
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
							onclick={() => void toggleStatus(entry)}
						>
							{entry.status === 'published' ? 'Unpublish' : 'Publish'}
						</button>
						{#if entry.status === 'published'}
							<a
								href="https://www.noruj.com/lab/{entry.slug}"
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
								aria-label="Open live post"
							>
								<ExternalLink size={13} />
							</a>
						{/if}
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:border-red-500/40 hover:text-red-600"
							aria-label="Delete Lab post"
							onclick={() => (pendingDelete = entry)}
						>
							<Trash2 size={14} />
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

<ConfirmDialog
	open={Boolean(pendingDelete)}
	title="Delete Lab post?"
	message={pendingDelete ? `“${pendingDelete.title}” will be removed from noruj.com/lab.` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
