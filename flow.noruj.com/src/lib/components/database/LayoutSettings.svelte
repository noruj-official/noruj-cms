<script lang="ts">
	import { LayoutGrid } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import { groupProperty } from '#lib/db/group.js';
	import { DATE_GROUPS, type DateGroup, type View } from '#lib/db/types.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	let open = $state(false);

	const readonly = $derived(store.readOnly);
	const groupableProps = $derived(
		store.properties.filter((p) => ['select', 'multi_select', 'checkbox', 'date', 'created_time', 'last_edited_time'].includes(p.type))
	);
	const groupProp = $derived(groupProperty(view, store.schema));
	const isDateGroup = $derived(groupProp && (groupProp.type === 'date' || groupProp.type === 'created_time' || groupProp.type === 'last_edited_time'));
	const dateProps = $derived(store.properties.filter((p) => p.type === 'date'));
	const mediaProps = $derived(store.properties.filter((p) => p.type === 'media'));
	const extraProps = $derived(store.properties.filter((p) => p.type !== 'title'));
	const activeCardProps = $derived(
		view.cardProps ?? store.visibleProperties.filter((p) => p.type !== 'title').slice(0, 3).map((p) => p.id)
	);

	const groupByOptions = $derived([
		...(view.type === 'table' ? [{ value: '', label: 'None' }] : []),
		...groupableProps.map((p) => ({ value: p.id, label: p.name }))
	]);
	const dateGroupOptions = DATE_GROUPS.map((dg) => ({ value: dg, label: dg.charAt(0).toUpperCase() + dg.slice(1) }));
	const coverOptions = $derived([{ value: 'page', label: 'Row cover / None' }, ...mediaProps.map((mp) => ({ value: mp.id, label: mp.name }))]);
	const cardSizeOptions = [
		{ value: 'sm', label: 'Small' },
		{ value: 'md', label: 'Medium' },
		{ value: 'lg', label: 'Large' }
	] as const;
	const datePropOptions = $derived(dateProps.map((dp) => ({ value: dp.id, label: dp.name })));
	const firstDayOptions = [
		{ value: '0', label: 'Sunday' },
		{ value: '1', label: 'Monday' },
		{ value: '6', label: 'Saturday' }
	] as const;

	function toggleCardProp(propId: string) {
		if (readonly) return;
		const next = activeCardProps.includes(propId)
			? activeCardProps.filter((id) => id !== propId)
			: [...activeCardProps, propId];
		store.updateView({ cardProps: next });
	}

	const toolBtn =
		'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 aria-expanded:bg-surface-alt aria-expanded:text-text max-sm:min-h-10 max-sm:px-3';
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button type="button" {...props} class={toolBtn} data-testid="db-layout">
				<LayoutGrid size={14} aria-hidden="true" />
				Layout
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
							class="z-30 max-h-[calc(100dvh-8rem)] w-64 max-w-[calc(100vw-1.5rem)] space-y-3 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3.5 text-xs text-text shadow-lg focus:outline-none"
							aria-label="Layout settings"
							data-testid="db-layout-popover"
						>
							{#if view.type === 'board' || view.type === 'table'}
								<div class="space-y-2.5">
									<div class="space-y-1">
										<span class="block text-muted">Group by</span>
										<Select
											value={view.groupBy ?? ''}
											options={groupByOptions}
											ariaLabel="Group by"
											disabled={readonly}
											size="sm"
											testId="db-layout-group-by"
											onValueChange={(next) => {
												const groupBy = next || undefined;
												store.updateView({ groupBy, groupOrder: undefined, groupHidden: undefined });
											}}
										/>
									</div>

									{#if isDateGroup}
										<div class="space-y-1">
											<span class="block text-muted">Date grouping</span>
											<Select
												value={view.dateGroup ?? 'month'}
												options={dateGroupOptions}
												ariaLabel="Date grouping"
												disabled={readonly}
												size="sm"
												testId="db-layout-date-group"
												onValueChange={(next) => store.updateView({ dateGroup: next as DateGroup, groupOrder: undefined })}
											/>
										</div>
									{/if}

									{#if view.groupBy}
										<div class="flex items-center gap-2 pt-0.5">
											<Checkbox
												id="db-layout-hide-empty-{view.id}"
												checked={!!view.hideEmptyGroups}
												disabled={readonly}
												onCheckedChange={(checked) => store.updateView({ hideEmptyGroups: checked || undefined })}
												data-testid="db-layout-hide-empty"
											/>
											<label for="db-layout-hide-empty-{view.id}" class="cursor-pointer text-text select-none">
												Hide empty groups
											</label>
										</div>
									{/if}
								</div>
							{/if}

							{#if view.type === 'table'}
								<div class="flex items-center gap-2 border-t border-border pt-2.5">
									<Checkbox
										id="db-layout-show-calc-{view.id}"
										checked={store.showCalc}
										disabled={readonly}
										onCheckedChange={(checked) => (store.showCalc = checked)}
										data-testid="db-layout-show-calc"
									/>
									<label for="db-layout-show-calc-{view.id}" class="cursor-pointer text-text select-none">
										Show column summaries
									</label>
								</div>
							{/if}

							{#if view.type === 'board' || view.type === 'gallery'}
								<div class="space-y-2.5 border-t border-border pt-2.5">
									<div class="space-y-1">
										<span class="block text-muted">Card cover</span>
										<Select
											value={view.cover ?? 'page'}
											options={coverOptions}
											ariaLabel="Card cover"
											disabled={readonly}
											size="sm"
											testId="db-layout-cover"
											onValueChange={(next) => store.updateView({ cover: next === 'page' ? undefined : next })}
										/>
									</div>

									<div class="space-y-1">
										<span class="block text-muted">Card size</span>
										<Select
											value={view.cardSize ?? 'md'}
											options={cardSizeOptions}
											ariaLabel="Card size"
											disabled={readonly}
											size="sm"
											testId="db-layout-card-size"
											onValueChange={(next) => store.updateView({ cardSize: next as 'sm' | 'md' | 'lg' })}
										/>
									</div>
								</div>
							{/if}

							{#if view.type === 'board' || view.type === 'gallery' || view.type === 'list'}
								<div class="space-y-1 border-t border-border pt-2.5">
									<div class="font-medium text-muted">Card properties</div>
									{#each extraProps as p (p.id)}
										<div class="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-surface-alt">
											<Checkbox
												id="db-layout-card-prop-{view.id}-{p.id}"
												checked={activeCardProps.includes(p.id)}
												disabled={readonly}
												onCheckedChange={() => toggleCardProp(p.id)}
											/>
											<label for="db-layout-card-prop-{view.id}-{p.id}" class="min-w-0 flex-1 cursor-pointer truncate text-text select-none">
												{p.name}
											</label>
										</div>
									{:else}
										<p class="text-muted">No extra properties.</p>
									{/each}
								</div>
							{/if}

							{#if view.type === 'calendar'}
								<div class="space-y-2.5">
									<div class="space-y-1">
										<span class="block text-muted">Date property</span>
										<Select
											value={view.dateProp ?? dateProps[0]?.id ?? ''}
											options={datePropOptions}
											ariaLabel="Date property"
											disabled={readonly}
											size="sm"
											testId="db-layout-date-prop"
											onValueChange={(next) => store.updateView({ dateProp: next || undefined })}
										/>
									</div>

									<div class="space-y-1">
										<span class="block text-muted">Start week on</span>
										<Select
											value={String(view.firstDay ?? 0)}
											options={firstDayOptions}
											ariaLabel="Start week on"
											disabled={readonly}
											size="sm"
											testId="db-layout-first-day"
											onValueChange={(next) => store.updateView({ firstDay: Number(next) as 0 | 1 | 6 })}
										/>
									</div>

									<div class="flex items-center gap-2 pt-0.5">
										<Checkbox
											id="db-layout-weekends-{view.id}"
											checked={view.showWeekends !== false}
											disabled={readonly}
											onCheckedChange={(checked) => store.updateView({ showWeekends: checked })}
											data-testid="db-layout-weekends"
										/>
										<label for="db-layout-weekends-{view.id}" class="cursor-pointer text-text select-none">
											Show weekends
										</label>
									</div>
								</div>
							{/if}
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
