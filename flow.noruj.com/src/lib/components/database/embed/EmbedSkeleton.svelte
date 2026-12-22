<script lang="ts">
	/** What an embed looks like while it loads (the component and the data both arrive after the page is shown). */
	let { id = undefined }: { id?: string } = $props();
</script>

<div
	class="db-embed not-prose animate-pulse rounded-lg border border-neutral-200 bg-white p-3 whitespace-normal motion-reduce:animate-none dark:border-neutral-800 dark:bg-neutral-950"
	aria-busy="true"
	aria-label="Loading the database"
	data-testid="db-embed"
	data-state="loading"
	data-database-id={id}
>
	<div class="mb-3 h-5 w-1/3 rounded bg-neutral-100 dark:bg-neutral-900"></div>
	<div class="space-y-2">
		<div class="h-4 rounded bg-neutral-100 dark:bg-neutral-900"></div>
		<div class="h-4 w-5/6 rounded bg-neutral-100 dark:bg-neutral-900"></div>
		<div class="h-4 w-2/3 rounded bg-neutral-100 dark:bg-neutral-900"></div>
	</div>
</div>
