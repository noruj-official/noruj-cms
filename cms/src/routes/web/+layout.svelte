<script lang="ts">
	import WebTabs from '#lib/components/shell/WebTabs.svelte';

	let { children } = $props();
</script>

<div class="mx-auto max-w-5xl px-6 pt-8">
	<WebTabs />
</div>
{@render children()}
