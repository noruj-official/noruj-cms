<script lang="ts">
	// The month calendar. Events come from the rows the view shows (its filters and sorts apply) and sit on the view's date
	// property: a day, a date-time or a range (a range is one bar per week that continues across the days and wraps). Drag an
	// event to another day (pointer; a range keeps its length and a time of day stays), or focus it and press Alt+Arrow keys
	// (one day, one week). Rows without a date wait in the "Unscheduled" list. A crowded day shows three events and "+N more".
	// On a phone the grid is replaced by an agenda. Every change goes through store.setCell, so undo / redo works.
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { addDays, dayPart, daysBetween, localeUses12h, monthGrid, monthLabel, parseDateValue, toIsoDate, weekdayLabels } from '#lib/db/dates.js';
	import type { RowSummary, View } from '#lib/db/types.js';
	import Agenda from './calendar/Agenda.svelte';
	import EventBar from './calendar/EventBar.svelte';
	import MoreEvents from './calendar/MoreEvents.svelte';
	import Unscheduled from './calendar/Unscheduled.svelte';
	import { agendaGroups, clockText, countOnHiddenDays, eventWhen, keyDelta, layoutWeek, longDayLabel, monthBounds, overlapping, shiftDateValue, splitRows, type CalEvent, type Seg } from './calendar/model.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	const uid = $props.id();
	const hintId = `${uid}-hint`;
	const now = new Date();
	let year = $state(now.getFullYear());
	let month = $state(now.getMonth() + 1); // 1..12
	let today = $state(toIsoDate(now));
	let root = $state<HTMLElement>();
	let status = $state(''); // read out by screen readers after a move
	let moreDay = $state<string | null>(null);

	const readonly = $derived(store.readOnly);
	const titleProp = $derived(store.titleProperty);
	const dateProp = $derived(
		store.properties.find((p) => p.id === view.dateProp && p.type === 'date') ?? store.properties.find((p) => p.type === 'date')
	);
	const firstDay = $derived(view.firstDay ?? 0);
	const showWeekends = $derived(view.showWeekends !== false);
	const hour12 = $derived(dateProp?.config?.hour12 ?? localeUses12h());

	// ---- what is on the calendar -----------------------------------------------------------------------------------------
	const split = $derived(
		dateProp ? splitRows(store.visibleRows, dateProp.id, titleProp.id, !view.sorts?.length) : { events: [] as CalEvent[], unscheduled: [] as RowSummary[] }
	);
	const events = $derived(split.events);
	const bounds = $derived(monthBounds(year, month));

	// ---- the grid ----------------------------------------------------------------------------------------------------------
	const rawGrid = $derived(monthGrid(year, month, firstDay));
	const gridFirst = $derived(rawGrid[0]?.[0]?.date ?? '');
	const gridLast = $derived(rawGrid[rawGrid.length - 1]?.[6]?.date ?? '');
	const allWeekdays = $derived(weekdayLabels(firstDay));
	const keepCol = $derived.by(() => {
		if (showWeekends) return [0, 1, 2, 3, 4, 5, 6];
		const out: number[] = [];
		for (let i = 0; i < 7; i++) {
			const dow = (firstDay + i) % 7;
			if (dow !== 0 && dow !== 6) out.push(i);
		}
		return out;
	});
	const weekdays = $derived(keepCol.map((i) => allWeekdays[i]!));
	const weeks = $derived(
		rawGrid.map((week) => {
			const days = layoutWeek(week, keepCol, overlapping(events, week[0]!.date, week[6]!.date));
			let laneCount = 1;
			for (const d of days) d.lanes.forEach((l, i) => l && (laneCount = Math.max(laneCount, i + 1)));
			return { key: week[0]!.date, days, laneCount, hasMore: days.some((d) => d.hidden > 0) };
		})
	);
	const drawn = $derived(new Set(weeks.flatMap((w) => w.days.map((d) => d.date))));
	const offGrid = $derived(countOnHiddenDays(overlapping(events, gridFirst, gridLast), drawn));
	const agenda = $derived(agendaGroups(events, bounds.first, bounds.last));
	const columns = $derived(`grid-template-columns: repeat(${weekdays.length}, minmax(0, 1fr));`);

	function stepMonth(delta: -1 | 1) {
		const m = month + delta;
		moreDay = null;
		if (m < 1) {
			month = 12;
			year--;
		} else if (m > 12) {
			month = 1;
			year++;
		} else {
			month = m;
		}
	}
	function goToday() {
		const d = new Date();
		today = toIsoDate(d);
		moreDay = null;
		year = d.getFullYear();
		month = d.getMonth() + 1;
	}
	/** Shows the month of `day` unless that day is already in the grid. */
	function reveal(day: string, end = day) {
		if (end >= gridFirst && day <= gridLast) return;
		year = +day.slice(0, 4);
		month = +day.slice(5, 7);
	}

	// ---- changing a date ------------------------------------------------------------------------------------------------
	const dateOf = (id: string): unknown => (dateProp ? store.rowById(id)?.props[dateProp.id] : undefined);
	const titleOf = (id: string): string => {
		const t = store.rowById(id)?.props[titleProp.id];
		return typeof t === 'string' && t.trim() ? t : 'Untitled';
	};

	function focusBar(id: string) {
		root?.querySelector<HTMLElement>(`[data-cal-bar="${CSS.escape(id)}"]`)?.focus();
	}

	/** Moves an event by whole days (time of day kept, a range keeps its length). Returns whether the date changed. */
	function moveBy(id: string, delta: number): boolean {
		if (!dateProp || delta === 0) return false;
		const value = shiftDateValue(dateOf(id), delta);
		if (!value || !store.setCell(id, dateProp.id, value)) return false;
		const p = parseDateValue(value)!;
		reveal(dayPart(p.start), dayPart(p.end ?? p.start));
		status = `Moved ${titleOf(id)} to ${longDayLabel(dayPart(p.start))}.`;
		return true;
	}

	/** Gives a row without a date this day. */
	function setDay(id: string, day: string, follow: boolean) {
		if (!dateProp || !store.setCell(id, dateProp.id, day)) return;
		reveal(day);
		status = `${titleOf(id)} is now on ${longDayLabel(day)}.`;
		if (follow) void tick().then(() => focusBar(id));
	}

	function onBarKey(e: KeyboardEvent, seg: Seg) {
		if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
		const p = parseDateValue(dateOf(seg.event.id));
		const delta = keyDelta(e.key, p ? dayPart(p.start) : seg.event.start, showWeekends);
		if (delta === null) return;
		e.preventDefault(); // Alt+Left / Right is "back" / "forward" in the browser
		if (readonly) return;
		if (moveBy(seg.event.id, delta)) void tick().then(() => focusBar(seg.event.id));
	}

	function add(day: string) {
		if (dateProp) store.addRow({ [dateProp.id]: day });
	}
	/** The agenda's add button: today when it is in the month shown, else the first of the month. */
	const addInAgenda = () => add(today >= bounds.first && today <= bounds.last ? today : bounds.first);

	// ---- dragging (pointer events; mouse and pen) --------------------------------------------------------------------------
	type Drag = { kind: 'event' | 'row'; id: string; title: string; grab: string | null; sx: number; sy: number; x: number; y: number; active: boolean; cancelled: boolean; over: string | null };
	let drag = $state.raw<Drag | null>(null);
	let suppressClick = false;

	/** The day cell under a point (the first element with a day on it; the dragged bar and the ghost are skipped). */
	function dayAt(x: number, y: number): string | null {
		for (const el of document.elementsFromPoint(x, y)) {
			const d = (el as HTMLElement).dataset?.calDay;
			if (d) return d;
		}
		return null;
	}
	function begin(e: PointerEvent, kind: Drag['kind'], id: string, title: string) {
		if (readonly || !dateProp || e.button !== 0 || e.pointerType === 'touch') return;
		drag = { kind, id, title, grab: dayAt(e.clientX, e.clientY), sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, active: false, cancelled: false, over: null };
	}
	function onMove(e: PointerEvent) {
		if (!drag || drag.cancelled) return;
		if (!drag.active) {
			if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
			window.getSelection()?.removeAllRanges();
		}
		drag = { ...drag, active: true, x: e.clientX, y: e.clientY, over: dayAt(e.clientX, e.clientY) };
	}
	function onUp(e: PointerEvent) {
		const d = drag;
		drag = null;
		if (!d || !d.active) return;
		suppressClick = true; // the click that follows a drag must not open the row
		setTimeout(() => (suppressClick = false), 0);
		const over = dayAt(e.clientX, e.clientY);
		if (d.cancelled || !over) return;
		if (d.kind === 'row') setDay(d.id, over, false);
		else {
			const ev = events.find((x) => x.id === d.id);
			if (ev) moveBy(d.id, daysBetween(d.grab ?? ev.start, over));
		}
	}
	function onWindowKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && drag?.active) {
			e.preventDefault();
			drag = { ...drag, cancelled: true, over: null };
		}
	}
	const openRow = (id: string) => {
		if (suppressClick) return;
		store.openRow(id);
	};

	/** The days the dragged event would cover if dropped now (highlighted). */
	const preview = $derived.by(() => {
		const d = drag;
		if (!d?.active || d.cancelled || !d.over) return null;
		if (d.kind === 'row') return { start: d.over, end: d.over };
		const ev = events.find((x) => x.id === d.id);
		if (!ev) return null;
		const delta = daysBetween(d.grab ?? ev.start, d.over);
		return { start: addDays(ev.start, delta), end: addDays(ev.end, delta) };
	});
	const dragging = $derived(drag?.active && !drag.cancelled ? drag : null);

	const barTime = (seg: Seg) => (seg.event.startTime && !seg.fromPrev ? clockText(seg.event.startTime, hour12) : '');
	const barTip = (seg: Seg) => `${seg.event.title}: ${eventWhen(seg.event, dateProp?.config)}`;
	const cellClass = (inMonth: boolean, isToday: boolean, past: boolean) =>
		isToday
			? 'bg-blue-50 dark:bg-blue-950'
			: !inMonth
				? 'bg-neutral-100 dark:bg-neutral-900'
				: past
					? 'bg-neutral-50 dark:bg-neutral-950'
					: 'bg-white dark:bg-neutral-950';
	const navButton =
		'inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1 text-sm text-neutral-800 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 max-sm:px-3 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800';
</script>

<svelte:window onpointermove={onMove} onpointerup={onUp} onpointercancel={() => (drag = null)} onkeydown={onWindowKey} onfocus={() => (today = toIsoDate(new Date()))} />

{#if !dateProp}
	<p class="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
		Add a <strong>Date</strong> property to show rows on the calendar.
	</p>
{:else}
	<div bind:this={root} class={dragging ? 'cursor-grabbing select-none' : ''} data-testid="calendar-view" data-view={view.id} data-readonly={readonly ? '' : undefined}>
		<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
			<h3 class="text-sm font-semibold text-neutral-900 dark:text-neutral-100" data-testid="cal-month-label">
				{monthLabel(year, month)}
			</h3>
			<div class="flex items-center gap-1">
				<button type="button" class={navButton} onclick={() => stepMonth(-1)} data-testid="cal-prev"><ChevronLeft size={14} aria-hidden="true" /> Prev</button>
				<button type="button" class={navButton} onclick={goToday} data-testid="cal-today">Today</button>
				<button type="button" class={navButton} onclick={() => stepMonth(1)} data-testid="cal-next">Next <ChevronRight size={14} aria-hidden="true" /></button>
			</div>
		</div>

		<p id={hintId} class="sr-only">Drag to another day, or press Alt with an arrow key to move this event by a day or a week. Enter opens it.</p>
		<p role="status" class="sr-only" data-testid="cal-status">{status}</p>

		<div class="flex flex-col gap-3 lg:flex-row lg:items-start">
			<div class="min-w-0 flex-1">
				<div class="max-sm:hidden" data-testid="cal-grid">
					<div class="flex flex-col gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 dark:border-neutral-800 dark:bg-neutral-800">
						<div class="grid gap-px text-xs font-medium text-neutral-600 dark:text-neutral-400" style={columns}>
							{#each weekdays as wd (wd)}
								<div class="bg-neutral-50 px-2 py-1.5 text-center dark:bg-neutral-900">{wd}</div>
							{/each}
						</div>

						{#each weeks as week (week.key)}
							<div class="grid gap-px" style={columns}>
								{#each week.days as day (day.date)}
									{const isToday = $derived(day.date === today)}
									{const past = $derived(day.date < today)}
									{const inPreview = $derived(!!preview && day.date >= preview.start && day.date <= preview.end)}
									<div
										class="flex min-h-[4.5rem] min-w-0 flex-col pb-1 {cellClass(day.inMonth, isToday, past)} {inPreview ? 'ring-2 ring-blue-500 ring-inset' : ''}"
										role="group"
										aria-label={longDayLabel(day.date)}
										ondblclick={(e) => {
											if (!readonly && !(e.target as Element).closest('button')) add(day.date);
										}}
										data-testid="cal-day-{day.date}"
										data-cal-day={day.date}
										data-today={isToday ? '' : undefined}
										data-past={past ? '' : undefined}
										data-in-month={day.inMonth ? '' : undefined}
									>
										<div class="flex h-7 items-center justify-between px-1.5">
											<span
												class="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs {isToday
													? 'bg-blue-600 font-semibold text-white'
													: day.inMonth && !past
														? 'text-neutral-800 dark:text-neutral-200'
														: 'text-neutral-600 dark:text-neutral-400'}"
											>
												{Number(day.date.slice(8, 10))}
											</span>
											{#if !readonly}
												<button
													type="button"
													class="inline-flex h-7 w-7 items-center justify-center rounded text-sm text-neutral-600 hover:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800"
													aria-label="Add row on {day.date}"
													onclick={() => add(day.date)}
													data-testid="cal-add-{day.date}"
												>
													+
												</button>
											{/if}
										</div>
										<div class="space-y-0.5">
											{#each day.lanes.slice(0, week.laneCount) as slot, li (li)}
												<div class="h-6">
													{#if slot && slot !== 'cont'}
														<EventBar
															seg={slot}
															time={barTime(slot)}
															tip={barTip(slot)}
															past={slot.event.end < today}
															movable={!readonly}
															dragging={dragging?.kind === 'event' && dragging.id === slot.event.id}
															{hintId}
															onopen={openRow}
															onpointerdown={(e, s) => begin(e, 'event', s.event.id, s.event.title)}
															onkeydown={onBarKey}
														/>
													{/if}
												</div>
											{/each}
										</div>
										{#if week.hasMore}
											<div class="mt-0.5 h-6 px-1">
												{#if day.hidden > 0}
													<MoreEvents
														date={day.date}
														count={day.hidden}
														events={day.all}
														{hour12}
														open={moreDay === day.date}
														onOpenChange={(o) => (moreDay = o ? day.date : moreDay === day.date ? null : moreDay)}
														onopenrow={(id) => store.openRow(id)}
													/>
												{/if}
											</div>
										{/if}
									</div>
								{/each}
							</div>
						{/each}
					</div>

					{#if offGrid > 0}
						<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400" data-testid="cal-hidden-note">
							{offGrid} {offGrid === 1 ? 'event is' : 'events are'} on weekend days that are hidden. Turn on "Show weekends" in Layout to see {offGrid === 1 ? 'it' : 'them'}.
						</p>
					{/if}
					<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
						{#if readonly}This database is read-only.{:else}Drag an event to another day, or focus it and press Alt + arrow keys to move it. Double-click an empty day to add a row.{/if}
					</p>
				</div>

				<div class="sm:hidden">
					<Agenda groups={agenda} {today} config={dateProp.config} {hour12} {readonly} onopenrow={(id) => store.openRow(id)} onadd={addInAgenda} />
				</div>
			</div>

			<Unscheduled
				rows={split.unscheduled}
				titleId={titleProp.id}
				{readonly}
				{today}
				draggingId={dragging?.kind === 'row' ? dragging.id : null}
				{hintId}
				onopenrow={openRow}
				onset={(id, day) => setDay(id, day, true)}
				onpointerdown={(e, row, title) => begin(e, 'row', row.id, title)}
			/>
		</div>

		{#if dragging}
			<div
				class="pointer-events-none fixed z-50 max-w-56 truncate rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg dark:bg-white dark:text-neutral-900"
				style="left: {dragging.x + 12}px; top: {dragging.y + 12}px;"
				data-testid="cal-drag-ghost"
			>
				{dragging.title}
			</div>
		{/if}
	</div>
{/if}
