<script lang="ts">
	import { Check } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { calcLabel, calcOpsFor, computeCalc } from '#lib/db/calc.js';
	import type { CalcOp, Property, View } from '#lib/db/types.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view, property }: { store: DatabaseStore; view: View; property: Property } = $props();

	let open = $state(false);

	const op = $derived<CalcOp | undefined>(view.calc?.[property.id]);
	const result = $derived(op ? computeCalc(op, property, store.visibleRows) : null);
	const ops = $derived(calcOpsFor(property.type));

	const rowClass =
		'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-text outline-none data-[highlighted]:bg-surface-alt max-sm:min-h-10';

	function setCalc(nextOp: CalcOp | null) {
		open = false;
		if (store.readOnly) return;
		const next = { ...(view.calc ?? {}) };
		if (nextOp === null) delete next[property.id];
		else next[property.id] = nextOp;
		store.updateView({ calc: Object.keys(next).length ? next : undefined });
	}
</script>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Trigger
		type="button"
		disabled={store.readOnly}
		aria-label="Calculate {property.name}"
		class="flex w-full items-center justify-between gap-1 rounded px-2 py-1 text-left text-xs text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent"
		data-testid="db-calc-{property.id}"
	>
		{#if op}
			<span class="truncate">{calcLabel(op)}</span>
			<span class="font-medium text-text" data-testid="db-calc-value-{property.id}">{result?.text || '—'}</span>
		{:else if !store.readOnly}
			<span class="truncate">Calculate</span>
		{/if}
	</DropdownMenu.Trigger>

	{#if !store.readOnly}
		<DropdownMenu.Portal>
			<DropdownMenu.Content forceMount side="bottom" align="start" sideOffset={4} collisionPadding={12}>
				{#snippet child({ wrapperProps, props, open: isOpen })}
					{#if isOpen}
						<div {...wrapperProps}>
							<div
								{...props}
								transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
								class="z-50 max-h-[calc(100dvh-8rem)] w-48 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 text-text shadow-lg outline-none"
								data-testid="db-calc-menu"
							>
								<DropdownMenu.RadioGroup value={op ?? ''}>
									<DropdownMenu.RadioItem value="" class={rowClass} onSelect={() => setCalc(null)}>
										<span class="grid w-4 place-items-center" aria-hidden="true">
											{#if !op}<Check size={14} />{/if}
										</span>
										None
									</DropdownMenu.RadioItem>
									<DropdownMenu.Separator class="my-1 border-t border-border" />
									{#each ops as c (c)}
										<DropdownMenu.RadioItem value={c} class={rowClass} onSelect={() => setCalc(c)} data-testid="db-calc-op-{c}">
											<span class="grid w-4 place-items-center" aria-hidden="true">
												{#if op === c}<Check size={14} />{/if}
											</span>
											{calcLabel(c)}
										</DropdownMenu.RadioItem>
									{/each}
								</DropdownMenu.RadioGroup>
							</div>
						</div>
					{/if}
				{/snippet}
			</DropdownMenu.Content>
		</DropdownMenu.Portal>
	{/if}
</DropdownMenu.Root>
