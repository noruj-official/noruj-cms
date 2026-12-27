<script lang="ts">
	import YouTubeSettings from '../YouTubeSettings.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Integrations · Web</title></svelte:head>

<header class="mb-6">
	<h1 class="font-serif text-4xl tracking-tight text-text">Integrations</h1>
	<p class="mt-2 text-sm text-muted">Manage the services used by {data.siteHost}.</p>
</header>
<YouTubeSettings initial={data.youtube} siteUrl={data.siteUrl} canManage={data.canManage} />
