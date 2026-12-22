<script lang="ts">
	import { X } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import { LIMITS, type ChecklistItem, type Property, type RowSummary } from '#lib/db/types.js';
	import { newId } from '../schema-ops.js';
	import type { DatabaseStore } from '../store.svelte.js';

	let {
		store,
		property,
		row,
		variant = 'grid'
	}: { store: DatabaseStore; property: Property; row: RowSummary; variant?: 'grid' | 'form' | 'card' } = $props();

	let open = $state(false);
	let draft = $state('');

	const items = $derived<ChecklistItem[]>(Array.isArray(row.props[property.id]) ? (row.props[property.id] as ChecklistItem[]) : []);
	const doneCount = $derived(items.filter((i) => i.done).length);
	const readonly = $derived(store.readOnly);

	function save(next: ChecklistItem[]) {
		if (readonly) return;
		store.setCell(row.id, property.id, next.length ? next : null);
	}

	function addItem() {
		const text = draft.trim();
		if (!text || items.length >= LIMITS.checklistItems) return;
		save([...items, { id: newId(), text: text.slice(0, LIMITS.checklistTextChars), done: false }]);
		draft = '';
	}

	function toggle(id: string) {
		save(items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
	}

	function rename(id: string, text: string) {
		save(items.map((i) => (i.id === id ? { ...i, text: text.slice(0, LIMITS.checklistTextChars) } : i)));
	}

	function remove(id: string) {
		save(items.filter((i) => i.id !== id));
	}
</script>

{#snippet listBody()}
	<div class="space-y-1">
		{#each items as item (item.id)}
			<div class="flex items-center gap-1.5">
				<Checkbox
					checked={item.done}
					disabled={readonly}
					aria-label="Toggle {item.text}"
					onCheckedChange={() => toggle(item.id)}
				/>
				<input
					type="text"
					class="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-text focus:border-border focus:bg-surface {item.done
						? 'line-through opacity-60'
						: ''}"
					value={item.text}
					{readonly}
					maxlength={LIMITS.checklistTextChars}
					aria-label="Checklist item"
					onchange={(e) => rename(item.id, e.currentTarget.value)}
				/>
				{#if !readonly}
					<button
						type="button"
						class="inline-flex items-center justify-center rounded p-1 text-muted hover:text-red-600"
						aria-label="Remove checklist item"
						onclick={() => remove(item.id)}
					>
						<X size={12} aria-hidden="true" />
					</button>
				{/if}
			</div>
		{/each}
		{#if !readonly && items.length < LIMITS.checklistItems}
			<form
				class="flex items-center gap-1 pt-1"
				onsubmit={(e) => {
					e.preventDefault();
					addItem();
				}}
			>
				<input
					type="text"
					class="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1 text-xs text-text placeholder:text-muted focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
					placeholder="Add item..."
					bind:value={draft}
					maxlength={LIMITS.checklistTextChars}
					aria-label="New checklist item"
					data-testid="db-checklist-input"
				/>
				<button
					type="submit"
					class="rounded bg-text px-2 py-1 text-xs text-surface hover:opacity-90"
					data-testid="db-checklist-add"
				>
					Add
				</button>
			</form>
		{/if}
	</div>
{/snippet}

{#if variant === 'form'}
	<div class="rounded-md border border-border p-2" data-testid="cell-{property.id}">
		{@render listBody()}
	</div>
{:else}
	<Popover.Root bind:open>
		<Popover.Trigger
			type="button"
			class="w-full truncate rounded px-2 py-1.5 text-left text-sm text-text hover:bg-surface-alt focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
			aria-label={property.name}
			data-testid="cell-{property.id}"
		>
			{items.length ? `${doneCount}/${items.length} done` : readonly ? '' : '+ Checklist'}
		</Popover.Trigger>
		<Popover.Portal>
			<Popover.Content forceMount side="bottom" align="start" sideOffset={4} collisionPadding={12}>
				{#snippet child({ wrapperProps, props, open: isOpen })}
					{#if isOpen}
						<div {...wrapperProps}>
							<div
								{...props}
								transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
								class="z-50 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-surface p-2.5 text-text shadow-lg outline-none"
								role="dialog"
								aria-label={property.name}
								data-testid="db-checklist-popover"
							>
								{@render listBody()}
							</div>
						</div>
					{/if}
				{/snippet}
			</Popover.Content>
		</Popover.Portal>
	</Popover.Root>
{/if}
