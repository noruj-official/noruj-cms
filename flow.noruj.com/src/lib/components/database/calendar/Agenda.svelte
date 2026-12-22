<script lang="ts">
	// The phone layout of the month: a compact list of the month's events grouped by day instead of a squeezed 7-column grid.
	import type { PropertyConfig } from '#lib/db/types.js';
	import { clockText, eventWhen, shortDayLabel, type AgendaGroup } from './model.js';

	let {
		groups,
		today,
		config,
		hour12,
		readonly,
		onopenrow,
		onadd
	}: {
		groups: AgendaGroup[];
		today: string;
		config?: PropertyConfig;
		hour12: boolean;
		readonly: boolean;
		onopenrow: (id: string) => void;
		onadd: () => void;
	} = $props();
</script>

<div class="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950" data-testid="cal-agenda">
	{#if groups.length === 0}
		<p class="p-4 text-center text-sm text-neutral-600 dark:text-neutral-400" data-testid="cal-agenda-empty">Nothing is scheduled this month.</p>
	{:else}
		<ol class="divide-y divide-neutral-200 dark:divide-neutral-800">
			{#each groups as g (g.date)}
				<li class="px-3 py-2" data-testid="cal-agenda-day-{g.date}">
					<h4 class="mb-1 flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
						{shortDayLabel(g.date)}
						{#if g.date === today}<span class="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">Today</span>{/if}
					</h4>
					<ul class="space-y-1">
						{#each g.events as e (e.id)}
							<li>
								<button
									type="button"
									class="flex min-h-10 w-full flex-col justify-center rounded-md border px-2.5 py-1 text-left text-sm focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none {e.range
										? 'border-blue-300 bg-blue-100 text-blue-950 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-50'
										: 'border-neutral-300 bg-neutral-100 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100'}"
									onclick={() => onopenrow(e.id)}
									data-testid="cal-agenda-event"
									data-row-id={e.id}
								>
									<span class="truncate font-medium">{e.title}</span>
									<span class="truncate text-xs">
										{#if e.range || e.start < g.date}{eventWhen(e, config)}{:else if e.startTime}{clockText(e.startTime, hour12)}{:else}All day{/if}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ol>
	{/if}
	{#if !readonly}
		<div class="border-t border-neutral-200 p-2 dark:border-neutral-800">
			<button
				type="button"
				class="min-h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
				onclick={onadd}
				data-testid="cal-agenda-add"
			>
				+ Add a row
			</button>
		</div>
	{/if}
</div>
