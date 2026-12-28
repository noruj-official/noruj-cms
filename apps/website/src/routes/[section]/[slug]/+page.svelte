<script lang="ts">
	import EntryDetail from "#lib/components/EntryDetail.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { getEntryPath, toAbsoluteUrl } from "#lib/shared/seo";
	import { SITE, type SiteContent } from "#lib/shared/site";
	import PageBlocks from "#ui/components/PageBlocks.svelte";

	let { data } = $props();

	const siteContent = $derived((data as { siteContent?: SiteContent }).siteContent);
	const siteName = $derived(siteContent?.brand.name?.trim() || SITE.name);
	const siteAuthor = $derived(siteContent?.seo.author?.trim() || SITE.author);
	const siteUrl = $derived((siteContent?.seo.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));

	const entryUrl = $derived(`${siteUrl}${getEntryPath(data.entry)}`);
	const publishedIso = $derived(new Date(data.entry.publishedAt).toISOString());
	const modifiedIso = $derived(
		new Date(data.entry.updatedAt ?? data.entry.publishedAt).toISOString(),
	);
	const imageUrl = $derived(
		data.entry.coverUrl ? toAbsoluteUrl(data.entry.coverUrl, siteUrl) : undefined,
	);
	const sectionLabel = $derived(data.categoryLabel ?? data.route.label);

	const schema = $derived([
		{
			"@context": "https://schema.org",
			"@type": "TechArticle",
			headline: data.entry.title,
			description: data.entry.summary || data.entry.title,
			datePublished: publishedIso,
			dateModified: modifiedIso,
			articleSection: sectionLabel,
			url: entryUrl,
			mainEntityOfPage: {
				"@type": "WebPage",
				"@id": entryUrl,
			},
			...(imageUrl ? { image: imageUrl } : {}),
			author: {
				"@type": "Person",
				name: siteAuthor,
				url: `${siteUrl}/about`,
			},
			publisher: {
				"@type": "Organization",
				name: siteName,
				url: siteUrl,
			},
		},
		{
			"@context": "https://schema.org",
			"@type": "BreadcrumbList",
			itemListElement: [
				{ "@type": "ListItem", position: 1, name: "Home", item: `${siteUrl}/` },
				{
					"@type": "ListItem",
					position: 2,
					name: data.route.label,
					item: `${siteUrl}/${data.route.slug}`,
				},
				{ "@type": "ListItem", position: 3, name: data.entry.title, item: entryUrl },
			],
		},
	]);
</script>

<Seo
	title={data.entry.seo?.title || data.entry.title}
	description={data.entry.seo?.description || data.entry.summary || data.entry.title}
	type="article"
	image={data.entry.seo?.ogImageUrl || data.entry.coverUrl || undefined}
	imageAlt={data.entry.title}
	publishedTime={publishedIso}
	modifiedTime={modifiedIso}
	section={sectionLabel}
	canonical={data.entry.seo?.canonical || entryUrl}
	noindex={data.isPreview || Boolean(data.entry.seo?.noindex)}
	{schema}
/>
{#if data.isPreview}
	<div
		role="status"
		class="mb-6 flex items-center gap-2 rounded-lg border border-border bg-surface-alt px-4 py-2.5 text-sm text-text"
	>
		<span>Preview mode - this draft is not publicly visible.</span>
	</div>
{/if}
{#if data.entry.layoutMode === "blocks" && data.entry.blocks?.length}
	<PageBlocks
		blocks={data.entry.blocks}
		siteData={{ brand: data.brand, navLinks: data.navLinks, youtubeUrl: data.youtubeUrl, currentPath: getEntryPath(data.entry) }}
	/>
{:else}
	<EntryDetail
		entry={data.entry}
		categoryLabel={data.categoryLabel}
		html={data.html}
		backHref="/{data.route.slug}"
		backLabel="Back to {data.route.label}"
	/>
	{#if data.entry.layoutMode === "hybrid" && data.entry.blocks?.length}
		<div class="mt-10">
			<PageBlocks
				blocks={data.entry.blocks}
				siteData={{ brand: data.brand, navLinks: data.navLinks, youtubeUrl: data.youtubeUrl, currentPath: getEntryPath(data.entry) }}
			/>
		</div>
	{/if}
{/if}
