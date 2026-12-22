<script lang="ts">
	import { ArrowDown, ArrowUp, ArrowUpDown, Plus, X } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Combobox from '#lib/components/ui/Combobox.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import { LIMITS, type Sort, type View } from '#lib/db/types.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	let open = $state(false);

	const sorts = $derived<Sort[]>(view.sorts ?? []);
	const readonly = $derived(store.readOnly);
	const usedProps = $derived(new Set(sorts.map((s) => s.prop)));
	const canAdd = $derived(!readonly && sorts.length < LIMITS.sorts && store.properties.some((p) => !usedProps.has(p.id)));

	const DIR_OPTIONS = [
		{ value: 'asc', label: 'Ascending' },
		{ value: 'desc', label: 'Descending' }
	] as const;

	function save(next: Sort[]) {
		store.updateView({ sorts: next.length ? next : undefined });
	}

	function addSort() {
		if (!canAdd) return;
		const nextProp = store.properties.find((p) => !usedProps.has(p.id));
		if (!nextProp) return;
		save([...sorts, { prop: nextProp.id, dir: 'asc' }]);
	}

	function changeProp(index: number, propId: string) {
		if (readonly) return;
		const existing = sorts.findIndex((s, i) => i !== index && s.prop === propId);
		const next = sorts.map((s, i) => (i === index ? { ...s, prop: propId } : s));
		if (existing >= 0) next.splice(existing, 1);
		save(next);
	}

	function changeDir(index: number, dir: 'asc' | 'desc') {
		if (readonly) return;
		save(sorts.map((s, i) => (i === index ? { ...s, dir } : s)));
	}

	function moveSort(index: number, delta: -1 | 1) {
		if (readonly) return;
		const target = index + delta;
		if (target < 0 || target >= sorts.length) return;
		const next = [...sorts];
		const [item] = next.splice(index, 1);
		next.splice(target, 0, item!);
		save(next);
	}

	function removeSort(index: number) {
		if (readonly) return;
		save(sorts.filter((_, i) => i !== index));
	}

	const moveBtn =
		'cursor-pointer rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-text disabled:cursor-not-allowed disabled:opacity-30';
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button
				type="button"
				{...props}
				class={[
					'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 max-sm:min-h-10 max-sm:px-3',
					sorts.length > 0
						? 'border-accent/25 bg-accent-soft text-accent'
						: 'border-transparent text-muted hover:bg-surface-alt hover:text-text aria-expanded:bg-surface-alt aria-expanded:text-text'
				]}
				data-testid="db-sort"
			>
				<ArrowUpDown size={14} aria-hidden="true" />
				Sort
				{#if sorts.length > 0}
					<span class="rounded-full bg-accent/15 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-accent">
						{sorts.length}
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
							class="z-30 max-h-[calc(100dvh-8rem)] w-[min(27rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3.5 text-text shadow-lg focus:outline-none"
							aria-label="Sort rows"
							data-testid="db-sort-popover"
						>
							{#if sorts.length === 0}
								<p class="py-1 text-xs text-muted">No sorts applied.</p>
							{:else}
								<div class="space-y-1.5">
									{#each sorts as sort, i (sort.prop)}
										{const availableProps = $derived(store.properties
											.filter((p) => p.id === sort.prop || !usedProps.has(p.id))
											.map((p) => ({ value: p.id, label: p.name })))}
										<div
											class="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt/70 p-1.5"
											data-testid="db-sort-row"
										>
											<div class="min-w-0 flex-1">
												<Combobox
													value={sort.prop}
													options={availableProps}
													ariaLabel="Sort property"
													disabled={readonly}
													size="sm"
													testId="db-sort-prop"
													onValueChange={(next) => changeProp(i, next)}
												/>
											</div>

											<div class="w-28 shrink-0">
												<Select
													value={sort.dir}
													options={DIR_OPTIONS}
													ariaLabel="Sort direction"
													disabled={readonly}
													size="sm"
													testId="db-sort-dir"
													onValueChange={(next) => changeDir(i, next === 'desc' ? 'desc' : 'asc')}
												/>
											</div>

											{#if !readonly}
												{#if sorts.length > 1}
													<button
														type="button"
														class={moveBtn}
														aria-label="Move sort up"
														disabled={i === 0}
														onclick={() => moveSort(i, -1)}
													>
														<ArrowUp size={12} aria-hidden="true" />
													</button>
													<button
														type="button"
														class={moveBtn}
														aria-label="Move sort down"
														disabled={i === sorts.length - 1}
														onclick={() => moveSort(i, 1)}
													>
														<ArrowDown size={12} aria-hidden="true" />
													</button>
												{/if}
												<button
													type="button"
													class="cursor-pointer rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-red-600 dark:hover:text-red-400"
													aria-label="Remove sort"
													onclick={() => removeSort(i)}
													data-testid="db-sort-remove"
												>
													<X size={13} aria-hidden="true" />
												</button>
											{/if}
										</div>
									{/each}
								</div>
							{/if}

							{#if !readonly}
								<div class="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2">
									<button
										type="button"
										class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-text transition-colors hover:bg-surface-alt disabled:opacity-45"
										disabled={!canAdd}
										onclick={addSort}
										data-testid="db-sort-add"
									>
										<Plus size={12} aria-hidden="true" />
										Add sort
									</button>
									{#if sorts.length > 0}
										<button
											type="button"
											class="cursor-pointer rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-alt hover:text-text"
											onclick={() => save([])}
											data-testid="db-sort-clear"
										>
											Clear all
										</button>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
