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

<div class="rounded-xl border border-border bg-surface" data-testid="cal-agenda">
	{#if groups.length === 0}
		<p class="px-3 py-4 text-center text-xs text-muted" data-testid="cal-agenda-empty">Nothing is scheduled this month.</p>
	{:else}
		<ol class="divide-y divide-border">
			{#each groups as g (g.date)}
				<li class="px-3 py-2" data-testid="cal-agenda-day-{g.date}">
					<h4 class="mb-1 flex items-center gap-2 text-xs font-semibold text-muted">
						{shortDayLabel(g.date)}
						{#if g.date === today}<span class="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-white">Today</span>{/if}
					</h4>
					<ul class="space-y-1">
						{#each g.events as e (e.id)}
							<li>
								<button
									type="button"
									class="flex w-full cursor-pointer flex-col justify-center rounded-lg border px-2.5 py-1.5 text-left text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none {e.range
										? 'border-accent/40 bg-accent-soft text-accent'
										: 'border-border bg-surface-alt/60 text-text hover:bg-surface-alt'}"
									onclick={() => onopenrow(e.id)}
									data-testid="cal-agenda-event"
									data-row-id={e.id}
								>
									<span class="truncate font-medium">{e.title}</span>
									<span class="truncate text-xs text-muted">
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
		<div class="border-t border-border p-2">
			<button
				type="button"
				class="w-full cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				onclick={onadd}
				data-testid="cal-agenda-add"
			>
				+ Add a row
			</button>
		</div>
	{/if}
</div>
