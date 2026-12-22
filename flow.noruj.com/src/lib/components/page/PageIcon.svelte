<script lang="ts">
	import { Database, FileText } from '@lucide/svelte';
	import { parseIcon } from '#lib/page-icon.js';

	/**
	 * The one place a page icon is drawn (sidebar, breadcrumbs, search, trash, home, pickers). An icon is an emoji, an
	 * uploaded image (`file:<key>`, shown from our own /api/files, never from an outside address) or nothing, which
	 * shows a crisp Lucide icon for the kind of page. A malformed value falls back to the default too.
	 */
	let { icon, kind = 'doc', class: className = '' }: { icon: string | null | undefined; kind?: 'doc' | 'database'; class?: string } = $props();
	const parsed = $derived(parseIcon(icon));
</script>

<span class={['inline-flex shrink-0 items-center justify-center align-middle', className]} aria-hidden="true" data-testid="page-icon">
	{#if parsed?.kind === 'file'}
		<img src="/api/files/{parsed.key}" alt="" class="inline-block h-[1.1em] w-[1.1em] rounded object-cover" draggable="false" data-testid="page-icon-image" />
	{:else if parsed?.kind === 'emoji'}
		<span class="text-[0.95em] leading-none">{parsed.text}</span>
	{:else if kind === 'database'}
		<Database size={14} class="text-muted" />
	{:else}
		<FileText size={14} class="text-muted" />
	{/if}
</span>
