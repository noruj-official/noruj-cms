<script lang="ts">
	import { page } from '$app/state';
	import WebHeader from '#lib/components/shell/WebHeader.svelte';

	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const isStudio = $derived(page.url.pathname.startsWith('/web/builder'));
</script>

<div class="flex min-h-full flex-col">
	<WebHeader webProjectId={data.webProjectId} siteUrl={data.siteUrl} />

	{#if isStudio}
		<div class="flex min-h-0 flex-1 flex-col">
			{@render children()}
		</div>
	{:else}
		<div class="mx-auto w-full max-w-5xl flex-1 px-3 pt-5 pb-10 sm:px-6 sm:pt-7">
			{@render children()}
		</div>
	{/if}
</div>
