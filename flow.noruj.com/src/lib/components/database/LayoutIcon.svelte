<script lang="ts">
	// A small outline icon for each layout (decorative: the label next to it carries the meaning).
	import type { ViewType } from '#lib/db/types.js';

	let { type, size = 16 }: { type: ViewType; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" class="shrink-0">
	{#if type === 'table'}
		<rect x="2" y="3" width="12" height="10" rx="1.5" />
		<path d="M2 6.5h12M2 9.8h12M6.3 3v10" />
	{:else if type === 'board'}
		<rect x="2" y="3" width="3.2" height="10" rx="1" />
		<rect x="6.4" y="3" width="3.2" height="6.5" rx="1" />
		<rect x="10.8" y="3" width="3.2" height="8" rx="1" />
	{:else if type === 'gallery'}
		<rect x="2" y="2.5" width="5" height="5" rx="1" />
		<rect x="9" y="2.5" width="5" height="5" rx="1" />
		<rect x="2" y="9" width="5" height="4.5" rx="1" />
		<rect x="9" y="9" width="5" height="4.5" rx="1" />
	{:else if type === 'list'}
		<path d="M6 4h8M6 8h8M6 12h8" />
		<path d="M2.6 4h.1M2.6 8h.1M2.6 12h.1" stroke-width="2" />
	{:else}
		<rect x="2" y="3" width="12" height="10.5" rx="1.5" />
		<path d="M2 6.5h12M5.2 1.8v2.6M10.8 1.8v2.6" />
		<path d="M5.5 9h.1M8 9h.1M10.5 9h.1M5.5 11.5h.1M8 11.5h.1" stroke-width="1.8" />
	{/if}
</svg>
