<script lang="ts">
	import LabFeed from "#lib/components/LabFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { getEntryPath } from "#lib/shared/seo";
	import { SITE } from "#lib/shared/site";

	let { data } = $props();

	const description = $derived(
		data.route.description || `${data.route.label} on ${SITE.name}.`,
	);

	const schema = $derived({
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: `${data.route.label} · ${SITE.name}`,
		description,
		url: `${SITE.url}/${data.route.slug}`,
		...(data.entries.length > 0
			? {
					mainEntity: {
						"@type": "ItemList",
						itemListElement: data.entries.slice(0, 20).map((entry, idx) => ({
							"@type": "ListItem",
							position: idx + 1,
							url: `${SITE.url}${getEntryPath(entry)}`,
							name: entry.title,
						})),
					},
				}
			: {}),
	});
</script>

<Seo title={data.route.label} {description} {schema} />

{#if data.entries.length === 0 && data.route.description}
	<section class="mx-auto max-w-3xl py-12 text-center">
		<h1 class="font-serif text-4xl tracking-tight">{data.route.label}</h1>
		<p class="mt-3 text-muted">{data.route.description}</p>
		<p class="mt-6 text-sm text-muted">No pages published in this section yet.</p>
	</section>
{:else}
	<LabFeed
		entries={data.entries}
		categories={data.categories}
		category={data.category}
		categoryLabels={data.categoryLabels}
		basePath="/{data.route.slug}"
		eyebrow={data.route.label}
		heading={data.route.label}
		headingAccent=""
		lead={description}
	/>
{/if}
