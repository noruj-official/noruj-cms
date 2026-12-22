<script lang="ts">
	import EntryDetail from "#lib/components/EntryDetail.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { SITE } from "#lib/shared/site";

	let { data } = $props();

	const publishedIso = $derived(new Date(data.entry.publishedAt).toISOString());
	const schema = $derived({
		"@context": "https://schema.org",
		"@type": "TechArticle",
		headline: data.entry.title,
		description: data.entry.summary || data.entry.title,
		datePublished: publishedIso,
		url: `${SITE.url}/lab/${data.entry.slug}`,
		...(data.entry.coverUrl ? { image: data.entry.coverUrl } : {}),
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
	});
</script>

<Seo
	title={data.entry.title}
	description={data.entry.summary || data.entry.title}
	type="article"
	image={data.entry.coverUrl || undefined}
	publishedTime={publishedIso}
	{schema}
/>
<EntryDetail
	entry={data.entry}
	categoryLabel={data.categoryLabel}
	html={data.html}
	backHref="/lab"
	backLabel="All posts"
/>
