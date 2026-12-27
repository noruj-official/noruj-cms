<script lang="ts">
	import LabFeed from "#lib/components/LabFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { getEntryPath } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";
	import VideosPage from "../videos/+page.svelte";

	type SectionSiteContent = {
		brand?: { name?: string };
		seo?: { siteUrl?: string };
		lab?: { emptyText?: string };
	};

	let { data } = $props();

	const siteContent = $derived((data as { siteContent?: SectionSiteContent }).siteContent);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const siteUrl = $derived((siteContent?.seo?.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));
	const emptyText = $derived(
		siteContent?.lab?.emptyText?.trim() || "No pages published in this section yet.",
	);

	const description = $derived(
		data.route ? data.route.description || `${data.route.label} on ${brandName}.` : "",
	);

	const schema = $derived(
		data.route
			? {
					"@context": "https://schema.org",
					"@type": "CollectionPage",
					name: `${data.route.label} · ${brandName}`,
					description,
					url: `${siteUrl}/${data.route.slug}`,
					...(data.entries.length > 0
						? {
								mainEntity: {
									"@type": "ItemList",
									itemListElement: data.entries.slice(0, 20).map((entry, idx) => ({
										"@type": "ListItem",
										position: idx + 1,
										url: `${siteUrl}${getEntryPath(entry)}`,
										name: entry.title,
									})),
								},
							}
						: {}),
				}
			: undefined,
	);
</script>

{#if data.isVideos}
	<VideosPage data={data as unknown as Parameters<typeof VideosPage>[1]["data"]} />
{:else if data.route}
	<Seo title={data.route.label} {description} {schema} />

	{#if data.entries.length === 0 && data.route.description}
		<section class="mx-auto max-w-3xl py-12 text-center">
			<h1 class="font-serif text-4xl tracking-tight">{data.route.label}</h1>
			<p class="mt-3 text-muted">{data.route.description}</p>
			<p class="mt-6 text-sm text-muted">{emptyText}</p>
		</section>
	{:else}
		<LabFeed
			entries={data.entries}
			categories={data.categories}
			category={data.category}
			categoryLabels={data.categoryLabels}
			basePath="/{data.route.slug}"
			eyebrow={data.route.label}
			heading={data.route.label}
			headingAccent=""
			lead={description}
		/>
	{/if}
{/if}
