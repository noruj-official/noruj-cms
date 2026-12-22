<script lang="ts">
	import { page } from "$app/state";
	import { SITE } from "#lib/shared/site";

	interface Props {
		title?: string;
		description?: string;
		type?: "website" | "article" | "profile";
		image?: string;
		publishedTime?: string;
		noindex?: boolean;
		schema?: Record<string, unknown>;
	}

	let {
		title = SITE.title,
		description = SITE.description,
		type = "website",
		image,
		publishedTime,
		noindex = false,
		schema,
	}: Props = $props();

	const fullTitle = $derived(
		title === SITE.title ? title : `${title} · ${SITE.name}`,
	);
	const pathname = $derived(
		page.url.pathname.length > 1 ? page.url.pathname.replace(/\/+$/, "") : "/",
	);
	const canonical = $derived(`${SITE.url}${pathname}`);
	const ogImage = $derived(
		image
			? image.startsWith("http")
				? image
				: `${SITE.url}${image.startsWith("/") ? "" : "/"}${image}`
			: `${SITE.url}/images/noor-portrait.webp`,
	);
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<meta name="description" content={description} />
	{#if noindex}
		<meta name="robots" content="noindex, nofollow" />
	{/if}
	<link rel="canonical" href={canonical} />
	<meta property="og:site_name" content={SITE.name} />
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={description} />
	<meta property="og:type" content={type} />
	<meta property="og:image" content={ogImage} />
	<meta property="og:url" content={canonical} />
	{#if type === "article" && publishedTime}
		<meta property="article:published_time" content={publishedTime} />
	{/if}
	<meta name="twitter:card" content={image ? "summary_large_image" : "summary"} />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={ogImage} />
	{#if schema}
		{@html `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>`}
	{/if}
</svelte:head>
