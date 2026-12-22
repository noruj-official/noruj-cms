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
	<Search size={14} class="pointer-events-none absolute left-2.5 text-muted" aria-hidden="true" />
	<input
		type="search"
		class="w-36 rounded-md border border-border bg-surface py-1 pr-7 pl-8 text-sm text-text placeholder:text-muted focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none max-sm:min-h-10 max-sm:w-32 [&::-webkit-search-cancel-button]:hidden"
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
