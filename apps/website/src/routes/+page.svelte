<script lang="ts">
	import Seo from "#lib/components/Seo.svelte";
	import { SITE } from "#lib/shared/site";
	import { buildFaqJsonLd } from "#ui/blocks.js";
	import PageBlocks from "#ui/components/PageBlocks.svelte";

	let { data } = $props();

	const siteContent = $derived(data.siteContent);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const seoTitle = $derived(siteContent?.seo?.title?.trim() || SITE.title);
	const seoDescription = $derived(siteContent?.seo?.description?.trim() || SITE.description);
	const seoAuthor = $derived(siteContent?.seo?.author?.trim() || SITE.author);
	const seoLocale = $derived(siteContent?.seo?.locale?.trim() || "en-IN");
	const siteUrl = $derived((siteContent?.seo?.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));

	const hasBuilderHome = $derived(
		Boolean(data.homePage && data.homePage.blocks.some((b) => !b.hidden)),
	);
	const pageTitle = $derived(
		data.homePage ? data.homePage.seo.title || data.homePage.title : seoTitle,
	);
	const pageDescription = $derived(
		data.homePage ? data.homePage.seo.description || data.homePage.description : seoDescription,
	);
	const pageSchema = $derived.by(() => {
		const base: Record<string, unknown> = {
			"@context": "https://schema.org",
			"@type": data.homePage?.seo.schemaType || "WebSite",
			name: data.homePage ? pageTitle : brandName,
			description: pageDescription,
			url: siteUrl,
			inLanguage: seoLocale,
		};
		const faqSchema = data.homePage ? buildFaqJsonLd(data.homePage.blocks) : null;
		return faqSchema ? [base, faqSchema] : base;
	});
</script>

<Seo
	title={pageTitle}
	description={pageDescription}
	author={seoAuthor}
	canonical={data.homePage?.seo.canonical || undefined}
	image={data.homePage?.seo.ogImageUrl || undefined}
	noindex={data.homePage?.seo.noindex ?? false}
	schema={pageSchema}
/>

{#if hasBuilderHome && data.homePage}
	<PageBlocks
		blocks={data.homePage.blocks}
		siteData={{
			brand: data.siteContent?.brand,
			navLinks: data.navLinks,
			youtubeUrl: data.youtubeUrl,
			entries: data.latest,
			videos: data.videoCatalog?.videos ?? [],
			shorts: data.videoCatalog?.shorts ?? [],
			playlists: data.videoCatalog?.playlists ?? [],
			videoStats: data.videoCatalog?.stats ?? null,
		}}
	/>
{:else}
	<section style="max-width: 42rem; margin: 0 auto; padding: 6rem 1.5rem; text-align: center;">
		<p style="color: var(--text-muted); font-size: 0.9rem;">
			{data.previewPage
				? "No visible sections. Add a block or check device visibility."
				: "Customize the home page in the CMS Web Builder to publish content here."}
		</p>
	</section>
{/if}
