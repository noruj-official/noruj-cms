<script lang="ts">
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import { formatDateValue, parseDateValue } from '#lib/db/dates.js';
	import type { Property, RowSummary } from '#lib/db/types.js';
	import type { DatabaseStore } from '../store.svelte.js';

	let {
		store,
		property,
		row,
		variant = 'grid'
	}: { store: DatabaseStore; property: Property; row: RowSummary; variant?: 'grid' | 'form' | 'card' } = $props();

	let open = $state(false);

	const value = $derived(row.props[property.id]);
	const readonly = $derived(store.readOnly);
	const parsed = $derived(parseDateValue(value));
	const display = $derived(typeof value === 'string' && parsed ? formatDateValue(value, property.config) : '');

	let startDate = $state('');
	let startTime = $state('');
	let endDate = $state('');
	let endTime = $state('');
	let hasTime = $state(false);
	let hasEnd = $state(false);

	const inputClass =
		'mt-0.5 w-full rounded border border-border bg-surface px-2 py-1 text-xs text-text focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none';

	function syncDraft() {
		const p = parseDateValue(value);
		if (!p) {
			startDate = '';
			startTime = '09:00';
			endDate = '';
			endTime = '10:00';
			hasTime = !!property.config?.time;
			hasEnd = false;
			return;
		}
		hasTime = p.hasTime;
		hasEnd = p.end !== null;
		startDate = p.start.slice(0, 10);
		startTime = p.hasTime ? p.start.slice(11, 16) : '09:00';
		endDate = p.end ? p.end.slice(0, 10) : p.start.slice(0, 10);
		endTime = p.end && p.hasTime ? p.end.slice(11, 16) : '10:00';
	}

	function handleOpenChange(next: boolean) {
		if (next && !readonly) {
			syncDraft();
			open = true;
		} else {
			open = false;
		}
	}

	function apply() {
		if (readonly) return;
		if (!startDate) {
			store.setCell(row.id, property.id, null);
			return;
		}
		const s = hasTime ? `${startDate}T${startTime || '09:00'}` : startDate;
		if (!hasEnd || !endDate) {
			store.setCell(row.id, property.id, s);
			return;
		}
		const e = hasTime ? `${endDate}T${endTime || '10:00'}` : endDate;
		if (e < s) return;
		store.setCell(row.id, property.id, e === s ? s : `${s}/${e}`);
	}

	function clear() {
		if (readonly) return;
		store.setCell(row.id, property.id, null);
		open = false;
	}
</script>

<Popover.Root {open} onOpenChange={handleOpenChange}>
	<Popover.Trigger
		type="button"
		disabled={readonly}
		aria-label={property.name}
		class="{variant === 'form'
			? 'w-full rounded-md border border-border px-2 py-1.5 text-left text-sm'
			: 'w-full truncate rounded px-2 py-1.5 text-left text-sm hover:bg-surface-alt'} {display
			? 'text-text'
			: 'text-muted'} focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
		data-testid="cell-{property.id}"
	>
		{display || 'Empty'}
	</Popover.Trigger>

	{#if !readonly}
		<Popover.Portal>
			<Popover.Content forceMount side="bottom" align="start" sideOffset={4} collisionPadding={12}>
				{#snippet child({ wrapperProps, props, open: isOpen })}
					{#if isOpen}
						<div {...wrapperProps}>
							<div
								{...props}
								transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
								class="z-50 w-64 max-w-[calc(100vw-1.5rem)] space-y-2 rounded-xl border border-border bg-surface p-3 text-xs text-text shadow-lg outline-none"
								role="dialog"
								aria-label="Edit {property.name}"
								data-testid="db-date-popover"
							>
								<div class="space-y-1">
									<label class="block text-muted">
										Start date
										<input
											type="date"
											class={inputClass}
											bind:value={startDate}
											onchange={apply}
											data-testid="db-date-start"
										/>
									</label>
									{#if hasTime}
										<label class="block text-muted">
											Start time
											<input
												type="time"
												class={inputClass}
												bind:value={startTime}
												onchange={apply}
												data-testid="db-date-start-time"
											/>
										</label>
									{/if}
								</div>

								{#if hasEnd}
									<div class="space-y-1 border-t border-border pt-2">
										<label class="block text-muted">
											End date
											<input
												type="date"
												class={inputClass}
												bind:value={endDate}
												onchange={apply}
												data-testid="db-date-end"
											/>
										</label>
										{#if hasTime}
											<label class="block text-muted">
												End time
												<input
													type="time"
													class={inputClass}
													bind:value={endTime}
													onchange={apply}
													data-testid="db-date-end-time"
												/>
											</label>
										{/if}
									</div>
								{/if}

								<div class="flex flex-wrap items-center gap-3 border-t border-border pt-2">
									<label class="flex cursor-pointer items-center gap-1.5 text-text">
										<Checkbox
											checked={hasTime}
											onCheckedChange={(checked) => {
												hasTime = checked;
												apply();
											}}
											data-testid="db-date-toggle-time"
										/>
										Include time
									</label>
									<label class="flex cursor-pointer items-center gap-1.5 text-text">
										<Checkbox
											checked={hasEnd}
											onCheckedChange={(checked) => {
												hasEnd = checked;
												if (checked && !endDate) endDate = startDate;
												apply();
											}}
											data-testid="db-date-toggle-end"
										/>
										End date
									</label>
								</div>

								<div class="flex justify-between pt-1">
									<button type="button" class="rounded px-2 py-1 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950" onclick={clear} data-testid="db-date-clear">
										Clear
									</button>
									<button type="button" class="rounded bg-text px-2.5 py-1 text-surface hover:opacity-90" onclick={() => { apply(); open = false; }}>
										Done
									</button>
								</div>
							</div>
						</div>
					{/if}
				{/snippet}
			</Popover.Content>
		</Popover.Portal>
	{/if}
</Popover.Root>
