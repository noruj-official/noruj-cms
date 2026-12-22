<script lang="ts">
	import PageView from '#lib/components/PageView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- Remount on navigation so editor/autosave state never leaks between pages. -->
{#key data.page.id}
	<PageView page={data.page} rows={data.rows} settings={data.settings} initialBacklinks={data.backlinks} />
{/key}
