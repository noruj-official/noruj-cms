<script lang="ts">
	// One event in one week of the month grid: a button that is as wide as the days it covers (a range is ONE bar per week,
	// with a flat edge where it continues into the neighbouring week). Dragging and the Alt+Arrow keys are wired by the caller.
	import type { Seg } from './model.js';

	let {
		seg,
		time = '',
		tip,
		past = false,
		movable = false,
		dragging = false,
		hintId,
		onopen,
		onpointerdown,
		onkeydown
	}: {
		seg: Seg;
		/** The clock text shown before the title (timed events, on their first day). */
		time?: string;
		tip: string;
		past?: boolean;
		movable?: boolean;
		dragging?: boolean;
		hintId: string;
		onopen: (id: string) => void;
		onpointerdown: (e: PointerEvent, seg: Seg) => void;
		onkeydown: (e: KeyboardEvent, seg: Seg) => void;
	} = $props();

	const range = $derived(seg.event.range);
	const left = $derived(seg.fromPrev ? '0rem' : '0.25rem');
	const right = $derived(seg.toNext ? '0rem' : '0.25rem');
	const tone = $derived(
		past
			? range
				? 'border-blue-200 bg-blue-50 text-blue-950 hover:bg-blue-100 dark:border-blue-900 dark:bg-neutral-900 dark:text-blue-100 dark:hover:bg-neutral-800'
				: 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
			: range
				? 'border-blue-300 bg-blue-100 text-blue-950 hover:bg-blue-200 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-50 dark:hover:bg-blue-900'
				: 'border-neutral-300 bg-neutral-100 text-neutral-900 hover:bg-neutral-200 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700'
	);
</script>

<button
	type="button"
	class="relative z-10 flex h-6 items-center gap-1 border px-1.5 text-left text-xs select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none {tone} {seg.fromPrev
		? 'rounded-l-none border-l-0'
		: 'rounded-l-md'} {seg.toNext ? 'rounded-r-none border-r-0' : 'rounded-r-md'} {movable ? 'cursor-grab' : ''} {dragging ? 'opacity-50' : ''}"
	style="margin-left: {left}; width: calc({seg.span * 100}% + {seg.span - 1}px - {left} - {right});"
	title={tip}
	aria-describedby={movable ? hintId : undefined}
	aria-keyshortcuts={movable ? 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown' : undefined}
	onclick={() => onopen(seg.event.id)}
	onpointerdown={(e) => onpointerdown(e, seg)}
	onkeydown={(e) => onkeydown(e, seg)}
	data-testid="cal-event"
	data-row-id={seg.event.id}
	data-cal-bar={seg.event.id}
	data-range={range ? '' : undefined}
	data-from-prev={seg.fromPrev ? '' : undefined}
	data-to-next={seg.toNext ? '' : undefined}
	data-span={seg.span}
	data-movable={movable ? 'true' : 'false'}
>
	{#if time}<span class="shrink-0 font-medium tabular-nums">{time}</span>{/if}
	<span class="min-w-0 truncate">{seg.event.title}</span>
</button>
