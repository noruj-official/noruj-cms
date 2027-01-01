<script lang="ts">
	import { contentWidth } from "#ui/content-width.js";
	import StudioFeed from "#lib/components/StudioFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { showsCategoryFilters } from "#lib/shared/collections";
	import { getEntryPath } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";
	import { buildFaqJsonLd } from "#ui/blocks.js";
	import PageBlocks from "#ui/components/PageBlocks.svelte";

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
	const customPageTitle = $derived(
		data.isCustomPage && data.customPage
			? data.customPage.seo.title || data.customPage.title
			: "",
	);
	const customPageDescription = $derived(
		data.isCustomPage && data.customPage
			? data.customPage.seo.description || data.customPage.description
			: "",
	);
	const customPageSchema = $derived.by(() => {
		if (!data.isCustomPage || !data.customPage) return undefined;
		const pageSchema: Record<string, unknown> = {
			"@context": "https://schema.org",
			"@type": data.customPage.seo.schemaType || "WebPage",
			name: customPageTitle,
			description: customPageDescription,
			url: `${siteUrl}/${data.customPage.slug}`,
		};
		const faqSchema = buildFaqJsonLd(data.customPage.blocks);
		return faqSchema ? [pageSchema, faqSchema] : pageSchema;
	});
</script>

{#if data.isCustomPage && data.customPage}
	<Seo
		title={customPageTitle}
		description={customPageDescription}
		canonical={data.customPage.seo.canonical || undefined}
		image={data.customPage.seo.ogImageUrl || undefined}
		noindex={data.customPage.seo.noindex}
		schema={customPageSchema}
	/>
	<PageBlocks
		blocks={data.customPage.blocks}
		siteData={{
			brand: data.brand,
			navLinks: data.navLinks,
			youtubeUrl: data.youtubeUrl,
			currentPath: `/${data.customPage.slug}`,
			entries: data.entries,
			videos: data.videoCatalog?.videos ?? [],
			shorts: data.videoCatalog?.shorts ?? [],
			playlists: data.videoCatalog?.playlists ?? [],
			videoStats: data.videoCatalog?.stats ?? null,
		}}
	/>
{:else if data.isVideos}
	{@const hasCustomVideos = Boolean(data.customVideosPage && data.customVideosPage.blocks.some((b) => !b.hidden))}
	<Seo
		title={data.customVideosPage ? (data.customVideosPage.seo.title || data.customVideosPage.title) : "Videos"}
		description={data.customVideosPage ? (data.customVideosPage.seo.description || data.customVideosPage.description) : ""}
		canonical={data.customVideosPage?.seo.canonical || undefined}
		image={data.customVideosPage?.seo.ogImageUrl || undefined}
		noindex={data.customVideosPage?.seo.noindex ?? false}
	/>
	{#if hasCustomVideos && data.customVideosPage}
		<PageBlocks
			blocks={data.customVideosPage.blocks}
			siteData={{
				brand: data.brand,
				navLinks: data.navLinks,
				youtubeUrl: data.youtubeUrl,
				currentPath: `/${data.youtube?.routeSlug || "videos"}`,
				entries: data.entries,
				videos: data.catalog?.videos ?? [],
				shorts: data.catalog?.shorts ?? [],
				playlists: data.catalog?.playlists ?? [],
				videoStats: data.catalog?.stats ?? null,
			}}
		/>
	{:else}
		<section style="max-width: 42rem; margin: 0 auto; padding: 6rem 1.5rem; text-align: center;">
			<p style="color: var(--text-muted); font-size: 0.9rem;">
				{data.previewPage ? "No visible sections. Add a block or check device visibility." : "Customize the _videos page in the CMS Web Builder to display your video listing."}
			</p>
		</section>
	{/if}
{:else if data.route}
	<Seo title={data.route.label} {description} {schema} />

	<div class={contentWidth}>
		{#if data.entries.length === 0 && data.route.description}
			<section class="mx-auto max-w-3xl py-12 text-center">
				<h1 class="font-serif text-4xl tracking-tight">{data.route.label}</h1>
				<p class="mt-3 text-muted">{data.route.description}</p>
				<p class="mt-6 text-sm text-muted">{emptyText}</p>
			</section>
		{:else}
			<StudioFeed
				entries={data.entries}
				categories={data.categories}
				category={data.category}
				categoryLabels={data.categoryLabels}
				basePath="/{data.route.slug}"
				eyebrow={data.route.label}
				heading={data.route.label}
				headingAccent=""
				lead={description}
				emptyText={siteContent?.lab?.emptyText?.trim() || ""}
				layout={data.route.layout ?? "grid"}
				showCategoryFilters={showsCategoryFilters(data.route)}
				youtubeEnabled={data.youtube?.enabled !== false}
				youtubeHref={`/${data.youtube?.routeSlug || "videos"}`}
			/>
		{/if}
	</div>
{/if}
