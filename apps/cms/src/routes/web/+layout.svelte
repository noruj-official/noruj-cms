<script lang="ts">
	import { ExternalLink } from '@lucide/svelte';
	import { page } from '$app/state';
	import WebTabs from '#lib/components/shell/WebTabs.svelte';

	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const isStudio = $derived(page.url.pathname.startsWith('/web/builder'));
</script>

<div class="flex min-h-full flex-col">
	<header class="sticky top-0 z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface/95 px-1 backdrop-blur-sm sm:px-4">
		<WebTabs />
		<a href={data.siteUrl} target="_blank" rel="noopener noreferrer" aria-label="View public site"
			class="inline-flex shrink-0 items-center gap-1.5 rounded-lg p-2 text-xs font-medium text-muted hover:bg-surface-alt hover:text-text">
			<span class="hidden md:inline">View site</span><ExternalLink size={14} aria-hidden="true" />
		</a>
	</header>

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
