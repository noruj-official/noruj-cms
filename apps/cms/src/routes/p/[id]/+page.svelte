<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import {
		ExternalLink,
		FileText,
		Globe,
		Layers,
		LayoutTemplate,
		Lock,
		Plus,
		Search,
		Trash2
	} from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import PageView from '#lib/components/PageView.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import NewPageDialog from '../../web/builder/NewPageDialog.svelte';
	import { SYSTEM_PAGE_SLUGS, type PageBlock, type SitePageRecord, type SitePageSummary } from '#ui/blocks.js';
	import { CUSTOM_CHROME_SLUGS } from '#ui/custom-blocks.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const isWebProject = $derived(data.page.system_key === 'web');

	let search = $state('');
	let statusFilter = $state<'all' | 'published' | 'draft'>('all');
	let busyId = $state<string | null>(null);
	let errorMsg = $state('');
	let pendingDelete = $state<SitePageSummary | null>(null);
	let deleting = $state(false);
	let newPageOpen = $state(false);
	let creatingPage = $state(false);
	let createError = $state<string | null>(null);

	function isSystem(pg: SitePageSummary): boolean {
		return Boolean(pg.isSystem) || SYSTEM_PAGE_SLUGS.has(pg.slug);
	}

	function isChrome(pg: SitePageSummary): boolean {
		return !isSystem(pg) && CUSTOM_CHROME_SLUGS.has(pg.slug);
	}

	function routePath(slug: string): string {
		if (slug === 'home') return '/';
		return `/${slug}`;
	}

	const filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return (data.sitePages ?? []).filter((pg) => {
			if (statusFilter === 'published' && !pg.liveSlug) return false;
			if (statusFilter === 'draft' && pg.status !== 'draft') return false;
			if (q && !pg.title.toLowerCase().includes(q) && !pg.slug.toLowerCase().includes(q)) {
				return false;
			}
			return true;
		});
	});

	async function toggleStatus(pg: SitePageSummary) {
		if (busyId) return;
		busyId = pg.id;
		errorMsg = '';
		try {
			const next = pg.status === 'published' ? 'draft' : 'published';
			await api(`/api/site/pages/${encodeURIComponent(pg.id)}`, {
				method: 'PATCH',
				json: { status: next, expectedUpdatedAt: pg.updatedAt, unpublish: next === 'draft' ? true : undefined }
			});
			await invalidateAll();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not update page status.';
		} finally {
			busyId = null;
		}
	}

	async function confirmDelete() {
		if (!pendingDelete) return;
		deleting = true;
		errorMsg = '';
		try {
			await api(`/api/site/pages/${encodeURIComponent(pendingDelete.id)}`, {
				method: 'DELETE'
			});
			pendingDelete = null;
			await invalidateAll();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not delete page.';
		} finally {
			deleting = false;
		}
	}

	async function createPage(payload: { title: string; slug: string; blocks: PageBlock[] }) {
		creatingPage = true;
		createError = null;
		try {
			const res = await api<{ page: SitePageRecord }>('/api/site/pages', {
				method: 'POST',
				json: {
					title: payload.title,
					slug: payload.slug,
					blocks: payload.blocks,
					status: 'draft'
				}
			});
			newPageOpen = false;
			await invalidateAll();
			await goto(`/web/builder?page=${encodeURIComponent(res.page.slug)}`);
		} catch (e) {
			createError = e instanceof Error ? e.message : 'Could not create page.';
		} finally {
			creatingPage = false;
		}
	}
</script>

<!-- Remount on navigation so editor/autosave state never leaks between pages. -->
<svelte:head>
	{#if isWebProject}
		<title>Pages · Website</title>
	{/if}
</svelte:head>

{#key data.page.id}
	{#if isWebProject}
		<div class="flex min-h-full flex-col">
			<div class="mx-auto w-full max-w-5xl flex-1 px-3 pt-5 pb-10 sm:px-6 sm:pt-7">
				<div class="mb-5 flex flex-wrap items-end justify-between gap-3">
					<div>
						<p class="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">
							{data.siteHost}
						</p>
						<h1 class="mt-0.5 text-xl font-semibold tracking-tight text-text">
							Website Pages
						</h1>
						<p class="mt-1 max-w-2xl text-xs text-muted">
							Static pages, header, and footer built with visual blocks in Studio. For rich-text articles &amp; blog posts, use <a href="/web/content" class="font-medium text-accent hover:underline">Posts</a>.
						</p>
					</div>
					<div class="flex flex-wrap items-center gap-2">
						<a
							href="/web/content"
							class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text shadow-xs transition-colors hover:border-border-strong hover:bg-surface-alt"
						>
							<Globe size={13} class="text-muted" aria-hidden="true" />
							Blog Posts
						</a>
						<button
							type="button"
							onclick={() => {
								createError = null;
								newPageOpen = true;
							}}
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90"
						>
							<Plus size={14} aria-hidden="true" />
							New page
						</button>
					</div>
				</div>

				<div class="mb-5 flex flex-wrap items-center gap-3">
					<div class="relative min-w-52 flex-1">
						<Search size={15} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
						<input
							type="search"
							placeholder="Search pages…"
							bind:value={search}
							aria-label="Search pages"
							class="w-full rounded-xl border border-border bg-surface/80 py-2 pr-3 pl-9 text-sm text-text transition-colors focus:border-border-strong focus:ring-2 focus:ring-accent/20 focus:outline-none"
						/>
					</div>
					<div class="inline-flex rounded-xl border border-border bg-surface-alt p-1" role="group" aria-label="Filter by status">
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
						<FileText size={24} class="mx-auto mb-2 text-muted" aria-hidden="true" />
						<p class="text-sm text-muted">
							{data.sitePages.length === 0 ? 'No website pages yet.' : 'No pages match your filters.'}
						</p>
					</div>
				{:else}
					<div class="space-y-3">
						{#each filtered as pg (pg.id)}
							{const sys = $derived(isSystem(pg))}
							{const chrome = $derived(isChrome(pg))}
							<article class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 transition-colors hover:border-border-strong">
								<div class="flex min-w-0 flex-1 items-center gap-3">
									<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-alt text-muted">
										{#if chrome}
											<Layers size={14} aria-hidden="true" />
										{:else}
											<FileText size={14} aria-hidden="true" />
										{/if}
									</span>
									<div class="min-w-0 flex-1">
										<div class="flex flex-wrap items-center gap-2">
											<h2 class="truncate text-[13px] font-medium text-text">{pg.title}</h2>
											<span
												class={[
													'rounded-full px-1.5 py-0.5 text-[10.5px] font-medium capitalize',
													pg.status === 'published'
														? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-400'
														: 'bg-surface-alt text-muted'
												]}
											>
												{pg.liveSlug && pg.status === 'draft' ? 'Live + draft' : pg.status}
											</span>
											{#if sys}
												<span class="inline-flex items-center gap-1 rounded-full border border-border bg-surface-alt px-1.5 py-0.5 text-[10.5px] text-muted">
													<Lock size={9} aria-hidden="true" />
													System
												</span>
											{:else if chrome}
												<span class="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-medium text-accent">
													Site Chrome
												</span>
											{/if}
											{#if pg.showInNav}
												<span class="rounded-full border border-border px-1.5 py-0.5 text-[10.5px] text-muted">
													In nav
												</span>
											{/if}
										</div>
										<p class="mt-0.5 truncate font-mono text-[11px] text-muted">
											{routePath(pg.slug)} · {pg.blockCount} {pg.blockCount === 1 ? 'block' : 'blocks'}
										</p>
									</div>
								</div>

								<div class="flex flex-wrap items-center gap-2">
									<a
										href="/web/builder?page={encodeURIComponent(pg.slug)}"
										class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90"
									>
										<LayoutTemplate size={13} aria-hidden="true" />
										Edit in Studio
									</a>
									<button
										type="button"
										disabled={busyId === pg.id}
										class="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt disabled:opacity-50"
										onclick={() => void toggleStatus(pg)}
									>
										{pg.status === 'published' ? 'Unpublish' : pg.liveSlug ? 'Update live' : 'Publish'}
									</button>
									{#if pg.liveSlug && !chrome}
										<a
											href="{data.siteUrl}{routePath(pg.liveSlug)}"
											target="_blank"
											rel="noopener noreferrer"
											class="inline-flex items-center rounded-lg border border-border p-1.5 text-muted hover:bg-surface-alt hover:text-text"
											aria-label="Open live page"
										>
											<ExternalLink size={13} aria-hidden="true" />
										</a>
									{/if}
									{#if !sys}
										<button
											type="button"
											class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:border-red-500/40 hover:text-red-600"
											aria-label="Delete {pg.title}"
											onclick={() => (pendingDelete = pg)}
										>
											<Trash2 size={14} aria-hidden="true" />
										</button>
									{/if}
								</div>
							</article>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<NewPageDialog
			bind:open={newPageOpen}
			busy={creatingPage}
			error={createError}
			onCreate={(payload) => void createPage(payload)}
		/>

		<ConfirmDialog
			open={Boolean(pendingDelete)}
			title="Delete page?"
			message={pendingDelete ? `Permanently delete “${pendingDelete.title}” (${routePath(pendingDelete.slug)})?` : ''}
			confirmLabel="Delete"
			danger
			busy={deleting}
			oncancel={() => (pendingDelete = null)}
			onconfirm={() => void confirmDelete()}
		/>
	{:else}
		<PageView page={data.page} rows={data.rows} settings={data.settings} initialBacklinks={data.backlinks} />
	{/if}
{/key}
