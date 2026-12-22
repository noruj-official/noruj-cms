<script lang="ts">
	import LabFeed from "#lib/components/LabFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { getEntryPath } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";

	let { data } = $props();

	const schema = $derived({
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: `Lab · ${SITE.name}`,
		description: "Builds, experiments and field notes from Noor’s workbench.",
		url: `${SITE.url}/lab`,
		mainEntity: {
			"@type": "ItemList",
			itemListElement: data.entries.slice(0, 20).map((entry, idx) => ({
				"@type": "ListItem",
				position: idx + 1,
				url: `${SITE.url}${getEntryPath(entry)}`,
				name: entry.title,
			})),
		},
	});
</script>

<Seo
	title="Lab"
	description="Builds, experiments and field notes from Noor’s workbench."
	{schema}
/>
<LabFeed
	entries={data.entries}
	categories={data.categories}
	category={data.category}
	categoryLabels={data.categoryLabels}
/>
