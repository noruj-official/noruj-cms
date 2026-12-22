<script lang="ts">
	// The row of tools above the rows: the menus that shape the view (each renders its own button and popover, so the
	// agents that own them never touch this file), then Undo / Redo and "New".
	import { Plus, Redo2, Undo2 } from '@lucide/svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import type { View } from '#lib/db/types.js';
	import FilterMenu from './FilterMenu.svelte';
	import LayoutSettings from './LayoutSettings.svelte';
	import PropertiesMenu from './PropertiesMenu.svelte';
	import SearchBox from './SearchBox.svelte';
	import SortMenu from './SortMenu.svelte';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	const sprintOptions = $derived([
		{ value: 'all', label: 'All items' },
		{ value: 'backlog', label: 'Backlog' },
		...store.sprints.map((s) => ({
			value: s.id,
			label: s.status === 'active' ? `● ${s.name}` : s.name
		}))
	]);

	const toolBtn =
		'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-[13px] font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 max-sm:text-xs';

	const primaryBtn =
		'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-text px-2.5 py-1 text-[13px] font-medium text-bg shadow-xs transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-bg focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 max-sm:text-xs';
</script>

<div
	class="mb-2.5 flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface px-2 py-1.5"
	role="group"
	aria-label="Project tools"
	data-testid="db-toolbar"
>
	<div class="flex flex-wrap items-center gap-1">
		<FilterMenu {store} {view} />
		<SortMenu {store} {view} />
		<LayoutSettings {store} {view} />
		<PropertiesMenu {store} {view} />
	</div>

	<div class="mx-0.5 hidden h-5 w-px bg-border sm:block" aria-hidden="true"></div>

	<SearchBox {store} />

	{#if store.sprints.length > 0}
		<div class="w-36 shrink-0">
			<Select
				value={store.activeSprintFilter}
				options={sprintOptions}
				ariaLabel="Filter by sprint"
				size="sm"
				testId="db-sprint-filter"
				onValueChange={(next) => (store.activeSprintFilter = next || 'all')}
			/>
		</div>
	{/if}

	{#if !store.readOnly}
		<span class="ml-auto flex items-center gap-1">
			<button
				type="button"
				class={toolBtn}
				disabled={!store.canUndo}
				onclick={() => store.undo()}
				title="Undo (Ctrl+Z)"
				data-testid="db-undo"
			>
				<Undo2 size={14} aria-hidden="true" />
				<span class="max-sm:sr-only">Undo</span>
			</button>
			<button
				type="button"
				class={toolBtn}
				disabled={!store.canRedo}
				onclick={() => store.redo()}
				title="Redo (Ctrl+Shift+Z)"
				data-testid="db-redo"
			>
				<Redo2 size={14} aria-hidden="true" />
				<span class="max-sm:sr-only">Redo</span>
			</button>
			<button
				type="button"
				class={primaryBtn}
				onclick={() => store.addRow()}
				data-testid="db-new-row"
			>
				<Plus size={14} strokeWidth={2.5} aria-hidden="true" />
				New
			</button>
		</span>
	{/if}
</div>
