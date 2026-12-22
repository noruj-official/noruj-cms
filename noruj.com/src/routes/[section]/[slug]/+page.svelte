<script lang="ts">
	import EntryDetail from "#lib/components/EntryDetail.svelte";
	import Seo from "#lib/components/Seo.svelte";

	let { data } = $props();
</script>

<Seo
	title={data.entry.title}
	description={data.entry.summary}
	image={data.entry.coverUrl || undefined}
	type="article"
/>
<EntryDetail
	entry={data.entry}
	categoryLabel={data.categoryLabel}
	html={data.html}
	backHref="/{data.route.slug}"
	backLabel="Back to {data.route.label}"
/>
