<script lang="ts">
	import { ArrowUpRight, Plus, X } from '@lucide/svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import { formatTimestamp } from '#lib/db/dates.js';
	import type { Property, RowSummary } from '#lib/db/types.js';
	import { displayNumber, numberToInput, parseNumberInput, safeLink } from '#lib/db/values.js';
	import { CHIP } from '../chips.js';
	import type { DatabaseStore } from '../store.svelte.js';
	import { cellInput, formInput } from '../styles.js';
	import ChecklistCell from './ChecklistCell.svelte';
	import DateCell from './DateCell.svelte';
	import MediaCell from './MediaCell.svelte';
	import NewOption from './NewOption.svelte';
	import RelationCell from './RelationCell.svelte';

	let {
		store,
		property,
		row,
		variant = 'grid',
		wrap = false
	}: { store: DatabaseStore; property: Property; row: RowSummary; variant?: 'grid' | 'form' | 'card'; /** grid: the column shows long text on several lines */ wrap?: boolean } = $props();

	let numFocused = $state(false);

	const value = $derived(row.props[property.id]);
	const readonly = $derived(store.readOnly);
	const input = $derived(variant === 'form' ? formInput : cellInput);
	const option = (id: unknown) => property.options?.find((o) => o.id === id);
	const set = (v: unknown) => store.setCell(row.id, property.id, v);

	const chosen = $derived(Array.isArray(value) ? (value as string[]) : []);
	const currentOption = $derived(property.type === 'select' ? option(value) : undefined);
	const linkHref = $derived(property.type === 'url' ? safeLink(value) : null);
	const numFormatted = $derived(
		property.type === 'number' && typeof value === 'number' ? displayNumber(value, property.config) : ''
	);
	const numEditable = $derived(
		property.type === 'number' && typeof value === 'number' ? numberToInput(value, property.config) : ''
	);

	function commitNumber(el: HTMLInputElement) {
		const res = parseNumberInput(el.value, property.config);
		if (res.ok) set(res.value);
		else el.value = numEditable;
	}
</script>

{#if property.type === 'title'}
	<input
		class={input}
		placeholder="Untitled"
		value={(value as string) ?? ''}
		{readonly}
		aria-label={property.name}
		data-testid="cell-{property.id}"
		onchange={(e) => set(e.currentTarget.value.trim() || null)}
	/>
{:else if property.type === 'text'}
	<!-- Long text keeps its line breaks (an <input> would silently drop them): one line in a grid cell until it is focused or its column wraps. -->
	<textarea
		class="{input} field-sizing-content resize-none {variant === 'grid' && !wrap ? 'max-h-9 overflow-hidden focus:max-h-40 focus:overflow-y-auto' : 'max-h-60 overflow-y-auto'}"
		rows="1"
		value={(value as string) ?? ''}
		{readonly}
		aria-label={property.name}
		data-testid="cell-{property.id}"
		onchange={(e) => set(e.currentTarget.value.trim() || null)}
	></textarea>
{:else if property.type === 'url'}
	<div class="flex min-w-0 items-center gap-1">
		<input
			class={input}
			type="url"
			placeholder="https://..."
			value={(value as string) ?? ''}
			{readonly}
			aria-label={property.name}
			data-testid="cell-{property.id}"
			onchange={(e) => set(e.currentTarget.value.trim() || null)}
		/>
		{#if linkHref}
			<a
				href={linkHref}
				target="_blank"
				rel="noopener noreferrer nofollow"
				class="inline-flex shrink-0 items-center justify-center rounded p-1 text-accent hover:bg-accent-soft/50"
				aria-label="Open link"
				data-testid="cell-{property.id}-link"
			>
				<ArrowUpRight size={12} aria-hidden="true" />
			</a>
		{/if}
	</div>
{:else if property.type === 'number'}
	{#if property.config?.format}
		<!-- ONE input for both states (a different element on focus would take the focus away): formatted at rest, the plain figure while editing. -->
		<input
			class={input}
			type="text"
			inputmode="decimal"
			value={numFocused && !readonly ? numEditable : numFormatted}
			{readonly}
			aria-label={property.name}
			data-testid="cell-{property.id}"
			onfocus={() => (numFocused = true)}
			onchange={(e) => commitNumber(e.currentTarget)}
			onblur={(e) => {
				if (!readonly) commitNumber(e.currentTarget);
				numFocused = false;
			}}
		/>
	{:else}
		<input
			class={input}
			type="number"
			inputmode="decimal"
			value={numEditable}
			{readonly}
			aria-label={property.name}
			data-testid="cell-{property.id}"
			onchange={(e) => commitNumber(e.currentTarget)}
		/>
	{/if}
{:else if property.type === 'date'}
	<DateCell {store} {property} {row} {variant} />
{:else if property.type === 'checkbox'}
	<div class="flex items-center px-2 py-1">
		<Checkbox
			checked={value === true}
			disabled={readonly}
			aria-label={property.name}
			data-testid="cell-{property.id}"
			onCheckedChange={(checked) => set(checked || null)}
		/>
	</div>
{:else if property.type === 'select'}
	<div class="flex min-w-0 items-center gap-0.5">
		<select
			class="{input} {currentOption ? CHIP[currentOption.color] : ''} rounded-full"
			disabled={readonly}
			aria-label={property.name}
			data-testid="cell-{property.id}"
			onchange={(e) => set(e.currentTarget.value || null)}
		>
			<option value="" selected={!currentOption}>—</option>
			{#each property.options ?? [] as opt (opt.id)}<option value={opt.id} selected={opt.id === value}>{opt.name}</option>{/each}
		</select>
		{#if !readonly}<NewOption {store} {property} {row} />{/if}
	</div>
{:else if property.type === 'multi_select'}
	<div class="flex flex-wrap items-center gap-1 px-1" data-testid="cell-{property.id}">
		{#each chosen as id (id)}
			{const o = $derived(option(id))}
			{#if o}<button type="button" class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs {CHIP[o.color]}" title="Remove" disabled={readonly} onclick={() => set(chosen.filter((x) => x !== id))}><span>{o.name}</span><X size={10} aria-hidden="true" /></button>{/if}
		{/each}
		{#if !readonly}
			<div class="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-neutral-200 dark:hover:bg-neutral-700">
				<Plus size={12} class="pointer-events-none text-neutral-600 dark:text-neutral-400" aria-hidden="true" />
				<select
					class="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded border-0 bg-transparent bg-none p-0 text-xs text-transparent"
					aria-label="Add {property.name}"
					onchange={(e) => {
						if (e.currentTarget.value) set([...chosen, e.currentTarget.value]);
						e.currentTarget.value = '';
					}}
				>
					<option value="" class="text-neutral-900 dark:text-neutral-100">+</option>
					{#each (property.options ?? []).filter((o) => !chosen.includes(o.id)) as opt (opt.id)}<option value={opt.id} class="text-neutral-900 dark:text-neutral-100">{opt.name}</option>{/each}
				</select>
			</div>
			<NewOption {store} {property} {row} />
		{/if}
	</div>
{:else if property.type === 'checklist'}
	<ChecklistCell {store} {property} {row} {variant} />
{:else if property.type === 'relation'}
	<RelationCell {store} {property} {row} {variant} />
{:else if property.type === 'media'}
	<MediaCell {store} {property} {row} {variant} />
{:else if property.type === 'created_time'}
	<span class="block truncate px-2 py-1.5 text-sm text-muted" data-testid="cell-{property.id}">
		{formatTimestamp(row.created_at, property.config)}
	</span>
{:else if property.type === 'last_edited_time'}
	<span class="block truncate px-2 py-1.5 text-sm text-muted" data-testid="cell-{property.id}">
		{formatTimestamp(row.updated_at, property.config)}
	</span>
{/if}
