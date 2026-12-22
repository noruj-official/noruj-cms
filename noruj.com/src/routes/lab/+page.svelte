<script lang="ts">
	import LabFeed from "#lib/components/LabFeed.svelte";
	import Seo from "#lib/components/Seo.svelte";

	let { data } = $props();
</script>

<Seo title="Lab" description="Builds, experiments and field notes from Noor’s workbench." />
<LabFeed entries={data.entries} categories={data.categories} category={data.category} />
