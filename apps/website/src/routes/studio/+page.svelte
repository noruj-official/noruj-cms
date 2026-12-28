<script lang="ts">
	import StudioFeed from "#lib/components/StudioFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { getEntryPath } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";
	import PageBlocks from "#ui/components/PageBlocks.svelte";

	type LabSiteContent = {
		brand?: { name?: string };
		seo?: { siteUrl?: string };
		lab?: {
			eyebrow?: string;
			headline?: string;
			subtitle?: string;
			emptyText?: string;
		};
	};

	let { data } = $props();

	const siteContent = $derived((data as { siteContent?: LabSiteContent }).siteContent);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const siteUrl = $derived((siteContent?.seo?.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));
	const labEyebrow = $derived(siteContent?.lab?.eyebrow?.trim() || "Independent Studio");
	const labHeadline = $derived(siteContent?.lab?.headline?.trim() || "");
	const labSubtitle = $derived(
		siteContent?.lab?.subtitle?.trim() ||
			"Experiments, hardware teardowns, AI tests, and what I learn along the way.",
	);
	const labEmptyText = $derived(siteContent?.lab?.emptyText?.trim() || "");
	const ytEnabled = $derived(data.youtube?.enabled !== false);
	const ytRouteHref = $derived(`/${data.youtube?.routeSlug || "videos"}`);
	const hasCustomBlog = $derived(
		Boolean(data.customBlogPage && data.customBlogPage.blocks.some((b) => !b.hidden)),
	);

	const schema = $derived({
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: `${labEyebrow} · ${brandName}`,
		description: labSubtitle,
		url: `${siteUrl}/studio`,
		mainEntity: {
			"@type": "ItemList",
			itemListElement: data.entries.slice(0, 20).map((entry, idx) => ({
				"@type": "ListItem",
				position: idx + 1,
				url: `${siteUrl}${getEntryPath(entry)}`,
				name: entry.title,
			})),
		},
	});
</script>

<Seo title={labEyebrow || "Studio"} description={labSubtitle} {schema} />

{#if hasCustomBlog && data.customBlogPage}
	<PageBlocks
		blocks={data.customBlogPage.blocks}
		siteData={{
			brand: data.brand,
			navLinks: data.navLinks,
			youtubeUrl: data.youtubeUrl,
			entries: data.entries,
			currentPath: "/studio",
		}}
	/>
{:else if data.entries.length === 0 && labEmptyText}
	<section class="page-hero">
		<div>
			<p class="eyebrow">{labEyebrow}</p>
			{#if labHeadline}
				<h1>{labHeadline}</h1>
			{:else}
				<h1>Builds & <em>field notes.</em></h1>
			{/if}
			<p class="lead">{labSubtitle}</p>
		</div>
		<div class="page-stats" aria-label="Studio stats">
			<div class="page-stat">
				<strong class="tabular">0</strong>
				<span>Posts</span>
			</div>
			<div class="page-stat">
				<strong class="tabular">{data.categories.length}</strong>
				<span>
					{data.categories.length === 1
						? data.categoryLabels.singular
						: data.categoryLabels.plural}
				</span>
			</div>
		</div>
	</section>
	<div class="lab-panel" role="status" style="text-align: center; padding: 2.5rem 1.5rem;">
		<p style="margin: 0 0 1rem; color: var(--text-muted);">{labEmptyText}</p>
		{#if ytEnabled}
			<a class="btn" href={ytRouteHref}>Watch videos</a>
		{/if}
	</div>
{:else}
	<StudioFeed
		entries={data.entries}
		categories={data.categories}
		category={data.category}
		categoryLabels={data.categoryLabels}
		eyebrow={labEyebrow}
		heading={labHeadline || "Builds &"}
		headingAccent={labHeadline ? "" : "field notes."}
		lead={labSubtitle}
		emptyText={labEmptyText}
		youtubeEnabled={ytEnabled}
		youtubeHref={ytRouteHref}
	/>
{/if}
