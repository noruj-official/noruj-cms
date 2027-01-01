<script lang="ts">
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import Search from "@lucide/svelte/icons/search";
	import X from "@lucide/svelte/icons/x";
	import { replaceState } from "$app/navigation";
	import { page } from "$app/state";
	import EntryCard from "#lib/components/EntryCard.svelte";
	import type { LabEntrySummary } from "#lib/server/studio";
	import { showsCategoryFilters as shouldShowCategoryFilters } from "#lib/shared/collections";
	import { getEntryPath } from "#lib/shared/seo";
	import { DEFAULT_TAXONOMY_LABELS, type CategoryItem, type LabCategory, type SiteContent, type TaxonomyLabels } from "#lib/shared/site";

	let {
		entries,
		categories,
		category,
		categoryLabels = DEFAULT_TAXONOMY_LABELS,
		basePath,
		eyebrow = "",
		heading = "Posts",
		headingAccent = "",
		lead = "",
		emptyText = "",
		layout = "grid",
		showCategoryFilters = true,
		youtubeEnabled = true,
		youtubeHref = "/videos",
	}: {
		entries: LabEntrySummary[];
		categories: CategoryItem[];
		category?: LabCategory;
		categoryLabels?: TaxonomyLabels;
		basePath: string;
		eyebrow?: string;
		heading?: string;
		headingAccent?: string;
		lead?: string;
		emptyText?: string;
		layout?: "grid" | "list";
		showCategoryFilters?: boolean;
		youtubeEnabled?: boolean;
		youtubeHref?: string;
	} = $props();
	const showFilters = $derived(shouldShowCategoryFilters({ showCategoryFilters }));
	// Old category bookmarks should never silently hide posts without a filter control.
	let activeCategory = $derived<LabCategory | undefined>(showFilters ? category : undefined);
	let search = $state("");

	const categoryShortMap = $derived(
		Object.fromEntries(categories.map((c) => [c.id, c.short])),
	);

	const categoryCounts = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const post of entries) {
			counts[post.category] = (counts[post.category] ?? 0) + 1;
		}
		return counts;
	});

	function selectCategory(next?: LabCategory) {
		activeCategory = next;
		const href = next ? `${basePath}?category=${next}` : basePath;
		replaceState(href, {});
	}

	const matches = $derived.by(() => {
		const query = search.trim().toLowerCase();
		return entries.filter((post) => {
			if (activeCategory && post.category !== activeCategory) return false;
			if (!query) return true;
			return [post.title, post.summary, post.category, categoryShortMap[post.category] ?? ""].some((text) =>
				text.toLowerCase().includes(query),
			);
		});
	});

	const spotlight = $derived(
		!activeCategory && !search.trim()
			? entries.find((e) => e.featured) ?? null
			: null,
	);

	const gridEntries = $derived(
		spotlight ? matches.filter((e) => e.id !== spotlight.id) : matches,
	);

	const locale = $derived(
		(page.data as { siteContent?: SiteContent } | undefined)?.siteContent?.seo?.locale?.trim() || "en-IN",
	);

	function formatDate(date: Date | string) {
		const d = new Date(date);
		try {
			return d.toLocaleDateString(locale, {
				year: "numeric",
				month: "short",
				day: "numeric",
			});
		} catch {
			return d.toLocaleDateString("en-IN", {
				year: "numeric",
				month: "short",
				day: "numeric",
			});
		}
	}
</script>

<section class="page-hero">
	<div>
		{#if eyebrow && eyebrow !== heading}<p class="eyebrow">{eyebrow}</p>{/if}
		<h1>{heading} <em>{headingAccent}</em></h1>
		<p class="lead">{lead}</p>
	</div>
	<div class="page-stats" aria-label="{heading} stats">
		<div class="page-stat">
			<strong class="tabular">{entries.length}</strong>
			<span>{entries.length === 1 ? "Post" : "Posts"}</span>
		</div>
		<div class="page-stat">
			<strong class="tabular">{categories.length}</strong>
			<span>{categories.length === 1 ? categoryLabels.singular : categoryLabels.plural}</span>
		</div>
	</div>
</section>

{#if spotlight}
	<a href={getEntryPath(spotlight)} class="spotlight-card">
		<div class="spotlight-media">
			{#if spotlight.coverUrl}
				<img src={spotlight.coverUrl} alt="" fetchpriority="high" decoding="async" />
			{:else}
				<div class="cover-placeholder" style="width: 100%; height: 100%;" aria-hidden="true">
					<span>{categoryShortMap[spotlight.category] ?? spotlight.category}</span>
				</div>
			{/if}
		</div>
		<div class="spotlight-body">
			<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem;">
				<span class="badge badge-published">Featured</span>
				<span class="badge">{categoryShortMap[spotlight.category] ?? spotlight.category}</span>
				<span class="tabular" style="font-size: 0.8rem; color: var(--text-muted);">{formatDate(spotlight.publishedAt)}</span>
			</div>
			<h2>{spotlight.title}</h2>
			{#if spotlight.summary}<p class="card-clamp-3">{spotlight.summary}</p>{/if}
			<span class="spotlight-cta">Read full post <ArrowUpRight size={16} /></span>
		</div>
	</a>
{/if}

<div class={showFilters ? "videos-toolbar" : "mb-6 flex"}>
	{#if showFilters}
		<nav class="pill-row" style="margin: 0;" aria-label="{heading} {categoryLabels.plural.toLowerCase()}">
			<button type="button" class="pill" aria-current={!activeCategory ? "page" : undefined} onclick={() => selectCategory(undefined)}>
				All <span class="pill-count tabular">{entries.length}</span>
			</button>
			{#each categories as cat (cat.id)}
				{@const count = categoryCounts[cat.id] ?? 0}
				<button type="button" class="pill" aria-current={activeCategory === cat.id ? "page" : undefined} onclick={() => selectCategory(cat.id)}>
					{cat.short}
					{#if count > 0}<span class="pill-count tabular">{count}</span>{/if}
				</button>
			{/each}
		</nav>
	{/if}
	<label class="feed-search" style:flex={showFilters ? "0 1 260px" : "1 1 auto"}>
		<Search size={15} />
		<input type="search" placeholder="Search posts…" bind:value={search} aria-label="Search posts" />
		{#if search}
			<button type="button" class="feed-search-clear" aria-label="Clear search" onclick={() => (search = "")}>
				<X size={14} />
			</button>
		{/if}
	</label>
</div>

{#if matches.length}
	{#if activeCategory || search.trim()}
		<p style="margin: 0 0 1rem; font-size: 0.84rem; color: var(--text-muted);" class="tabular">
			Showing {matches.length} {matches.length === 1 ? "post" : "posts"}
		</p>
	{/if}
	{#if gridEntries.length}
		{#if layout === "list"}
			<div class="divide-y divide-border rounded-2xl border border-border bg-surface">
				{#each gridEntries as entry (entry.id)}
					<a
						href={getEntryPath(entry)}
						class="group flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface-alt/50"
					>
						<div class="min-w-0 flex-1 space-y-1">
							<div class="flex flex-wrap items-center gap-2">
								<span class="badge">{categoryShortMap[entry.category] ?? entry.category}</span>
								<span class="tabular text-xs text-muted">{formatDate(entry.publishedAt)}</span>
							</div>
							<h2 class="font-serif text-xl tracking-tight text-text group-hover:text-accent">{entry.title}</h2>
							{#if entry.summary}
								<p class="line-clamp-2 text-sm text-muted">{entry.summary}</p>
							{/if}
						</div>
						<ArrowUpRight size={18} class="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" aria-hidden="true" />
					</a>
				{/each}
			</div>
		{:else}
			<div class="grid">
				{#each gridEntries as entry (entry.id)}
					<EntryCard {entry} categoryLabel={categoryShortMap[entry.category]} />
				{/each}
			</div>
		{/if}
	{/if}
{:else}
	<div class="lab-panel" role="status" style="text-align: center; padding: 2.5rem 1.5rem;">
		{#if activeCategory || search.trim()}
			<p style="margin: 0 0 1rem; color: var(--text-muted);">No posts match these filters.</p>
			<button type="button" class="btn" onclick={() => { search = ""; selectCategory(undefined); }}>Clear filters</button>
		{:else}
			<p style="margin: 0 0 1rem; color: var(--text-muted);">{emptyText || "There are no published posts yet."}</p>
			{#if youtubeEnabled}
				<a class="btn" href={youtubeHref}>Watch videos</a>
			{/if}
		{/if}
	</div>
{/if}
