<script lang="ts">
	import LabFeed from "#lib/components/LabFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";

	let { data } = $props();
</script>

<Seo
	title={data.route.label}
	description={data.route.description || `${data.route.label} on noruj.com`}
/>

{#if data.entries.length === 0 && data.route.description}
	<section class="mx-auto max-w-3xl py-12 text-center">
		<h1 class="font-serif text-4xl tracking-tight">{data.route.label}</h1>
		<p class="mt-3 text-muted">{data.route.description}</p>
		<p class="mt-6 text-sm text-muted">No pages published in this section yet.</p>
	</section>
{:else}
	<LabFeed entries={data.entries} categories={data.categories} category={data.category} />
{/if}
