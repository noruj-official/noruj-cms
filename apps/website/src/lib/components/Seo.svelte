<script lang="ts">
	import { page } from "$app/state";
	import {
		formatCanonicalUrl,
		formatSeoTitle,
		toAbsoluteUrl,
		truncateDescription,
	} from "#lib/shared/seo";
	import { SITE, type SiteContent } from "#lib/shared/site";

	type JsonLd = Record<string, unknown>;

	interface Props {
		title?: string;
		description?: string;
		type?: "website" | "article" | "profile";
		image?: string;
		imageAlt?: string;
		publishedTime?: string;
		modifiedTime?: string;
		section?: string;
		author?: string;
		canonical?: string;
		noindex?: boolean;
		schema?: JsonLd | JsonLd[];
		siteContent?: SiteContent;
		siteName?: string;
		siteUrl?: string;
		ogImageUrl?: string;
		titleTemplate?: string;
	}

	let {
		title,
		description,
		type = "website",
		image,
		imageAlt,
		publishedTime,
		modifiedTime,
		section,
		author,
		canonical,
		noindex = false,
		schema,
		siteContent,
		siteName,
		siteUrl,
		ogImageUrl,
		titleTemplate,
	}: Props = $props();

	const activeContent = $derived(
		siteContent ?? (page.data as { siteContent?: SiteContent } | undefined)?.siteContent,
	);
	const resolvedSiteName = $derived(
		siteName?.trim() || activeContent?.brand.name || SITE.name,
	);
	const resolvedSiteUrl = $derived(
		(siteUrl?.trim() || activeContent?.seo.siteUrl || SITE.url).replace(/\/+$/, ""),
	);
	const resolvedDefaultTitle = $derived(
		activeContent?.seo.title || SITE.title,
	);
	const resolvedDefaultDescription = $derived(
		activeContent?.seo.description || SITE.description,
	);
	const resolvedAuthor = $derived(
		author?.trim() || activeContent?.seo.author || SITE.author,
	);
	const resolvedTemplate = $derived(
		titleTemplate?.trim() || activeContent?.seo.titleTemplate || "{title} · {name}",
	);
	const resolvedRobotsAllow = $derived(
		activeContent?.seo.robotsAllow ?? true,
	);
	const resolvedOgLocale = $derived(
		(activeContent?.seo.locale?.trim() || "en-IN").replace(/-/g, "_"),
	);

	const fullTitle = $derived(
		formatSeoTitle(title ?? resolvedDefaultTitle, {
			siteName: resolvedSiteName,
			defaultTitle: resolvedDefaultTitle,
			titleTemplate: resolvedTemplate,
		}),
	);
	const metaDescription = $derived(
		truncateDescription(description || resolvedDefaultDescription, 160),
	);
	const canonicalUrl = $derived(
		canonical
			? toAbsoluteUrl(canonical, resolvedSiteUrl)
			: formatCanonicalUrl(page.url.pathname, resolvedSiteUrl),
	);
	const fallbackOgImage = $derived(
		ogImageUrl?.trim() || activeContent?.brand.ogImageUrl || "",
	);
	const rawOgImage = $derived((image || fallbackOgImage).trim());
	const ogImage = $derived(rawOgImage ? toAbsoluteUrl(rawOgImage, resolvedSiteUrl) : "");
	const ogImageAlt = $derived(imageAlt || fullTitle);
	const robots = $derived(
		noindex || !resolvedRobotsAllow
			? "noindex, nofollow"
			: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
	);
	const jsonLdPayload = $derived.by(() => {
		if (!schema) return "";
		const items = Array.isArray(schema) ? schema : [schema];
		if (items.length === 0) return "";
		const payload =
			items.length === 1
				? items[0]
				: {
						"@context": "https://schema.org",
						"@graph": items.map((item) => {
							const copy = { ...item };
							delete copy["@context"];
							return copy;
						}),
					};
		return JSON.stringify(payload).replace(/</g, "\\u003c");
	});
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<meta name="description" content={metaDescription} />
	<meta name="author" content={resolvedAuthor} />
	<meta name="robots" content={robots} />
	<link rel="canonical" href={canonicalUrl} />

	<meta property="og:site_name" content={resolvedSiteName} />
	<meta property="og:locale" content={resolvedOgLocale} />
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={metaDescription} />
	<meta property="og:type" content={type} />
	<meta property="og:url" content={canonicalUrl} />
	{#if ogImage}
		<meta property="og:image" content={ogImage} />
		<meta property="og:image:alt" content={ogImageAlt} />
	{/if}

	{#if type === "article"}
		{#if publishedTime}
			<meta property="article:published_time" content={publishedTime} />
		{/if}
		{#if modifiedTime}
			<meta property="article:modified_time" content={modifiedTime} />
		{/if}
		{#if section}
			<meta property="article:section" content={section} />
		{/if}
		<meta property="article:author" content={`${resolvedSiteUrl}/about`} />
	{/if}

	<meta name="twitter:card" content={ogImage ? "summary_large_image" : "summary"} />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={metaDescription} />
	{#if ogImage}
		<meta name="twitter:image" content={ogImage} />
		<meta name="twitter:image:alt" content={ogImageAlt} />
	{/if}

	{#if jsonLdPayload}
		{@html `<script type="application/ld+json">${jsonLdPayload}</script>`}
	{/if}
</svelte:head>
