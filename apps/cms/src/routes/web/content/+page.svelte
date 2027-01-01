<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ExternalLink, Eye, FilePlus2, FileText, FolderKanban, Globe, Search, Tag, Trash2 } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import { DEFAULT_TAXONOMY_LABELS, type LabCategory, type LabEntryView, type SiteRouteView } from '#lib/lab.js';
	import type { Page } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const categoriesLabel = $derived(
		(page.data.categoryLabels?.plural as string | undefined) ?? DEFAULT_TAXONOMY_LABELS.plural
	);

	let entries = $state<LabEntryView[]>(untrack(() => data.entries));
	const categories = $derived<LabCategory[]>(data.categories);
	const routes = $derived<SiteRouteView[]>(data.routes ?? []);
	const collectionRoutes = $derived(routes.filter((r) => r.kind === 'collection' || r.kind === 'page'));
	const routeMap = $derived(Object.fromEntries(routes.map((r) => [r.id, r])));
	let search = $state('');
	let statusFilter = $state<'all' | 'published' | 'draft'>('all');
	let routeFilter = $state<string>('all');
	let errorMsg = $state('');
	let pendingDelete = $state<LabEntryView | null>(null);
	let busy = $state(false);
	let creating = $state(false);
	let previewingId = $state<string | null>(null);

	const catMap = $derived(Object.fromEntries(categories.map((c) => [c.id, c.short])));

	const filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return entries.filter((e) => {
			if (statusFilter !== 'all' && e.status !== statusFilter && !(statusFilter === 'published' && e.liveSlug)) return false;
			if (routeFilter !== 'all' && e.routeId !== routeFilter) return false;
			if (q && !e.title.toLowerCase().includes(q) && !e.slug.toLowerCase().includes(q)) return false;
			return true;
		});
	});

	async function createLabPost() {
		if (creating) return;
		creating = true;
		errorMsg = '';
		try {
			const created = await api<Page>('/api/pages', {
				method: 'POST',
				json: { kind: 'doc', parent_id: data.webProjectId ?? undefined, title: 'Untitled Studio Post' }
			});
			const { cover_key: _c, content: _b, schema: _s, trashed_at: _t, created_at: _a, ...summary } = created;
			if (!workspace.pages.some((p) => p.id === created.id)) {
				workspace.pages = [...workspace.pages, summary];
			}
			await goto(`/p/${created.id}?publish=1`);
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not create Studio post';
			creating = false;
		}
	}

	async function previewEntry(entry: LabEntryView) {
		if (previewingId !== null) return;
		previewingId = entry.id;
		errorMsg = '';
		try {
			const res = await api<{ previewPath: string }>('/api/web/preview-token', {
				method: 'POST',
				json: { slug: entry.slug, entryId: entry.id }
			});
			const url = `${data.siteUrl}${res.previewPath}`;
			window.open(url, '_blank', 'noopener,noreferrer');
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not open preview';
		} finally {
			previewingId = null;
		}
	}

	async function toggleStatus(entry: LabEntryView) {
		errorMsg = '';
		const next = entry.status === 'published' ? 'draft' : 'published';
		try {
			const saved = await api<{ entry: LabEntryView }>('/api/studio', { method: 'PATCH', json: { id: entry.id, status: next, expectedUpdatedAt: entry.updatedAt } });
			entries = entries.map((e) => (e.id === entry.id ? saved.entry : e));
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not update post status';
		}
	}

	async function confirmDelete() {
		if (!pendingDelete) return;
		busy = true;
		errorMsg = '';
		try {
			await api(`/api/studio?id=${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' });
			entries = entries.filter((e) => e.id !== pendingDelete?.id);
			pendingDelete = null;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not delete post';
		} finally {
			busy = false;
		}
	}
</script>

<div class="pb-8">
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
		<div>
			<p class="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">{data.siteHost}</p>
			<h1 class="mt-0.5 text-xl font-semibold tracking-tight text-text">Studio Posts</h1>
		</div>
		<div class="flex flex-wrap items-center gap-2 text-xs text-muted">
			<span class="rounded-full border border-border bg-surface-alt px-2.5 py-1 tabular-nums">
				{entries.filter((e) => e.status === 'published' || e.liveSlug).length} published
			</span>
			<span class="rounded-full border border-border bg-surface-alt px-2.5 py-1 tabular-nums">
				{entries.filter((e) => e.status === 'draft').length} drafts
			</span>
			<a
				href="/web/collections"
				class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text shadow-xs transition-colors hover:border-border-strong hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none"
				data-testid="manage-collections-link"
			>
				<FolderKanban size={13} class="text-muted" aria-hidden="true" />
				Manage Collections
			</a>
			<a
				href="/web/categories"
				class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text shadow-xs transition-colors hover:border-border-strong hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none"
				data-testid="manage-categories-link"
			>
				<Tag size={13} class="text-muted" aria-hidden="true" />
				Manage {categoriesLabel}
			</a>
			<button
				type="button"
				disabled={creating}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none disabled:opacity-50"
				onclick={() => void createLabPost()}
			>
				<FilePlus2 size={14} aria-hidden="true" />
				{creating ? 'Creating…' : 'New Studio Post'}
			</button>
		</div>
	</div>

	<div class="mb-5 flex flex-wrap items-center gap-3">
		<div class="relative min-w-52 flex-1">
			<Search size={15} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
			<input
				type="search"
				placeholder="Search posts…"
				bind:value={search}
				class="w-full rounded-xl border border-border bg-surface/80 py-2 pr-3 pl-9 text-sm text-text transition-colors focus:border-border-strong focus:ring-2 focus:ring-accent/20 focus:outline-none"
			/>
		</div>
		{#if collectionRoutes.length > 1}
			<select
				aria-label="Filter by collection"
				bind:value={routeFilter}
				class="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text focus:border-border-strong focus:ring-2 focus:ring-accent/20 focus:outline-none"
			>
				<option value="all">All collections</option>
				{#each collectionRoutes as r (r.id)}
					<option value={r.id}>{r.label} (/{r.slug})</option>
				{/each}
			</select>
		{/if}
		<div class="inline-flex rounded-xl border border-border bg-surface-alt p-1">
			{#each (['all', 'published', 'draft'] as const) as s (s)}
				<button
					type="button"
					class={[
						'cursor-pointer rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors',
						statusFilter === s ? 'bg-surface text-text shadow-xs' : 'text-muted hover:text-text'
					]}
					onclick={() => (statusFilter = s)}
				>
					{s}
				</button>
			{/each}
		</div>
	</div>

	{#if errorMsg}
		<p role="alert" class="mb-4 rounded-xl bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	{#if filtered.length === 0}
		<div class="rounded-2xl border border-dashed border-border bg-surface/60 p-10 text-center">
			<Globe size={24} class="mx-auto mb-2 text-muted" />
			<p class="text-sm text-muted">
				{entries.length === 0
					? 'No Studio posts yet. Create one now or open any document and click “Publish”.'
					: 'No posts match your filters.'}
			</p>
			{#if entries.length === 0}
				<button
					type="button"
					disabled={creating}
					class="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none disabled:opacity-50"
					onclick={() => void createLabPost()}
				>
					<FilePlus2 size={15} aria-hidden="true" />
					{creating ? 'Creating…' : 'New Studio Post'}
				</button>
			{/if}
		</div>
	{:else}
		<div class="grid gap-3">
			{#each filtered as entry (entry.id)}
				<div
					animate:flip={{ duration: 240, easing: cubicOut }}
					class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 transition-colors hover:border-border-strong"
				>
					<div class="min-w-0 flex-1">
						<div class="flex flex-wrap items-center gap-2">
							<h2 class="truncate text-[13px] font-medium text-text">{entry.title}</h2>
							<span
								class={[
									'rounded-full px-1.5 py-0.5 text-[10.5px] font-medium capitalize',
									entry.status === 'published'
										? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-400'
										: 'bg-surface-alt text-muted'
								]}
							>
								{entry.liveSlug ? 'Live + draft' : entry.status}
							</span>
							<span class="rounded-full border border-border px-1.5 py-0.5 text-[10.5px] text-muted">
								{catMap[entry.category] ?? entry.category}
							</span>
							{#if entry.featured}
								<span class="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-medium text-accent">
									Featured
								</span>
							{/if}
						</div>
						<p class="mt-0.5 truncate font-mono text-[11px] text-muted">/{entry.routeSlug ?? routeMap[entry.routeId]?.slug ?? entry.routeId ?? 'studio'}/{entry.slug}</p>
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
							disabled={previewingId !== null}
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none disabled:opacity-50"
							onclick={() => void previewEntry(entry)}
						>
							<Eye size={13} aria-hidden="true" />
							{previewingId === entry.id ? 'Opening…' : 'Preview'}
						</button>
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
							onclick={() => void toggleStatus(entry)}
						>
							{entry.status === 'published' ? 'Unpublish' : entry.liveSlug ? 'Update live' : 'Publish'}
						</button>
						{#if entry.status === 'published' || entry.liveSlug}
							<a
								href="{data.siteUrl}/{entry.liveRouteSlug ?? entry.routeSlug ?? routeMap[entry.routeId]?.slug ?? entry.routeId ?? 'studio'}/{entry.liveSlug ?? entry.slug}"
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
	title="Delete Studio post?"
	message={pendingDelete ? `“${pendingDelete.title}” will be removed from ${data.siteHost}/${pendingDelete.routeSlug ?? routeMap[pendingDelete.routeId]?.slug ?? pendingDelete.routeId ?? 'studio'}.` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
