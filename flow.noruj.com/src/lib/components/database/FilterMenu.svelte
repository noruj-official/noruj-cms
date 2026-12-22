<script lang="ts">
	import { ListFilter, Plus, X } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Combobox from '#lib/components/ui/Combobox.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import { countFilters, defaultFilter, isFilterGroup, newFilterGroup, opsFor, updateFilterNode, valueKind, hasSecondValue, withOp } from '#lib/db/index.js';
	import { isDateFilterText } from '#lib/db/ops.js';
	import { LIMITS, type Filter, type FilterGroup, type FilterOp, type Property, type View } from '#lib/db/types.js';
	import { newId } from './schema-ops.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	let open = $state(false);
	// Local draft strings for date inputs so partial typing (e.g. "2026-03" or "@to") is not rejected by the server schema check.
	let dateDrafts = $state<Record<string, string>>({});

	const root = $derived<FilterGroup>(view.filter ?? newFilterGroup('root', 'and'));
	const activeCount = $derived(countFilters(view.filter));
	const totalCount = $derived(countFilters(root));
	const readonly = $derived(store.readOnly);
	const propOptions = $derived(store.properties.map((p) => ({ value: p.id, label: p.name, hint: p.type.replace('_', ' ') })));

	const MATCH_OPTIONS = [
		{ value: 'and', label: 'All (AND)' },
		{ value: 'or', label: 'Any (OR)' }
	] as const;

	function saveFilter(next: FilterGroup | undefined) {
		if (!next || next.items.length === 0) {
			store.updateView({ filter: undefined });
		} else {
			store.updateView({ filter: next });
		}
	}

	function toggleGroupOp(groupId: string, op: 'and' | 'or') {
		if (readonly) return;
		if (groupId === root.id) {
			saveFilter({ ...root, op });
		} else {
			saveFilter(updateFilterNode(root, groupId, (n) => (isFilterGroup(n) ? { ...n, op } : n)));
		}
	}

	function addCondition(groupId: string) {
		if (readonly || totalCount >= LIMITS.filters) return;
		const prop = store.properties[0];
		if (!prop) return;
		const cond = defaultFilter(prop, newId());
		const base = view.filter ?? newFilterGroup(newId(), 'and');
		const targetId = groupId === 'root' ? base.id : groupId;
		const walk = (g: FilterGroup): FilterGroup => {
			if (g.id === targetId) return { ...g, items: [...g.items, cond] };
			return { ...g, items: g.items.map((item) => (isFilterGroup(item) ? walk(item) : item)) };
		};
		saveFilter(walk(base));
	}

	function addSubGroup(groupId: string, depth: number) {
		if (readonly || depth >= LIMITS.filterDepth || totalCount >= LIMITS.filters) return;
		const prop = store.properties[0];
		if (!prop) return;
		const sub: FilterGroup = { id: newId(), op: 'or', items: [defaultFilter(prop, newId())] };
		const base = view.filter ?? newFilterGroup(newId(), 'and');
		const targetId = groupId === 'root' ? base.id : groupId;
		const walk = (g: FilterGroup): FilterGroup => {
			if (g.id === targetId) return { ...g, items: [...g.items, sub] };
			return { ...g, items: g.items.map((item) => (isFilterGroup(item) ? walk(item) : item)) };
		};
		saveFilter(walk(base));
	}

	function removeNode(id: string) {
		if (readonly) return;
		const next = updateFilterNode(root, id, () => null);
		const clean = (g: FilterGroup, isRoot: boolean): FilterGroup | null => {
			const items = g.items
				.map((item) => (isFilterGroup(item) ? clean(item, false) : item))
				.filter((x): x is Filter | FilterGroup => x !== null);
			if (!isRoot && items.length === 0) return null;
			return { ...g, items };
		};
		saveFilter(clean(next, true) ?? undefined);
	}

	function changeProp(filter: Filter, propId: string) {
		if (readonly) return;
		const prop = store.propertyById(propId);
		if (!prop) return;
		delete dateDrafts[`${filter.id}:1`];
		delete dateDrafts[`${filter.id}:2`];
		saveFilter(updateFilterNode(root, filter.id, () => defaultFilter(prop, filter.id)));
	}

	function changeOp(filter: Filter, prop: Property, op: FilterOp) {
		if (readonly) return;
		delete dateDrafts[`${filter.id}:1`];
		delete dateDrafts[`${filter.id}:2`];
		saveFilter(updateFilterNode(root, filter.id, () => withOp(filter, prop, op)));
	}

	function setTextValue(filter: Filter, value: string) {
		if (readonly) return;
		saveFilter(updateFilterNode(root, filter.id, (n) => ('items' in n ? n : { ...n, value })));
	}

	function setNumberValue(filter: Filter, raw: string) {
		if (readonly) return;
		const num = raw.trim() === '' ? undefined : Number(raw);
		const value = num !== undefined && Number.isFinite(num) ? num : undefined;
		saveFilter(updateFilterNode(root, filter.id, (n) => ('items' in n ? n : { ...n, value })));
	}

	function setDateValue(filter: Filter, slot: 1 | 2, raw: string) {
		if (readonly) return;
		const key = `${filter.id}:${slot}`;
		dateDrafts[key] = raw;
		const trimmed = raw.trim();
		if (trimmed === '') {
			delete dateDrafts[key];
			saveFilter(
				updateFilterNode(root, filter.id, (n) => {
					if ('items' in n) return n;
					const copy = { ...n };
					if (slot === 1) delete copy.value;
					else delete copy.value2;
					return copy;
				})
			);
		} else if (isDateFilterText(trimmed)) {
			delete dateDrafts[key];
			saveFilter(
				updateFilterNode(root, filter.id, (n) => {
					if ('items' in n) return n;
					return slot === 1 ? { ...n, value: trimmed } : { ...n, value2: trimmed };
				})
			);
		}
	}

	function toggleOption(filter: Filter, optId: string) {
		if (readonly) return;
		const current = Array.isArray(filter.value) ? filter.value : [];
		const next = current.includes(optId) ? current.filter((id) => id !== optId) : [...current, optId];
		saveFilter(updateFilterNode(root, filter.id, (n) => ('items' in n ? n : { ...n, value: next })));
	}

	function clearAll() {
		if (readonly) return;
		dateDrafts = {};
		saveFilter(undefined);
	}

	const inputClass =
		'h-7 rounded-md border border-border bg-surface px-2 text-xs text-text placeholder:text-muted focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50';
</script>

{#snippet groupNode(group: FilterGroup, depth: number, isRoot: boolean)}
	<div
		class={isRoot ? 'space-y-2.5' : 'space-y-2 rounded-lg border border-border bg-surface-alt/50 p-2.5'}
		data-testid="db-filter-group"
		data-depth={depth}
	>
		<div class="flex items-center justify-between gap-2">
			<div class="flex items-center gap-2 text-xs text-muted">
				<span class="font-medium">{isRoot ? 'Match' : 'Group'}</span>
				<ToggleGroup
					value={group.op}
					options={MATCH_OPTIONS}
					ariaLabel="Combine filters with"
					disabled={readonly}
					testId="db-filter-group-op"
					onValueChange={(next) => toggleGroupOp(group.id, next === 'or' ? 'or' : 'and')}
				/>
			</div>
			{#if !isRoot && !readonly}
				<button
					type="button"
					class="rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-red-600 dark:hover:text-red-400"
					aria-label="Remove group"
					onclick={() => removeNode(group.id)}
					data-testid="db-filter-remove-group"
				>
					<X size={13} aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if group.items.length === 0}
			<p class="py-1 text-xs text-muted">No filters applied. Add a condition to narrow rows in this view.</p>
		{:else}
			<div class="space-y-1.5">
				{#each group.items as item (item.id)}
					{#if isFilterGroup(item)}
						{@render groupNode(item, depth + 1, false)}
					{:else}
						{const prop = $derived(store.propertyById(item.prop) ?? store.properties[0])}
						{#if prop}
							{const kind = $derived(valueKind(prop.type, item.op))}
							{const opOptions = $derived(opsFor(prop.type).map((o) => ({ value: o.op, label: o.label })))}
							<div
								class="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-alt/70 p-1.5"
								data-testid="db-filter-row"
							>
								<div class="w-36 shrink-0">
									<Combobox
										value={prop.id}
										options={propOptions}
										placeholder="Property…"
										ariaLabel="Property"
										disabled={readonly}
										size="sm"
										testId="db-filter-prop"
										onValueChange={(next) => changeProp(item, next)}
									/>
								</div>

								<div class="w-32 shrink-0">
									<Select
										value={item.op}
										options={opOptions}
										ariaLabel="Operator"
										disabled={readonly}
										size="sm"
										testId="db-filter-op"
										onValueChange={(next) => changeOp(item, prop, next as FilterOp)}
									/>
								</div>

								{#if kind === 'text'}
									<input
										type="text"
										class="min-w-[7rem] flex-1 {inputClass}"
										placeholder="Value…"
										aria-label="Filter value"
										disabled={readonly}
										value={typeof item.value === 'string' ? item.value : ''}
										oninput={(e) => setTextValue(item, e.currentTarget.value)}
										data-testid="db-filter-value"
									/>
								{:else if kind === 'number'}
									<input
										type="number"
										step="any"
										class="w-24 {inputClass}"
										placeholder="0"
										aria-label="Filter number"
										disabled={readonly}
										value={typeof item.value === 'number' ? String(item.value) : ''}
										oninput={(e) => setNumberValue(item, e.currentTarget.value)}
										data-testid="db-filter-value"
									/>
								{:else if kind === 'date'}
									<input
										type="text"
										class="w-32 {inputClass}"
										placeholder="YYYY-MM-DD / @today"
										aria-label="Filter date"
										disabled={readonly}
										value={dateDrafts[`${item.id}:1`] ?? (typeof item.value === 'string' ? item.value : '')}
										oninput={(e) => setDateValue(item, 1, e.currentTarget.value)}
										data-testid="db-filter-value"
									/>
									{#if hasSecondValue(item.op)}
										<input
											type="text"
											class="w-32 {inputClass}"
											placeholder="End date"
											aria-label="Filter end date"
											disabled={readonly}
											value={dateDrafts[`${item.id}:2`] ?? (typeof item.value2 === 'string' ? item.value2 : '')}
											oninput={(e) => setDateValue(item, 2, e.currentTarget.value)}
											data-testid="db-filter-value2"
										/>
									{/if}
								{:else if kind === 'options'}
									{const selected = $derived(new Set(Array.isArray(item.value) ? item.value : []))}
									<div class="flex flex-wrap gap-1" data-testid="db-filter-options">
										{#each prop.options ?? [] as opt (opt.id)}
											<button
												type="button"
												disabled={readonly}
												aria-pressed={selected.has(opt.id)}
												class={[
													'cursor-pointer rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
													selected.has(opt.id)
														? 'bg-accent text-white'
														: 'border border-border bg-surface text-text hover:border-accent/60 hover:bg-accent-soft'
												]}
												onclick={() => toggleOption(item, opt.id)}
											>
												{opt.name}
											</button>
										{:else}
											<span class="text-xs text-muted">No options</span>
										{/each}
									</div>
								{/if}

								{#if !readonly}
									<button
										type="button"
										class="ml-auto cursor-pointer rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-red-600 dark:hover:text-red-400"
										aria-label="Remove filter"
										onclick={() => removeNode(item.id)}
										data-testid="db-filter-remove"
									>
										<X size={13} aria-hidden="true" />
									</button>
								{/if}
							</div>
						{/if}
					{/if}
				{/each}
			</div>
		{/if}

		{#if !readonly}
			<div class="flex flex-wrap items-center gap-1.5 pt-0.5">
				<button
					type="button"
					class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-text transition-colors hover:bg-surface-alt disabled:opacity-45"
					disabled={totalCount >= LIMITS.filters}
					onclick={() => addCondition(group.id)}
					data-testid="db-filter-add"
				>
					<Plus size={12} aria-hidden="true" />
					Add filter
				</button>
				{#if depth < LIMITS.filterDepth}
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text disabled:opacity-45"
						disabled={totalCount >= LIMITS.filters}
						onclick={() => addSubGroup(group.id, depth)}
						data-testid="db-filter-add-group"
					>
						<Plus size={12} aria-hidden="true" />
						Add group
					</button>
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button
				type="button"
				{...props}
				class={[
					'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 max-sm:min-h-10 max-sm:px-3',
					activeCount > 0
						? 'border-accent/25 bg-accent-soft text-accent'
						: 'border-transparent text-muted hover:bg-surface-alt hover:text-text aria-expanded:bg-surface-alt aria-expanded:text-text'
				]}
				data-testid="db-filter"
			>
				<ListFilter size={14} aria-hidden="true" />
				Filter
				{#if activeCount > 0}
					<span class="rounded-full bg-accent/15 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-accent">
						{activeCount}
					</span>
				{/if}
			</button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Portal>
		<Popover.Content sideOffset={6} align="start" collisionPadding={12} forceMount>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
							class="z-30 max-h-[calc(100dvh-8rem)] w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3.5 text-text shadow-lg focus:outline-none"
							aria-label="Filter rows"
							data-testid="db-filter-popover"
						>
							{@render groupNode(root, 1, true)}
							{#if activeCount > 0 && !readonly}
								<div class="mt-2.5 flex justify-end border-t border-border pt-2">
									<button
										type="button"
										class="cursor-pointer rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-alt hover:text-text"
										onclick={clearAll}
										data-testid="db-filter-clear"
									>
										Clear all
									</button>
								</div>
							{/if}
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
