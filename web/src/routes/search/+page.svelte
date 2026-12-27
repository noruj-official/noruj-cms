<script lang="ts">
	import Search from "@lucide/svelte/icons/search";
	import EntryCard from "#lib/components/EntryCard.svelte";
	import Seo from "#lib/components/Seo.svelte";

	let { data } = $props();

	const query = $derived(data.query ?? "");
	const entries = $derived(data.entries ?? []);
	const failed = $derived(Boolean(data.failed));
	const hasValidQuery = $derived(query.length >= 2);
	const categoryShortMap = $derived(
		Object.fromEntries((data.categories ?? []).map((c) => [c.id, c.short])),
	);
</script>

<Seo
	title={hasValidQuery ? `Search: ${query}` : "Search"}
	description="Search published posts, notes, and builds."
	noindex={true}
/>

<section class="page-hero">
	<div>
		<p class="eyebrow">Search</p>
		<h1>Find <em>posts &amp; notes.</em></h1>
		<p class="lead">Search across titles, summaries, and full write-ups.</p>
	</div>
</section>

<form action="/search" method="GET" class="mb-8 flex flex-wrap items-center gap-3" role="search">
	<label class="feed-search min-w-[220px] flex-1">
		<Search size={16} aria-hidden="true" />
		<input
			type="search"
			name="q"
			value={query}
			maxlength="120"
			placeholder="Search builds, notes, topics…"
			aria-label="Search query"
		/>
	</label>
	<button type="submit" class="btn btn-primary">Search</button>
</form>

{#if !hasValidQuery}
	<div class="lab-panel py-10 text-center" role="status">
		<p class="m-0 text-muted">Enter at least 2 characters to search published posts.</p>
	</div>
{:else if failed}
	<div class="lab-panel py-10 text-center" role="alert">
		<p class="m-0 text-muted">Search is temporarily unavailable. Please try again in a moment.</p>
	</div>
{:else if entries.length === 0}
	<div class="lab-panel py-10 text-center" role="status">
		<p class="m-0 text-muted">No published posts matched “{query}”.</p>
	</div>
{:else}
	<p class="tabular mb-4 text-[0.84rem] text-muted">
		{entries.length} {entries.length === 1 ? "result" : "results"} for “{query}”
	</p>
	<div class="grid">
		{#each entries as entry (entry.id)}
			<EntryCard {entry} categoryLabel={categoryShortMap[entry.category]} />
		{/each}
	</div>
{/if}
