<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	import RowDetail from '#lib/components/database/RowDetail.svelte';
	import { DatabaseStore } from '#lib/components/database/store.svelte.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const store = $derived(
		new DatabaseStore({
			page: data.page,
			rows: data.rows,
			readonly: () => data.page.trashed_at !== null || data.settings.locked
		})
	);

	onMount(() => {
		const flush = () => store.flush();
		workspace.flushers.add(flush);
		return () => {
			workspace.flushers.delete(flush);
			void store.flush();
		};
	});
	beforeNavigate(() => void store.flush());
</script>

{#key `${data.page.id}:${data.row.id}`}
	<div class="mx-auto max-w-4xl py-4" data-testid="db-row-page">
		{#if store.error}
			<p class="mx-4 mb-2 rounded-md bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300" role="alert" data-testid="db-error">{store.error}</p>
		{/if}
		<RowDetail {store} rowId={data.row.id} fullPage initialRow={data.row} />
	</div>
{/key}
