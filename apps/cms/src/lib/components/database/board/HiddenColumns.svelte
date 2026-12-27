<script lang="ts">
	// The columns the view hides (view.groupHidden), with their card counts and a button to bring each back. A column that is
	// empty while "Hide empty groups" is on stays out of sight whatever is done here, so its button says why it is off.
	import type { Group } from '#lib/db/group.js';
	import type { RowSummary } from '#lib/db/types.js';
	import { CHIP } from '../chips.js';

	let {
		groups,
		editable,
		hideEmpty,
		onshow
	}: {
		groups: Group<RowSummary>[];
		editable: boolean;
		hideEmpty: boolean;
		onshow: (key: string) => void;
	} = $props();
</script>

<section
	class="mt-1 rounded-lg border border-dashed border-neutral-300 px-3 py-2 dark:border-neutral-700"
	aria-label="Hidden columns"
	data-testid="hidden-columns"
>
	<h3 class="mb-1.5 text-xs font-medium tracking-wide text-neutral-600 uppercase dark:text-neutral-400">Hidden columns</h3>
	<ul class="flex flex-wrap gap-2">
		{#each groups as g (g.key)}
			{const stays = $derived(hideEmpty && g.rows.length === 0)}
			<li class="flex items-center gap-2 rounded-md border border-neutral-200 bg-white py-0.5 pr-1 pl-2 text-sm dark:border-neutral-700 dark:bg-neutral-900" data-testid="hidden-column-{g.key}">
				<span class="rounded-full px-2 py-0.5 text-xs {CHIP[g.color ?? 'gray']}">{g.label}</span>
				<span class="text-xs text-neutral-600 dark:text-neutral-400" data-testid="hidden-column-count">{g.rows.length}</span>
				{#if editable}
					<button
						type="button"
						class="rounded-md px-2 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:text-neutral-600 aria-disabled:hover:bg-transparent max-sm:min-h-10 max-sm:px-3 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:aria-disabled:text-neutral-400"
						aria-label="Show column {g.label}"
						aria-disabled={stays}
						title={stays ? 'Empty columns are hidden by "Hide empty groups" in the layout settings' : undefined}
						onclick={stays ? undefined : () => onshow(g.key)}
						data-testid="show-column-{g.key}"
					>
						Show
					</button>
				{/if}
			</li>
		{/each}
	</ul>
</section>
