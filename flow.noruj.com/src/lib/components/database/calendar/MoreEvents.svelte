<script lang="ts">
	// The "+N more" button of a crowded day and the small popover that lists every event of that day.
	import { Popover } from 'bits-ui';
	import { clockText, longDayLabel, type CalEvent } from './model.js';

	let {
		date,
		count,
		events,
		hour12,
		open,
		onOpenChange,
		onopenrow
	}: {
		date: string;
		/** How many events are not shown in the cell (the N of "+N more"). */
		count: number;
		events: CalEvent[];
		hour12: boolean;
		open: boolean;
		onOpenChange: (open: boolean) => void;
		onopenrow: (id: string) => void;
	} = $props();
</script>

<Popover.Root bind:open={() => open, (v) => onOpenChange(v)}>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button
				type="button"
				{...props}
				class="rounded-md px-1.5 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none aria-expanded:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:aria-expanded:bg-neutral-800"
				aria-label="{count} more on {longDayLabel(date)}"
				data-testid="cal-more-{date}"
			>
				+{count} more
			</button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Portal>
		<Popover.Content
			sideOffset={4}
			align="start"
			collisionPadding={12}
			class="z-30 max-h-[calc(100dvh-8rem)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-neutral-200 bg-white p-2 text-sm text-neutral-900 shadow-lg focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
			aria-label="Events on {longDayLabel(date)}"
			data-testid="cal-more-popover"
		>
			<h4 class="px-2 pb-1 text-xs font-semibold text-neutral-600 dark:text-neutral-400">{longDayLabel(date)}</h4>
			<ul class="space-y-0.5">
				{#each events as e (e.id)}
					<li>
						<button
							type="button"
							class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-none max-sm:min-h-10 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800"
							onclick={() => {
								onOpenChange(false);
								onopenrow(e.id);
							}}
							data-testid="cal-more-event"
							data-row-id={e.id}
						>
							{#if e.startTime && e.start === date}<span class="shrink-0 text-xs font-medium text-neutral-600 tabular-nums dark:text-neutral-400">{clockText(e.startTime, hour12)}</span>{/if}
							<span class="min-w-0 truncate">{e.title}</span>
							{#if e.range}<span class="ml-auto shrink-0 rounded-full bg-blue-100 px-1.5 text-[11px] text-blue-950 dark:bg-blue-950 dark:text-blue-50">range</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
