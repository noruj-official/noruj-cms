<script lang="ts">
	import { ArrowDown, ArrowUp, ArrowUpDown, Plus, X } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { LIMITS, type Sort, type View } from '#lib/db/types.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	let open = $state(false);

	const sorts = $derived<Sort[]>(view.sorts ?? []);
	const readonly = $derived(store.readOnly);
	const usedProps = $derived(new Set(sorts.map((s) => s.prop)));
	const canAdd = $derived(!readonly && sorts.length < LIMITS.sorts && store.properties.some((p) => !usedProps.has(p.id)));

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

	const fieldClass =
		'rounded-md border border-border bg-surface px-2 py-1 text-xs text-text focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50';

	const moveBtn =
		'rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-text disabled:cursor-not-allowed disabled:opacity-30';
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button
				type="button"
				{...props}
				class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 max-sm:min-h-10 max-sm:px-3 {sorts.length > 0
					? 'border-accent/25 bg-accent-soft text-accent'
					: 'border-transparent text-muted hover:bg-surface-alt hover:text-text aria-expanded:bg-surface-alt aria-expanded:text-text'}"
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
		<Popover.Content
			sideOffset={6}
			align="start"
			collisionPadding={12}
			class="z-30 max-h-[calc(100dvh-8rem)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3 text-text shadow-lg focus:outline-none"
			aria-label="Sort rows"
			data-testid="db-sort-popover"
		>
			{#if sorts.length === 0}
				<p class="text-xs text-muted">No sorts applied.</p>
			{:else}
				<div class="space-y-1.5">
					{#each sorts as sort, i (sort.prop)}
						<div
							class="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt p-1.5"
							data-testid="db-sort-row"
						>
							<select
								class="min-w-0 flex-1 {fieldClass}"
								aria-label="Sort property"
								disabled={readonly}
								value={sort.prop}
								onchange={(e) => changeProp(i, e.currentTarget.value)}
								data-testid="db-sort-prop"
							>
								{#each store.properties as p (p.id)}
									{#if p.id === sort.prop || !usedProps.has(p.id)}
										<option value={p.id}>{p.name}</option>
									{/if}
								{/each}
							</select>

							<select
								class={fieldClass}
								aria-label="Sort direction"
								disabled={readonly}
								value={sort.dir}
								onchange={(e) => changeDir(i, e.currentTarget.value === 'desc' ? 'desc' : 'asc')}
								data-testid="db-sort-dir"
							>
								<option value="asc">Ascending</option>
								<option value="desc">Descending</option>
							</select>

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
									class="rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-red-600 dark:hover:text-red-400"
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
				<div class="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
					<button
						type="button"
						class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-text transition-colors hover:bg-surface-alt disabled:opacity-45"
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
							class="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-alt hover:text-text"
							onclick={() => save([])}
							data-testid="db-sort-clear"
						>
							Clear all
						</button>
					{/if}
				</div>
			{/if}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
