<script lang="ts">
	// "Create on type" for select and multi-select cells: type a name; an option with that name (any case) is chosen, otherwise it
	// is created (with the next colour) and chosen. The native <select> next to it stays the way to pick an existing option.
	import { Plus } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import type { Property, RowSummary } from '#lib/db/types.js';
	import { CHIP } from '../chips.js';
	import type { DatabaseStore } from '../store.svelte.js';

	let { store, property, row }: { store: DatabaseStore; property: Property; row: RowSummary } = $props();

	let open = $state(false);
	let name = $state('');

	const multi = $derived(property.type === 'multi_select');
	const chosen = $derived<string[]>(multi && Array.isArray(row.props[property.id]) ? (row.props[property.id] as string[]) : []);
	const typed = $derived(name.trim());
	const matches = $derived(
		(property.options ?? []).filter((o) => !chosen.includes(o.id) && (typed === '' || o.name.toLowerCase().includes(typed.toLowerCase())))
	);
	const exact = $derived((property.options ?? []).find((o) => o.name.trim().toLowerCase() === typed.toLowerCase()));

	function choose(id: string) {
		if (multi) {
			if (!chosen.includes(id)) store.setCell(row.id, property.id, [...chosen, id]);
		} else {
			store.setCell(row.id, property.id, id);
		}
		name = '';
		open = false;
	}

	function submit() {
		if (typed === '') return;
		if (exact) return choose(exact.id);
		const created = store.addOption(property.id, typed);
		if (created) choose(created.id); // when refused (60 characters, 50 options) the shell shows why
	}
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<button
				type="button"
				{...props}
				class="inline-flex shrink-0 items-center justify-center rounded p-1 text-neutral-700 hover:bg-neutral-200 max-sm:min-h-10 max-sm:px-3 dark:text-neutral-300 dark:hover:bg-neutral-700"
				aria-label="Choose or create {property.name} option"
				data-testid="cell-{property.id}-new"
			>
				<Plus size={12} aria-hidden="true" />
			</button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Portal>
		<Popover.Content
			sideOffset={4}
			align="start"
			collisionPadding={12}
			class="z-40 w-60 max-w-[calc(100vw-1.5rem)] space-y-1.5 rounded-xl border border-neutral-200 bg-white p-2 text-xs text-neutral-900 shadow-lg focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
			aria-label="Choose or create an option for {property.name}"
			data-testid="db-option-popover"
		>
			<form
				onsubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<input
					type="text"
					class="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 placeholder:text-neutral-600 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-400"
					placeholder="Type to find or create..."
					maxlength="60"
					bind:value={name}
					aria-label="Option name"
					data-testid="db-option-input"
				/>
			</form>
			<div class="max-h-44 space-y-0.5 overflow-y-auto">
				{#each matches as o (o.id)}
					<button type="button" class="flex w-full items-center rounded px-1.5 py-1 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800" onclick={() => choose(o.id)} data-testid="db-option-pick">
						<span class="rounded-full px-2 py-0.5 {CHIP[o.color]}">{o.name}</span>
					</button>
				{/each}
				{#if typed !== '' && !exact}
					<button type="button" class="flex w-full items-center rounded px-1.5 py-1 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800" onclick={submit} data-testid="db-option-create">
						Create “{typed}”
					</button>
				{/if}
			</div>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
