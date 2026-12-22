<script lang="ts">
	import { isEmptyPreview, previewBlocks } from '#lib/templates/preview.js';
	import { isDatabasePayload, type TemplatePayload } from '#lib/templates/types.js';
	import DatabasePreview from './DatabasePreview.svelte';
	import PreviewBlocks from './PreviewBlocks.svelte';

	// What a template creates, drawn read-only. `compact` is the thumbnail on a card (fewer rows and columns).
	let { payload, compact = false }: { payload: TemplatePayload; compact?: boolean } = $props();

	const blocks = $derived(isDatabasePayload(payload) ? [] : previewBlocks(payload.content));
</script>

{#if isDatabasePayload(payload)}
	<DatabasePreview {payload} maxRows={compact ? 4 : 8} maxColumns={compact ? 4 : 7} />
{:else if isEmptyPreview(blocks)}
	<p class="text-neutral-600 dark:text-neutral-400">An empty page.</p>
{:else}
	<PreviewBlocks {blocks} />
{/if}
