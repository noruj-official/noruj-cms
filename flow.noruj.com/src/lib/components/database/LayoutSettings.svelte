<script lang="ts">
	import { LayoutGrid } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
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

	function toggleCardProp(propId: string) {
		if (readonly) return;
		const next = activeCardProps.includes(propId)
			? activeCardProps.filter((id) => id !== propId)
			: [...activeCardProps, propId];
		store.updateView({ cardProps: next });
	}

	const toolBtn =
		'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 aria-expanded:bg-surface-alt aria-expanded:text-text max-sm:min-h-10 max-sm:px-3';

	const fieldClass =
		'mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-xs text-text focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50';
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
		<Popover.Content
			sideOffset={6}
			align="start"
			collisionPadding={12}
			class="z-30 max-h-[calc(100dvh-8rem)] w-64 max-w-[calc(100vw-1.5rem)] space-y-3 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3 text-xs text-text shadow-lg focus:outline-none"
			aria-label="Layout settings"
			data-testid="db-layout-popover"
		>
			{#if view.type === 'board' || view.type === 'table'}
				<div class="space-y-2">
					<label class="block text-muted">
						Group by
						<select
							class={fieldClass}
							disabled={readonly}
							value={view.groupBy ?? ''}
							onchange={(e) => {
								const groupBy = e.currentTarget.value || undefined;
								store.updateView({ groupBy, groupOrder: undefined, groupHidden: undefined });
							}}
							data-testid="db-layout-group-by"
						>
							{#if view.type === 'table'}<option value="">None</option>{/if}
							{#each groupableProps as p (p.id)}
								<option value={p.id}>{p.name}</option>
							{/each}
						</select>
					</label>

					{#if isDateGroup}
						<label class="block text-muted">
							Date grouping
							<select
								class={fieldClass}
								disabled={readonly}
								value={view.dateGroup ?? 'month'}
								onchange={(e) => store.updateView({ dateGroup: e.currentTarget.value as DateGroup, groupOrder: undefined })}
								data-testid="db-layout-date-group"
							>
								{#each DATE_GROUPS as dg (dg)}
									<option value={dg}>{dg}</option>
								{/each}
							</select>
						</label>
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

			{#if view.type === 'board' || view.type === 'gallery'}
				<div class="space-y-2 border-t border-border pt-2.5">
					<label class="block text-muted">
						Card cover
						<select
							class={fieldClass}
							disabled={readonly}
							value={view.cover ?? 'page'}
							onchange={(e) => store.updateView({ cover: e.currentTarget.value === 'page' ? undefined : e.currentTarget.value })}
							data-testid="db-layout-cover"
						>
							<option value="page">Row cover / None</option>
							{#each mediaProps as mp (mp.id)}
								<option value={mp.id}>{mp.name}</option>
							{/each}
						</select>
					</label>

					<label class="block text-muted">
						Card size
						<select
							class={fieldClass}
							disabled={readonly}
							value={view.cardSize ?? 'md'}
							onchange={(e) => store.updateView({ cardSize: e.currentTarget.value as 'sm' | 'md' | 'lg' })}
							data-testid="db-layout-card-size"
						>
							<option value="sm">Small</option>
							<option value="md">Medium</option>
							<option value="lg">Large</option>
						</select>
					</label>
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
				<div class="space-y-2">
					<label class="block text-muted">
						Date property
						<select
							class={fieldClass}
							disabled={readonly}
							value={view.dateProp ?? dateProps[0]?.id ?? ''}
							onchange={(e) => store.updateView({ dateProp: e.currentTarget.value || undefined })}
							data-testid="db-layout-date-prop"
						>
							{#each dateProps as dp (dp.id)}
								<option value={dp.id}>{dp.name}</option>
							{/each}
						</select>
					</label>

					<label class="block text-muted">
						Start week on
						<select
							class={fieldClass}
							disabled={readonly}
							value={String(view.firstDay ?? 0)}
							onchange={(e) => store.updateView({ firstDay: Number(e.currentTarget.value) as 0 | 1 | 6 })}
							data-testid="db-layout-first-day"
						>
							<option value="0">Sunday</option>
							<option value="1">Monday</option>
							<option value="6">Saturday</option>
						</select>
					</label>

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
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
