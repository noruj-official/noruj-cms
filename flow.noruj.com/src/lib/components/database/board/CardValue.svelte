<script lang="ts">
	// One property of a board card, read-only and shaped by its type (editing happens in the row peek / table, never by
	// accident while dragging). Empty values render nothing, so a card only shows what it has. Every value is text or an
	// attribute: nothing here is ever interpreted as HTML.
	import { formatDateValue, formatTimestamp } from '#lib/db/dates.js';
	import type { Property, RowSummary } from '#lib/db/types.js';
	import { displayNumber, liveIds, safeLink } from '#lib/db/values.js';
	import { iconFileKey } from '#lib/page-icon.js';
	import { CHIP } from '../chips.js';

	let { property, row }: { property: Property; row: RowSummary } = $props();

	const value = $derived(row.props[property.id]);
	const text = $derived(typeof value === 'string' ? value : '');
	const ids = $derived(property.type === 'select' || property.type === 'multi_select' ? liveIds(property, value) : []);
	const options = $derived(ids.map((id) => property.options?.find((o) => o.id === id)).filter((o): o is NonNullable<typeof o> => !!o));
	const link = $derived(property.type === 'url' ? safeLink(value) : null);
	const list = $derived(Array.isArray(value) ? value : []);
	const checklist = $derived(
		property.type === 'checklist' ? (list as { done?: boolean }[]).filter((i) => i && typeof i === 'object') : []
	);
	const done = $derived(checklist.filter((i) => i.done === true).length);
	const images = $derived(
		property.type === 'media' ? list.map((v) => iconFileKey(typeof v === 'string' ? v : null)).filter((k): k is string => k !== null) : []
	);
	const number = $derived(property.type === 'number' && typeof value === 'number' ? displayNumber(value, property.config) : '');
	const when = $derived(
		property.type === 'date' && text
			? formatDateValue(text, property.config)
			: property.type === 'created_time'
				? formatTimestamp(row.created_at, property.config)
				: property.type === 'last_edited_time'
					? formatTimestamp(row.updated_at, property.config)
					: ''
	);
	const shown = $derived(
		property.type === 'checkbox' ||
			((property.type === 'title' || property.type === 'text') && text !== '') ||
			(property.type === 'url' && text !== '') ||
			(property.type === 'number' && number !== '') ||
			((property.type === 'select' || property.type === 'multi_select') && options.length > 0) ||
			when !== '' ||
			(property.type === 'checklist' && checklist.length > 0) ||
			(property.type === 'relation' && list.length > 0) ||
			(property.type === 'media' && images.length > 0)
	);
</script>

{#if shown}
	<div class="flex min-w-0 items-center gap-1 text-xs text-neutral-700 dark:text-neutral-300" title={property.name} data-testid="card-prop-{property.id}">
		<span class="sr-only">{property.name}: </span>
		{#if property.type === 'title' || property.type === 'text'}
			<span class="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{text}</span>
		{:else if property.type === 'url'}
			{#if link}
				<a href={link} target="_blank" rel="noopener noreferrer nofollow" class="min-w-0 truncate text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">{text}</a>
			{:else}
				<span class="min-w-0 truncate">{text}</span>
			{/if}
		{:else if property.type === 'number'}
			<span class="tabular-nums">{number}</span>
		{:else if property.type === 'select' || property.type === 'multi_select'}
			<span class="flex min-w-0 flex-wrap gap-1">
				{#each options as o (o.id)}
					<span class="rounded-full px-2 py-0.5 text-xs {CHIP[o.color]}">{o.name}</span>
				{/each}
			</span>
		{:else if property.type === 'checkbox'}
			<span aria-hidden="true">{value === true ? '☑' : '☐'}</span>
			<span class="truncate">{property.name}</span>
			<span class="sr-only">{value === true ? 'checked' : 'not checked'}</span>
		{:else if property.type === 'checklist'}
			<span class="tabular-nums">{done}/{checklist.length}</span>
			<span class="sr-only"> done</span>
		{:else if property.type === 'relation'}
			<span>{list.length} linked</span>
		{:else if property.type === 'media'}
			<span class="flex gap-1">
				{#each images.slice(0, 3) as key (key)}
					<img src="/api/files/{key}" alt="" draggable="false" class="h-7 w-7 rounded border border-neutral-200 object-cover dark:border-neutral-700" />
				{/each}
				{#if images.length > 3}<span class="self-center">+{images.length - 3}</span>{/if}
			</span>
		{:else}
			<span class="truncate">{when}</span>
		{/if}
	</div>
{/if}
