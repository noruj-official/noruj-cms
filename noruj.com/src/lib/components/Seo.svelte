<script lang="ts">
	import { page } from "$app/state";
	import { formatCanonicalUrl, toAbsoluteUrl, truncateDescription } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";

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
	}

	let {
		title = SITE.title,
		description = SITE.description,
		type = "website",
		image,
		imageAlt,
		publishedTime,
		modifiedTime,
		section,
		author = SITE.author,
		canonical,
		noindex = false,
		schema,
	}: Props = $props();

	const fullTitle = $derived(
		title === SITE.title ? title : `${title} · ${SITE.name}`,
	);
	const metaDescription = $derived(truncateDescription(description || SITE.description, 160));
	const canonicalUrl = $derived(
		canonical ? toAbsoluteUrl(canonical) : formatCanonicalUrl(page.url.pathname),
	);
	const ogImage = $derived(
		toAbsoluteUrl(image || "/images/noor-portrait.webp"),
	);
	const ogImageAlt = $derived(imageAlt || fullTitle);
	const robots = $derived(
		noindex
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
	<meta name="author" content={author} />
	<meta name="robots" content={robots} />
	<link rel="canonical" href={canonicalUrl} />

	<meta property="og:site_name" content={SITE.name} />
	<meta property="og:locale" content="en_IN" />
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={metaDescription} />
	<meta property="og:type" content={type} />
	<meta property="og:url" content={canonicalUrl} />
	<meta property="og:image" content={ogImage} />
	<meta property="og:image:alt" content={ogImageAlt} />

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
		<meta property="article:author" content={`${SITE.url}/about`} />
	{/if}

	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={metaDescription} />
	<meta name="twitter:image" content={ogImage} />
	<meta name="twitter:image:alt" content={ogImageAlt} />

	{#if jsonLdPayload}
		{@html `<script type="application/ld+json">${jsonLdPayload}</script>`}
	{/if}
</svelte:head>
