<script lang="ts">
	import { ExternalLink } from '@lucide/svelte';
	import WebTabs from './WebTabs.svelte';

	let {
		webProjectId = null,
		siteUrl
	}: {
		webProjectId?: string | null;
		siteUrl: string;
	} = $props();
</script>

<header class="sticky top-12 z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface/95 px-1 backdrop-blur-sm md:top-0 sm:px-4">
	<WebTabs {webProjectId} />
	<a
		href={siteUrl}
		target="_blank"
		rel="noopener noreferrer"
		aria-label="View public site"
		class="inline-flex shrink-0 items-center gap-1.5 rounded-lg p-2 text-xs font-medium text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
	>
		<span class="hidden md:inline">View site</span>
		<ExternalLink size={14} aria-hidden="true" />
	</a>
</header>
