<script lang="ts">
	import {
		ArrowUpRight,
		Copy,
		Eye,
		EyeOff,
		FileText,
		Home,
		Layers,
		Lock,
		Plus,
		Trash2,
		User
	} from '@lucide/svelte';
	import { SYSTEM_PAGE_SLUGS, type SitePageRecord } from '#ui/blocks.js';
	import { CUSTOM_CHROME_SLUGS } from '#ui/custom-blocks.js';

	interface Props {
		pages: SitePageRecord[];
		activePageId: string | null;
		webProjectId: string | null;
		onSelect: (id: string) => void;
		onNewPage: () => void;
		onDuplicate: (page: SitePageRecord) => void;
		onDelete: (page: SitePageRecord) => void;
	}

	let {
		pages,
		activePageId,
		webProjectId,
		onSelect,
		onNewPage,
		onDuplicate,
		onDelete
	}: Props = $props();

	function isSystemPage(page: SitePageRecord): boolean {
		return Boolean(page.isSystem) || SYSTEM_PAGE_SLUGS.has(page.slug);
	}

	function routePath(slug: string): string {
		if (slug === 'home') return '/';
		return `/${slug}`;
	}

	const systemPages = $derived.by(() => {
		const list = pages.filter((p) => isSystemPage(p));
		return list.sort((a, b) => {
			if (a.slug === 'home') return -1;
			if (b.slug === 'home') return 1;
			if (a.slug === 'about') return -1;
			if (b.slug === 'about') return 1;
			return a.sortOrder - b.sortOrder;
		});
	});

	const customBlocks = $derived(pages.filter((p) => !isSystemPage(p) && CUSTOM_CHROME_SLUGS.has(p.slug)));
	const customPages = $derived(pages.filter((p) => !isSystemPage(p) && !CUSTOM_CHROME_SLUGS.has(p.slug)));
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<div class="flex-1 space-y-4 overflow-y-auto p-3">
		<!-- Protected Website Project Card -->
		<div class="rounded-xl border border-border bg-surface-alt/55 p-3">
			<div class="flex items-start justify-between gap-2">
				<div class="flex min-w-0 items-center gap-2">
					<span class="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
						<Lock size={13} aria-hidden="true" />
					</span>
					<div class="min-w-0">
						<p class="truncate text-xs font-semibold text-text">Website</p>
						<p class="text-[10px] font-medium text-muted">System · Protected</p>
					</div>
				</div>
				<span class="shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
					{pages.length} {pages.length === 1 ? 'page' : 'pages'}
				</span>
			</div>
			{#if webProjectId}
				<a
					href="/p/{webProjectId}"
					class="mt-2.5 inline-flex w-full items-center justify-between gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
					data-testid="builder-open-website-project-link"
				>
					<span>Open Project Table</span>
					<ArrowUpRight size={12} class="text-muted" aria-hidden="true" />
				</a>
			{/if}
		</div>

		<!-- System Pages -->
		<section class="space-y-1.5" aria-labelledby="builder-system-pages-heading">
			<div class="flex items-center justify-between px-1">
				<span
					id="builder-system-pages-heading"
					class="font-mono text-[10px] font-semibold tracking-wider text-muted uppercase"
				>
					System Pages
				</span>
			</div>

			{#if systemPages.length === 0}
				<p class="rounded-xl border border-dashed border-border px-3 py-3 text-[11px] text-muted">
					Home and About system pages will appear here once migration 0024 runs.
				</p>
			{:else}
				<ul class="space-y-1" aria-label="System pages">
					{#each systemPages as pg (pg.id)}
						{const active = $derived(activePageId === pg.id)}
						<li>
							<div
								class={[
									'group flex items-center gap-2 rounded-xl border p-2 transition-all',
									active
										? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
										: 'border-border bg-surface hover:border-border-strong'
								]}
							>
								<button
									type="button"
									onclick={() => onSelect(pg.id)}
									class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
									data-testid="builder-page-item-{pg.slug}"
								>
									<span class="grid size-6 shrink-0 place-items-center rounded-md bg-surface-alt text-muted">
										{#if pg.slug === 'home'}
											<Home size={12} aria-hidden="true" />
										{:else if pg.slug === 'about'}
											<User size={12} aria-hidden="true" />
										{:else}
											<FileText size={12} aria-hidden="true" />
										{/if}
									</span>
									<span class="min-w-0 flex-1">
										<span class="flex items-center justify-between gap-1.5">
											<span class="flex min-w-0 items-center gap-1">
												<span class="truncate text-xs font-semibold text-text">{pg.title}</span>
												<Lock size={9} class="shrink-0 text-muted/75" aria-hidden="true" />
											</span>
											<span
												class={[
													'inline-block size-1.5 shrink-0 rounded-full',
													pg.status === 'published' ? 'bg-emerald-500' : pg.liveSlug ? 'bg-amber-500' : 'bg-muted/50'
												]}
												title={pg.status === 'published' ? 'Published' : pg.liveSlug ? 'Live with draft changes' : 'Draft'}
												aria-label={pg.status === 'published' ? 'Published' : pg.liveSlug ? 'Live with draft changes' : 'Draft'}
											></span>
										</span>
										<span class="block truncate font-mono text-[10px] text-muted">{routePath(pg.slug)}</span>
									</span>
								</button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<!-- Custom Blocks (Global Header, Footer, Videos, Blog) -->
		{#if customBlocks.length > 0}
			<section class="space-y-1.5" aria-labelledby="builder-custom-blocks-heading">
				<div class="flex items-center justify-between px-1">
					<span
						id="builder-custom-blocks-heading"
						class="font-mono text-[10px] font-semibold tracking-wider text-muted uppercase"
					>
						Custom Blocks ({customBlocks.length})
					</span>
				</div>
				<ul class="space-y-1" aria-label="Custom blocks">
					{#each customBlocks as pg (pg.id)}
						{const active = $derived(activePageId === pg.id)}
						<li>
							<div
								class={[
									'group flex items-center gap-2 rounded-xl border p-2 transition-all',
									active
										? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
										: 'border-border bg-surface hover:border-border-strong'
								]}
							>
								<button
									type="button"
									onclick={() => onSelect(pg.id)}
									class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
									data-testid="builder-block-item-{pg.slug}"
								>
									<span class="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft/70 text-accent">
										<Layers size={12} aria-hidden="true" />
									</span>
									<span class="min-w-0 flex-1">
										<span class="flex items-center justify-between gap-1.5">
											<span class="truncate text-xs font-semibold text-text">{pg.title}</span>
											<span
												class={[
													'inline-block size-1.5 shrink-0 rounded-full',
													pg.status === 'published' ? 'bg-emerald-500' : pg.liveSlug ? 'bg-amber-500' : 'bg-muted/50'
												]}
												title={pg.status === 'published' ? 'Published' : pg.liveSlug ? 'Live with draft changes' : 'Draft'}
												aria-label={pg.status === 'published' ? 'Published' : pg.liveSlug ? 'Live with draft changes' : 'Draft'}
											></span>
										</span>
										<span class="block truncate font-mono text-[10px] text-muted">{pg.slug} · {pg.blockCount} {pg.blockCount === 1 ? 'block' : 'blocks'}</span>
									</span>
								</button>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<!-- Custom Pages -->
		<section class="space-y-1.5" aria-labelledby="builder-custom-pages-heading">
			<div class="flex items-center justify-between px-1">
				<span
					id="builder-custom-pages-heading"
					class="font-mono text-[10px] font-semibold tracking-wider text-muted uppercase"
				>
					Custom Pages ({customPages.length})
				</span>
			</div>

			{#if customPages.length === 0}
				<p class="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted">
					No custom pages yet.
				</p>
			{:else}
				<ul class="space-y-1" aria-label="Custom pages">
					{#each customPages as pg (pg.id)}
						{const active = $derived(activePageId === pg.id)}
						<li>
							<div
								class={[
									'group flex items-center gap-1.5 rounded-xl border p-2 transition-all',
									active
										? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
										: 'border-border bg-surface hover:border-border-strong'
								]}
							>
								<button
									type="button"
									onclick={() => onSelect(pg.id)}
									class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
									data-testid="builder-page-item-{pg.slug}"
								>
									<span class="min-w-0 flex-1">
										<span class="block truncate text-xs font-semibold text-text">{pg.title}</span>
										<span class="flex items-center gap-1.5 text-[10px] text-muted">
											<span
												class={[
													'inline-block size-1.5 shrink-0 rounded-full',
													pg.status === 'published' ? 'bg-emerald-500' : pg.liveSlug ? 'bg-amber-500' : 'bg-muted/50'
												]}
												aria-hidden="true"
											></span>
											<span class="truncate font-mono">{routePath(pg.slug)}</span>
										</span>
									</span>
								</button>

								<span
									class="shrink-0 text-muted/60"
									title={pg.showInNav ? 'Shown in navigation' : 'Hidden from navigation'}
									aria-label={pg.showInNav ? 'Shown in navigation' : 'Hidden from navigation'}
								>
									{#if pg.showInNav}
										<Eye size={11} aria-hidden="true" />
									{:else}
										<EyeOff size={11} aria-hidden="true" />
									{/if}
								</span>

								<div class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
									<button
										type="button"
										aria-label="Duplicate {pg.title}"
										title="Duplicate page"
										onclick={() => onDuplicate(pg)}
										class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text"
									>
										<Copy size={11} aria-hidden="true" />
									</button>
									<button
										type="button"
										aria-label="Delete {pg.title}"
										title="Delete page"
										onclick={() => onDelete(pg)}
										class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"
									>
										<Trash2 size={11} aria-hidden="true" />
									</button>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>

	<div class="shrink-0 border-t border-border p-3">
		<button
			type="button"
			onclick={onNewPage}
			class="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong bg-surface-alt/50 py-2 text-xs font-medium text-text transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent"
			data-testid="pages-panel-new-page-btn"
		>
			<Plus size={14} aria-hidden="true" />
			New page
		</button>
	</div>
</div>
