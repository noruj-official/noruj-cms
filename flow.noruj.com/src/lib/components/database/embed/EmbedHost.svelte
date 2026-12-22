<script lang="ts">
	// What the editor's node view mounts. It is small on purpose: the database UI (store, layouts, menus) is a separate chunk
	// that is only fetched when a document actually holds an embedded database, so the editor chunk does not grow with it.
	import { onMount, type Component } from 'svelte';
	import EmbedSkeleton from './EmbedSkeleton.svelte';
	import type { EmbedProps } from './embed-props.js';

	let props: EmbedProps = $props();

	let Loaded = $state.raw<Component<EmbedProps> | null>(null);
	let failed = $state(false);

	async function load() {
		failed = false;
		try {
			Loaded = (await import('./EmbeddedDatabase.svelte')).default;
		} catch {
			failed = true; // offline, or the chunk is gone after a deploy
		}
	}
	onMount(() => void load());
</script>

{#if Loaded}
	<Loaded {...props} />
{:else if failed}
	<div class="db-embed not-prose flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm whitespace-normal text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200" role="alert" data-testid="db-embed" data-state="error" data-database-id={props.id}>
		<span class="min-w-0 flex-1">The database view could not be loaded.</span>
		<button type="button" class="rounded-md border border-neutral-300 px-2 py-1 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-neutral-600 dark:hover:bg-neutral-800" onclick={() => void load()} data-testid="db-embed-retry">Try again</button>
		{#if props.editable}
			<button type="button" class="rounded-md px-2 py-1 text-red-700 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:text-red-300 dark:hover:bg-neutral-800" onclick={props.onremove} data-testid="db-embed-remove">Remove</button>
		{/if}
	</div>
{:else}
	<EmbedSkeleton id={props.id} />
{/if}
