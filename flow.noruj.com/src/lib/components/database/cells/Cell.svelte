<script lang="ts">
	import { ArrowUpRight, Plus, X } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Select from '#lib/components/ui/Select.svelte';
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
		<Select
			value={typeof value === 'string' ? value : ''}
			options={[{ value: '', label: '—' }, ...(property.options ?? []).map((opt) => ({ value: opt.id, label: opt.name }))]}
			placeholder="—"
			ariaLabel={property.name}
			disabled={readonly}
			size="sm"
			variant="bare"
			testId="cell-{property.id}"
			class={currentOption
				? `${CHIP[currentOption.color]} rounded-full px-2.5 font-medium`
				: 'rounded-full border border-transparent bg-transparent text-muted hover:border-border hover:bg-surface-alt'}
			onValueChange={(next) => set(next || null)}
		/>
		{#if !readonly}<NewOption {store} {property} {row} />{/if}
	</div>
{:else if property.type === 'multi_select'}
	{const available = $derived((property.options ?? []).filter((o) => !chosen.includes(o.id)))}
	<div class="flex flex-wrap items-center gap-1 px-1" data-testid="cell-{property.id}">
		{#each chosen as id (id)}
			{const o = $derived(option(id))}
			{#if o}
				<button
					type="button"
					class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs {CHIP[o.color]}"
					title="Remove"
					disabled={readonly}
					onclick={() => set(chosen.filter((x) => x !== id))}
				>
					<span>{o.name}</span>
					<X size={10} aria-hidden="true" />
				</button>
			{/if}
		{/each}
		{#if !readonly}
			{#if available.length > 0}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger
						aria-label="Add {property.name}"
						class="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					>
						<Plus size={12} aria-hidden="true" />
					</DropdownMenu.Trigger>
					<DropdownMenu.Portal>
						<DropdownMenu.Content sideOffset={4} forceMount>
							{#snippet child({ wrapperProps, props, open })}
								{#if open}
									<div {...wrapperProps}>
										<div
											{...props}
											transition:fly={{ y: -4, duration: 120, easing: cubicOut }}
											class="z-90 min-w-36 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-xl"
										>
											{#each available as opt (opt.id)}
												<DropdownMenu.Item
													class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-text outline-none data-[highlighted]:bg-surface-alt"
													onSelect={() => set([...chosen, opt.id])}
												>
													<span class="rounded-full px-2 py-0.5 text-[11px] {CHIP[opt.color]}">{opt.name}</span>
												</DropdownMenu.Item>
											{/each}
										</div>
									</div>
								{/if}
							{/snippet}
						</DropdownMenu.Content>
					</DropdownMenu.Portal>
				</DropdownMenu.Root>
			{/if}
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
