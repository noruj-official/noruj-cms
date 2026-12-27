<script lang="ts">
	import { page } from '$app/state';
	import WebTabs from '#lib/components/shell/WebTabs.svelte';

	let { children } = $props();

	const isStudio = $derived(page.url.pathname.startsWith('/web/builder'));
</script>

<div class="flex min-h-full flex-col">
	<header class="sticky top-0 z-20 flex h-11 shrink-0 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur-sm">
		<WebTabs />
	</header>

	{#if isStudio}
		<div class="flex min-h-0 flex-1 flex-col">
			{@render children()}
		</div>
	{:else}
		<div class="mx-auto w-full max-w-5xl flex-1 px-6 pt-7 pb-10">
			{@render children()}
		</div>
	{/if}
</div>
