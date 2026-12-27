<script lang="ts">
	import { Search, X } from '@lucide/svelte';
	import type { DatabaseStore } from './store.svelte.js';

	let { store }: { store: DatabaseStore } = $props();

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && store.search) {
			e.preventDefault();
			store.search = '';
		}
	}
</script>

<div class="relative flex items-center">
	<Search size={13} class="pointer-events-none absolute left-2.5 text-muted" aria-hidden="true" />
	<input
		type="search"
		class="w-36 rounded-lg border border-border bg-surface/80 py-1 pr-6 pl-7 text-[13px] text-text placeholder:text-muted transition-colors focus:border-border-strong focus:ring-2 focus:ring-accent/20 focus:outline-none max-sm:w-28 max-sm:text-xs [&::-webkit-search-cancel-button]:hidden"
		placeholder="Search..."
		aria-label="Search rows"
		bind:value={store.search}
		{onkeydown}
		data-testid="db-search"
	/>
	{#if store.search}
		<button
			type="button"
			class="absolute right-1.5 flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
			aria-label="Clear search"
			onclick={() => (store.search = '')}
			data-testid="db-search-clear"
		>
			<X size={13} aria-hidden="true" />
		</button>
	{/if}
</div>
