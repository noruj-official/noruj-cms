<script lang="ts">
	import EntryDetail from "#lib/components/EntryDetail.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { getEntryPath, toAbsoluteUrl } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";

	let { data } = $props();

	const entryUrl = $derived(`${SITE.url}${getEntryPath(data.entry)}`);
	const publishedIso = $derived(new Date(data.entry.publishedAt).toISOString());
	const modifiedIso = $derived(
		new Date(data.entry.updatedAt ?? data.entry.publishedAt).toISOString(),
	);
	const imageUrl = $derived(
		data.entry.coverUrl ? toAbsoluteUrl(data.entry.coverUrl) : undefined,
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
			inLanguage: "en-IN",
			url: entryUrl,
			mainEntityOfPage: {
				"@type": "WebPage",
				"@id": entryUrl,
			},
			...(imageUrl ? { image: imageUrl } : {}),
			author: {
				"@type": "Person",
				name: SITE.author,
				url: `${SITE.url}/about`,
			},
			publisher: {
				"@type": "Organization",
				name: SITE.name,
				url: SITE.url,
			},
		},
		{
			"@context": "https://schema.org",
			"@type": "BreadcrumbList",
			itemListElement: [
				{ "@type": "ListItem", position: 1, name: "Home", item: `${SITE.url}/` },
				{
					"@type": "ListItem",
					position: 2,
					name: data.route.label,
					item: `${SITE.url}/${data.route.slug}`,
				},
				{ "@type": "ListItem", position: 3, name: data.entry.title, item: entryUrl },
			],
		},
	]);
</script>

<Seo
	title={data.entry.title}
	description={data.entry.summary || data.entry.title}
	type="article"
	image={data.entry.coverUrl || undefined}
	imageAlt={data.entry.title}
	publishedTime={publishedIso}
	modifiedTime={modifiedIso}
	section={sectionLabel}
	canonical={entryUrl}
	{schema}
/>
<EntryDetail
	entry={data.entry}
	categoryLabel={data.categoryLabel}
	html={data.html}
	backHref="/{data.route.slug}"
	backLabel="Back to {data.route.label}"
/>
