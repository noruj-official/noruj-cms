<script lang="ts">
	// Rows with no date. A side panel on a wide screen, a collapsible section below it. "Set date" gives a row a date from a
	// field (or "Today"); dragging a row onto a day of the grid gives it that day (the drag itself is run by CalendarView).
	import { ChevronDown, ChevronUp } from '@lucide/svelte';
	import type { RowSummary } from '#lib/db/types.js';

	let {
		rows,
		titleId,
		readonly,
		today,
		draggingId = null,
		hintId,
		onopenrow,
		onset,
		onpointerdown
	}: {
		rows: RowSummary[];
		titleId: string;
		readonly: boolean;
		today: string;
		draggingId?: string | null;
		hintId: string;
		onopenrow: (id: string) => void;
		/** Give the row this day. */
		onset: (id: string, day: string) => void;
		onpointerdown: (e: PointerEvent, row: RowSummary, title: string) => void;
	} = $props();

	const uid = $props.id();
	let open = $state(false); // below the desktop breakpoint the list is collapsed until asked for
	let editing = $state<string | null>(null);

	const nameOf = (r: RowSummary) => {
		const t = r.props[titleId];
		return typeof t === 'string' && t.trim() ? t : 'Untitled';
	};
	const button =
		'cursor-pointer rounded-md border border-border bg-surface px-2 py-1 text-xs text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10 max-sm:px-3';

	function pick(id: string, value: string) {
		if (!value) return;
		editing = null;
		onset(id, value);
	}
</script>

<section class="min-w-0 rounded-xl border border-border bg-surface lg:sticky lg:top-2 lg:w-64 lg:shrink-0" aria-labelledby="{uid}-title" data-testid="cal-unscheduled">
	<h3 id="{uid}-title" class="text-sm font-semibold text-text">
		<button
			type="button"
			class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10 lg:pointer-events-none"
			aria-expanded={open}
			aria-controls="{uid}-list"
			onclick={() => (open = !open)}
			data-testid="cal-unscheduled-toggle"
		>
			<span>Unscheduled <span class="ml-1 rounded-full bg-surface-alt px-1.5 text-xs font-medium text-muted" data-testid="cal-unscheduled-count">{rows.length}</span></span>
			{#if open}<ChevronUp size={14} class="text-muted lg:hidden" aria-hidden="true" />{:else}<ChevronDown size={14} class="text-muted lg:hidden" aria-hidden="true" />{/if}
		</button>
	</h3>
	<div id="{uid}-list" class="px-2 pb-2 {open ? '' : 'max-lg:hidden'}">
		{#if rows.length === 0}
			<p class="px-1 py-2 text-xs text-muted" data-testid="cal-unscheduled-empty">Every item has a date.</p>
		{:else}
			<ul class="max-h-96 space-y-1 overflow-y-auto overscroll-contain">
				{#each rows as row (row.id)}
					{const name = $derived(nameOf(row))}
					<li
						class="rounded-lg border border-border bg-surface-alt/40 p-1 transition-colors hover:border-accent/30 {draggingId === row.id ? 'opacity-50' : ''}"
						data-testid="cal-unscheduled-row"
						data-row-id={row.id}
					>
						<div class="flex items-center gap-1">
							<button
								type="button"
								class="min-w-0 flex-1 truncate rounded px-1.5 py-1 text-left text-sm text-text select-none hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10 {readonly ? '' : 'cursor-grab'}"
								aria-describedby={readonly ? undefined : hintId}
								onclick={() => onopenrow(row.id)}
								onpointerdown={(e) => onpointerdown(e, row, name)}
								data-testid="cal-unscheduled-open"
							>
								{name}
							</button>
							{#if !readonly}
								<button
									type="button"
									class="{button} shrink-0"
									aria-expanded={editing === row.id}
									aria-label="Set date for {name}"
									onclick={() => (editing = editing === row.id ? null : row.id)}
									data-testid="cal-set-date"
								>
									Set date
								</button>
							{/if}
						</div>
						{#if editing === row.id && !readonly}
							<div class="mt-1 flex flex-wrap items-center gap-1 px-1 pb-1" data-testid="cal-set-date-form">
								<input
									type="date"
									class="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1 text-xs text-text focus:border-accent focus:outline-none max-sm:min-h-10"
									aria-label="Date for {name}"
									onchange={(e) => pick(row.id, e.currentTarget.value)}
									data-testid="cal-set-date-input"
								/>
								<button type="button" class={button} onclick={() => pick(row.id, today)} data-testid="cal-set-today">Today</button>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>
