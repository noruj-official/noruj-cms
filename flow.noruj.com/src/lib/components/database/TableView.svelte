<script lang="ts">
	import { ChevronDown, GripVertical, MoreHorizontal, Plus, Settings2, Trash2, X } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { convertValue } from '#lib/db/convert.js';
	import { COLORS, type Property, type PropertyType, type View } from '#lib/db/types.js';
	import { isComputedType, valueToText } from '#lib/db/values.js';
	import ConfirmDialog from '../page/ConfirmDialog.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import CalcFooter from './CalcFooter.svelte';
	import Cell from './cells/Cell.svelte';
	import PropertiesMenu from './PropertiesMenu.svelte';
	import PropertyMenu from './PropertyMenu.svelte';
	import { PROPERTY_LABEL } from './schema-ops.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	const PAGE_SIZE = 200;

	let panel = $state<{ kind: 'add' } | { kind: 'options'; propId: string } | null>(null);
	let newName = $state('');
	let newType = $state<Exclude<PropertyType, 'title'>>('text');
	let deleting = $state<Property | null>(null);
	let openPropMenu = $state<string | null>(null);
	let propBtnEls = $state<Record<string, HTMLButtonElement | null>>({});
	let selected = $state<Set<string>>(new Set());
	let renderLimit = $state(PAGE_SIZE);
	let resizing = $state<{ propId: string; width: number } | null>(null);
	let tbodyEl = $state<HTMLTableSectionElement>();
	let bulkProp = $state('');
	let bulkValue = $state('');
	let hint = $state<string | null>(null);
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	let dragId = $state<string | null>(null);
	let dropAt = $state<{ id: string; where: 'before' | 'after' } | null>(null);
	/** What a text field held when it got focus: Escape puts it back. */
	const startValue = new WeakMap<Element, string>();

	const readonly = $derived(store.readOnly);
	const columns = $derived(store.visibleProperties);
	const visibleRows = $derived(store.visibleRows);
	const renderedRows = $derived(visibleRows.slice(0, renderLimit));
	const optionsProp = $derived(panel?.kind === 'options' ? store.propertyById(panel.propId) : undefined);
	const wrapSet = $derived(new Set(view.wrap ?? []));
	const selectedCount = $derived(selected.size);
	const allRenderedSelected = $derived(renderedRows.length > 0 && renderedRows.every((r) => selected.has(r.id)));
	const someRenderedSelected = $derived(renderedRows.some((r) => selected.has(r.id)) && !allRenderedSelected);
	const sorted = $derived((view.sorts?.length ?? 0) > 0);
	const BULK_TYPES: PropertyType[] = ['text', 'number', 'select', 'multi_select', 'date', 'checkbox', 'url'];
	const bulkProperties = $derived(store.properties.filter((p) => BULK_TYPES.includes(p.type)));
	const bulkProperty = $derived(store.propertyById(bulkProp));

	const bulkInput =
		'rounded border border-border bg-surface px-1.5 py-1 text-xs text-text focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none';

	const newTypes: Exclude<PropertyType, 'title'>[] = [
		'text',
		'number',
		'select',
		'multi_select',
		'date',
		'checkbox',
		'url',
		'checklist',
		'created_time',
		'last_edited_time',
		'relation',
		'media'
	];

	function colWidth(p: Property): number {
		if (resizing?.propId === p.id) return resizing.width;
		return view.widths?.[p.id] ?? (p.type === 'title' ? 260 : 180);
	}

	function startResize(e: PointerEvent, p: Property) {
		if (readonly) return;
		e.preventDefault();
		const startX = e.clientX;
		const startW = colWidth(p);
		const onMove = (ev: PointerEvent) => {
			resizing = { propId: p.id, width: Math.max(60, Math.min(800, Math.round(startW + (ev.clientX - startX)))) };
		};
		const onUp = () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			if (resizing) {
				const w = resizing.width;
				resizing = null;
				store.updateView({ widths: { ...(view.widths ?? {}), [p.id]: w } });
			}
		};
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
	}

	function addProperty() {
		const created = store.addProperty({ name: newName, type: newType });
		if (!created) return;
		newName = '';
		panel = created.options ? { kind: 'options', propId: created.id } : null;
	}

	function confirmDelete() {
		if (deleting) store.removeProperty(deleting.id);
		deleting = null;
	}

	function rename(p: Property, el: HTMLInputElement) {
		const name = el.value.trim();
		if (name === p.name) return void (el.value = p.name);
		if (!store.updateProperty(p.id, { name })) el.value = p.name;
	}

	function toggleSelect(id: string) {
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		selected = next;
	}

	function toggleSelectAll() {
		if (allRenderedSelected) {
			selected = new Set();
		} else {
			selected = new Set(renderedRows.map((r) => r.id));
		}
	}

	function bulkDelete() {
		const ids = [...selected];
		if (ids.length === 0) return;
		store.deleteRows(ids);
		selected = new Set();
	}

	/** The value the bulk editor holds, as the cell value of the chosen property (empty = clear the cell). */
	function bulkCellValue(p: Property): string | number | boolean | string[] | null {
		const text = String(bulkValue ?? ''); // a number input binds a number, not a string
		const v = text.trim();
		switch (p.type) {
			case 'number':
				return v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
			case 'checkbox':
				return text === 'true' ? true : null;
			case 'multi_select':
				return v === '' ? null : [v];
			default:
				return v === '' ? null : text;
		}
	}

	function bulkApply() {
		const p = bulkProperty;
		if (!p || selected.size === 0) return;
		const value = bulkCellValue(p);
		store.transaction(() => {
			for (const id of selected) store.setCell(id, p.id, value);
		});
	}

	function showHint(text: string) {
		hint = text;
		clearTimeout(hintTimer);
		hintTimer = setTimeout(() => (hint = null), 6000);
	}

	// ---- moving rows (drag handle, Alt+Arrow). The order is the one the database keeps, so a sorted view cannot be reordered by hand.
	const SORTED_HINT = 'This view is sorted, so rows cannot be moved by hand. Remove the sort to reorder rows.';

	function moveBy(rowId: string, delta: -1 | 1): boolean {
		if (readonly) return false;
		if (sorted) {
			showHint(SORTED_HINT);
			return false;
		}
		const i = visibleRows.findIndex((r) => r.id === rowId);
		const neighbour = visibleRows[i + delta];
		if (i < 0 || !neighbour) return false;
		return store.moveRow(rowId, delta === -1 ? { before: neighbour.id } : { after: neighbour.id });
	}

	function onDragOver(e: DragEvent, rowId: string) {
		if (!dragId || dragId === rowId) return;
		e.preventDefault();
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		dropAt = { id: rowId, where: e.clientY < box.top + box.height / 2 ? 'before' : 'after' };
	}

	function onDrop(e: DragEvent, rowId: string) {
		const moving = dragId;
		const at = dropAt;
		dragId = null;
		dropAt = null;
		if (!moving || moving === rowId || !at) return;
		e.preventDefault();
		store.moveRow(moving, at.where === 'before' ? { before: rowId } : { after: rowId });
	}

	// ---- keyboard, copy and paste
	const isTextField = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement =>
		el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && ['text', 'url', 'number', 'search'].includes(el.type));

	/** The row and property of the cell an event came from (null outside the body cells). */
	function locate(el: EventTarget | null) {
		const target = el instanceof Element ? el : null;
		const td = target?.closest('td');
		const tr = td?.closest('tr');
		const rowId = tr?.getAttribute('data-row-id');
		const propId = td?.getAttribute('data-prop-id');
		return td && tr && rowId && propId ? { td, tr, rowId, propId } : null;
	}

	function focusAt(tr: Element | null | undefined, col: number, within: 'input, select, button, a, textarea' = 'input, select, button, a, textarea') {
		const cell = tr?.children[col] as HTMLElement | undefined;
		const el = cell?.querySelector<HTMLElement>(within);
		el?.focus();
		return !!el;
	}

	function onGridFocusIn(e: FocusEvent) {
		if (isTextField(e.target)) startValue.set(e.target, e.target.value);
	}

	function onGridKeydown(e: KeyboardEvent) {
		if (!tbodyEl || e.isComposing) return;
		const target = e.target as HTMLElement | null;
		if (!target) return;
		// Don't hijack keys inside open popovers/menus or <select> Up/Down
		if (target.closest('[role="dialog"], [role="menu"]')) return;
		const cell = locate(target);

		if (e.key === 'Escape' && cell && isTextField(target)) {
			// Put back what the field held when it was focused (nothing is saved), then leave it.
			target.value = startValue.get(target) ?? target.value;
			target.blur();
			return;
		}
		if (e.key === 'Enter' && cell && isTextField(target) && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
			// Like a spreadsheet: Enter commits and goes to the cell below (Shift+Enter is a line break in long text).
			e.preventDefault();
			const colIdx = [...cell.tr.children].indexOf(cell.td);
			const next = cell.tr.nextElementSibling;
			if (!next || !focusAt(next, colIdx)) target.blur();
			return;
		}
		if ((e.key === 'Delete' || e.key === 'Backspace') && cell && !readonly && !isTextField(target) && !(target instanceof HTMLButtonElement && target.getAttribute('data-testid') === 'open-row')) {
			if (
				((target instanceof HTMLInputElement && target.type === 'checkbox') ||
					(target instanceof HTMLButtonElement && target.getAttribute('role') === 'checkbox')) &&
				target.getAttribute('data-testid') === 'row-select'
			) {
				return;
			}
			e.preventDefault();
			store.setCell(cell.rowId, cell.propId, null);
			return;
		}
		if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && cell) {
			e.preventDefault();
			const colIdx = [...cell.tr.children].indexOf(cell.td);
			if (moveBy(cell.rowId, e.key === 'ArrowUp' ? -1 : 1)) {
				const id = cell.rowId;
				void tick().then(() => focusAt(tbodyEl?.querySelector(`tr[data-row-id="${id}"]`), colIdx)); // a moved row may lose focus
			}
			return;
		}

		if (target instanceof HTMLSelectElement && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

		const td = target.closest('td');
		const tr = td?.closest('tr');
		if (!td || !tr) return;

		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			if (isTextField(target) && target.type !== 'number') {
				const atStart = target.selectionStart === 0 && target.selectionEnd === 0;
				const atEnd = target.selectionStart === target.value.length && target.selectionEnd === target.value.length;
				if ((e.key === 'ArrowLeft' && !atStart) || (e.key === 'ArrowRight' && !atEnd)) return;
			}
			const cells = [...tr.children] as HTMLElement[];
			const colIdx = cells.indexOf(td);
			const nextTd = cells[colIdx + (e.key === 'ArrowRight' ? 1 : -1)];
			const focusable = nextTd?.querySelector<HTMLElement>('input, select, button, a, textarea');
			if (focusable) {
				e.preventDefault();
				focusable.focus();
			}
			return;
		}

		// Up / Down: inside a multi-line text only from its first / last line
		if (target instanceof HTMLTextAreaElement) {
			const before = target.value.slice(0, target.selectionStart);
			const after = target.value.slice(target.selectionEnd);
			if ((e.key === 'ArrowUp' && before.includes('\n')) || (e.key === 'ArrowDown' && after.includes('\n'))) return;
		}
		const rows = [...tbodyEl.querySelectorAll<HTMLTableRowElement>('tr[data-testid="row"]')];
		const rowIdx = rows.indexOf(tr);
		if (rowIdx < 0) return;
		const colIdx = [...tr.children].indexOf(td);
		const nextRow = rows[rowIdx + (e.key === 'ArrowDown' ? 1 : -1)];
		const nextTd = nextRow?.children[colIdx] as HTMLElement | undefined;
		const focusable = nextTd?.querySelector<HTMLElement>('input, select, button, textarea');
		if (focusable) {
			e.preventDefault();
			focusable.focus();
		}
	}

	/** Ctrl+C on a cell that is not a text field copies the cell as text (text fields copy their selection as usual). */
	function onGridCopy(e: ClipboardEvent) {
		const cell = locate(e.target);
		if (!cell || isTextField(e.target)) return;
		const prop = store.propertyById(cell.propId);
		const row = store.rowById(cell.rowId);
		if (!prop || !row) return;
		const text = isComputedType(prop.type) ? '' : valueToText(prop, row.props[prop.id], { checklistMarks: true });
		e.clipboardData?.setData('text/plain', text);
		e.preventDefault();
	}

	const TEXT_SOURCE: Property = { id: '_paste', name: 'Pasted text', type: 'text' };

	/**
	 * Tab-separated text (rows by line, columns by tab: what a spreadsheet copies) fills the grid from the focused cell, one undo
	 * step. Values are read like typed text: option names pick options, "true" ticks a box, dates are parsed. Text without a tab
	 * pasted into a text field is a plain paste.
	 */
	function onGridPaste(e: ClipboardEvent) {
		if (readonly) return;
		const cell = locate(e.target);
		const text = e.clipboardData?.getData('text/plain') ?? '';
		if (!cell || text === '') return;
		const inField = isTextField(e.target);
		if (inField && !text.includes('\t')) return;
		e.preventDefault();
		const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
		const r0 = visibleRows.findIndex((r) => r.id === cell.rowId);
		const c0 = columns.findIndex((p) => p.id === cell.propId);
		if (r0 < 0 || c0 < 0) return;
		store.transaction(() => {
			lines.forEach((cells, i) => {
				const row = visibleRows[r0 + i];
				if (!row) return; // pasting never adds rows
				cells.forEach((raw, j) => {
					const prop = columns[c0 + j];
					if (!prop || isComputedType(prop.type) || prop.type === 'media' || prop.type === 'relation' || prop.type === 'checklist') return;
					const converted = prop.type === 'title' || prop.type === 'text' || prop.type === 'url' ? raw.trim() : convertValue(TEXT_SOURCE, prop, raw.trim());
					store.setCell(row.id, prop.id, converted === '' ? null : converted);
				});
			});
		});
	}

	const rowMenuItem =
		'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-text outline-none data-[highlighted]:bg-surface-alt max-sm:min-h-10';
</script>

{#if selectedCount > 0 && !readonly}
	<div
		class="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-alt px-3 py-1.5 text-xs"
		data-testid="db-bulk-bar"
	>
		<span class="font-medium text-text">{selectedCount} selected</span>
		<button
			type="button"
			class="rounded bg-red-600 px-2 py-1 text-white hover:bg-red-700"
			onclick={bulkDelete}
			data-testid="db-bulk-delete"
		>
			Delete selected
		</button>
		<button
			type="button"
			class="rounded px-2 py-1 text-muted hover:bg-surface hover:text-text"
			onclick={() => (selected = new Set())}
		>
			Clear
		</button>
		<span class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Set a property on the selected rows">
			<div class="w-40 shrink-0">
				<Select
					value={bulkProp}
					options={[{ value: '', label: 'Set property…' }, ...bulkProperties.map((p) => ({ value: p.id, label: p.name }))]}
					ariaLabel="Property to set"
					size="sm"
					testId="db-bulk-prop"
					onValueChange={(next) => {
						bulkProp = next;
						bulkValue = '';
					}}
				/>
			</div>
			{#if bulkProperty}
				{#if bulkProperty.type === 'select' || bulkProperty.type === 'multi_select'}
					<div class="w-36 shrink-0">
						<Select
							value={bulkValue}
							options={[{ value: '', label: '(empty)' }, ...(bulkProperty.options ?? []).map((o) => ({ value: o.id, label: o.name }))]}
							ariaLabel="Value"
							size="sm"
							testId="db-bulk-value"
							onValueChange={(next) => (bulkValue = next)}
						/>
					</div>
				{:else if bulkProperty.type === 'checkbox'}
					<div class="w-32 shrink-0">
						<Select
							value={bulkValue}
							options={[{ value: '', label: 'Unchecked' }, { value: 'true', label: 'Checked' }]}
							ariaLabel="Value"
							size="sm"
							testId="db-bulk-value"
							onValueChange={(next) => (bulkValue = next)}
						/>
					</div>
				{:else}
					<input
						class={bulkInput}
						type={bulkProperty.type === 'number' ? 'number' : bulkProperty.type === 'date' ? 'date' : 'text'}
						bind:value={bulkValue}
						aria-label="Value"
						data-testid="db-bulk-value"
					/>
				{/if}
				<button type="button" class="rounded bg-text px-2 py-1 text-surface hover:opacity-90" onclick={bulkApply} data-testid="db-bulk-apply">
					Apply to {selectedCount}
				</button>
			{/if}
		</span>
	</div>
{/if}

{#if hint}
	<p class="mb-2 rounded-md bg-accent-soft/60 px-3 py-1.5 text-xs text-text" role="status" data-testid="db-move-hint">{hint}</p>
{/if}

<div class="overflow-x-auto rounded-lg border border-border bg-surface" data-testid="table-view" data-view={view.id}>
	<table class="w-full min-w-[40rem] border-collapse text-sm" role="grid" onkeydown={onGridKeydown} onfocusin={onGridFocusIn} oncopy={onGridCopy} onpaste={onGridPaste}>
		<thead class="bg-surface-alt">
			<tr>
				{#if !readonly}
					<th class="w-8 border-b border-border px-2 py-1 text-center">
						<div class="flex items-center justify-center">
							<Checkbox
								checked={allRenderedSelected}
								indeterminate={someRenderedSelected}
								aria-label="Select all rows"
								onCheckedChange={toggleSelectAll}
								data-testid="row-select-all"
							/>
						</div>
					</th>
				{/if}
				{#each columns as p (p.id)}
					{const w = $derived(colWidth(p))}
					{const frozen = $derived(!!view.freeze && p.type === 'title')}
					<th
						scope="col"
						style="width: {w}px; min-width: {w}px;"
						class="group/th relative border-b border-border px-1 py-1 text-left font-medium text-text {frozen
							? 'sticky left-0 z-10 bg-surface-alt'
							: ''}"
						data-prop-menu-wrap
					>
						<div class="flex items-center gap-0.5 pr-1">
							<input
								class="w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs font-medium text-muted hover:bg-surface focus:border-accent focus:bg-surface focus:text-text focus:ring-1 focus:ring-accent focus:outline-none"
								value={p.name}
								{readonly}
								aria-label="Property name"
								onchange={(e) => rename(p, e.currentTarget)}
							/>
							{#if !readonly}
								<button
									bind:this={propBtnEls[p.id]}
									type="button"
									class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted opacity-60 transition-opacity hover:bg-surface hover:text-text focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none aria-expanded:opacity-100 group-hover/th:opacity-100 max-sm:opacity-100"
									aria-label="Property settings for {p.name}"
									aria-expanded={openPropMenu === p.id}
									onclick={() => (openPropMenu = openPropMenu === p.id ? null : p.id)}
									data-testid="db-prop-menu-btn-{p.id}"
								>
									<ChevronDown size={13} aria-hidden="true" />
								</button>
								{#if p.type === 'select' || p.type === 'multi_select'}
									<button
										type="button"
										class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted opacity-0 transition-opacity hover:bg-surface hover:text-text focus-within:opacity-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none group-hover/th:opacity-100 max-sm:opacity-100"
										title="Edit options"
										aria-label="Edit options for {p.name}"
										onclick={() => (panel = { kind: 'options', propId: p.id })}
									>
										<Settings2 size={12} aria-hidden="true" />
									</button>
								{/if}
								{#if p.type !== 'title'}
									<button
										type="button"
										class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted opacity-0 transition-opacity hover:bg-surface hover:text-red-600 focus-within:opacity-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none group-hover/th:opacity-100 max-sm:opacity-100"
										title="Delete property"
										aria-label="Delete property {p.name}"
										onclick={() => (deleting = p)}
									>
										<X size={12} aria-hidden="true" />
									</button>
								{/if}
							{/if}
						</div>

						{#if !readonly}
							<PropertyMenu
								{store}
								property={p}
								open={openPropMenu === p.id}
								anchor={propBtnEls[p.id] ?? null}
								onOpenChange={(next) => (openPropMenu = next ? p.id : openPropMenu === p.id ? null : openPropMenu)}
								onclose={() => (openPropMenu = null)}
							/>
						{/if}

						{#if !readonly}
							<div
								role="separator"
								aria-orientation="vertical"
								aria-label="Resize {p.name}"
								class="absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-accent/40"
								onpointerdown={(e) => startResize(e, p)}
								data-testid="db-col-resize-{p.id}"
							></div>
						{/if}
					</th>
				{/each}
				<th class="w-24 border-b border-border"></th>
			</tr>
		</thead>
		<tbody bind:this={tbodyEl}>
			{#each renderedRows as row (row.id)}
				<tr
					class="group border-b border-border transition-colors last:border-0 {selected.has(row.id) ? 'bg-accent-soft/50' : 'hover:bg-surface-alt/60'} {dragId === row.id ? 'opacity-50' : ''} {dropAt?.id === row.id ? (dropAt.where === 'before' ? 'shadow-[inset_0_2px_0_0_var(--color-accent)]' : 'shadow-[inset_0_-2px_0_0_var(--color-accent)]') : ''}"
					data-testid="row"
					data-row-id={row.id}
					ondragover={(e) => onDragOver(e, row.id)}
					ondrop={(e) => onDrop(e, row.id)}
				>
					{#if !readonly}
						<td class="px-2 text-center align-middle">
							<div class="flex items-center justify-center">
								<Checkbox
									checked={selected.has(row.id)}
									aria-label="Select row"
									onCheckedChange={() => toggleSelect(row.id)}
									data-testid="row-select"
								/>
							</div>
						</td>
					{/if}
					{#each columns as p (p.id)}
						{const w = $derived(colWidth(p))}
						{const frozen = $derived(!!view.freeze && p.type === 'title')}
						{const wrapped = $derived(wrapSet.has(p.id))}
						<td
							style="width: {w}px; max-width: {w}px;"
							data-prop-id={p.id}
							class="px-0.5 py-0.5 align-middle {wrapped ? 'whitespace-normal break-words' : ''} {frozen
								? `sticky left-0 z-10 ${selected.has(row.id) ? 'bg-accent-soft/50' : 'bg-surface group-hover:bg-surface-alt/60'}`
								: ''}"
						>
							{#if p.type === 'title' && row.issue_key}
								<div class="flex min-w-0 items-center gap-1 pl-1">
									<span class="shrink-0 rounded bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted" data-testid="row-issue-key">
										{row.issue_key}
									</span>
									<div class="min-w-0 flex-1">
										<Cell {store} property={p} {row} variant="grid" wrap={wrapped} />
									</div>
								</div>
							{:else}
								<Cell {store} property={p} {row} variant="grid" wrap={wrapped} />
							{/if}
						</td>
					{/each}
					<td class="px-1 text-center align-middle">
						<div class="relative flex items-center justify-center gap-0.5" data-row-menu-wrap>
							{#if !readonly}
								<button
									type="button"
									class="inline-flex h-6 w-6 cursor-grab items-center justify-center rounded text-muted opacity-0 transition-opacity hover:bg-surface-alt hover:text-text focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 max-sm:min-h-10 max-sm:min-w-8 max-sm:opacity-100"
									aria-label="Drag to move row (Alt+Up / Alt+Down)"
									title="Drag to move row (Alt+Up / Alt+Down)"
									draggable={!sorted}
									ondragstart={(e) => {
										dragId = row.id;
										e.dataTransfer?.setData('text/plain', row.id);
										if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
									}}
									ondragend={() => {
										dragId = null;
										dropAt = null;
									}}
									onclick={() => {
										if (sorted) showHint(SORTED_HINT);
									}}
									data-testid="row-drag"
								>
									<GripVertical size={13} aria-hidden="true" />
								</button>
							{/if}
							<button
								type="button"
								class="rounded px-1.5 py-0.5 text-xs text-muted hover:bg-surface-alt hover:text-text max-sm:min-h-10"
								aria-label="Open row"
								onclick={() => store.openRow(row.id)}
								data-testid="open-row"
							>
								Open
							</button>
							{#if !readonly}
								<DropdownMenu.Root>
									<DropdownMenu.Trigger
										type="button"
										class="inline-flex h-6 w-6 items-center justify-center rounded text-muted opacity-0 transition-opacity hover:bg-surface-alt hover:text-text focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-expanded:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 max-sm:min-h-10 max-sm:min-w-8 max-sm:opacity-100"
										aria-label="Row actions"
										data-testid="row-menu-btn"
									>
										<MoreHorizontal size={14} aria-hidden="true" />
									</DropdownMenu.Trigger>
									<DropdownMenu.Portal>
										<DropdownMenu.Content forceMount side="bottom" align="end" sideOffset={4} collisionPadding={12}>
											{#snippet child({ wrapperProps, props, open: isOpen })}
												{#if isOpen}
													<div {...wrapperProps}>
														<div
															{...props}
															transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
															class="z-50 w-44 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 text-text shadow-lg outline-none"
															data-testid="row-menu"
														>
															<DropdownMenu.Item class={rowMenuItem} onSelect={() => store.openRow(row.id)}>
																Open details
															</DropdownMenu.Item>
															<DropdownMenu.Item class={rowMenuItem} onSelect={() => store.insertRow({ before: row.id })}>
																Insert above
															</DropdownMenu.Item>
															<DropdownMenu.Item class={rowMenuItem} onSelect={() => store.insertRow({ after: row.id })}>
																Insert below
															</DropdownMenu.Item>
															<DropdownMenu.Item class={rowMenuItem} onSelect={() => void store.duplicateRow(row.id)}>
																Duplicate
															</DropdownMenu.Item>
															<DropdownMenu.Separator class="my-1 border-t border-border" />
															<DropdownMenu.Item
																class="{rowMenuItem} text-red-700 dark:text-red-300"
																onSelect={() => store.deleteRows([row.id])}
																data-agent-confirm="Delete this row?"
															>
																Delete
															</DropdownMenu.Item>
														</div>
													</div>
												{/if}
											{/snippet}
										</DropdownMenu.Content>
									</DropdownMenu.Portal>
								</DropdownMenu.Root>
								<button
									type="button"
									class="inline-flex h-6 w-6 items-center justify-center rounded text-muted opacity-0 transition-opacity hover:bg-surface-alt hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 max-sm:min-h-10 max-sm:min-w-8 max-sm:opacity-100"
									aria-label="Delete row"
									onclick={() => store.deleteRows([row.id])}
									data-testid="delete-row"
									data-agent-confirm="Delete this row?"
								>
									<Trash2 size={13} aria-hidden="true" />
								</button>
							{/if}
						</div>
					</td>
				</tr>
			{:else}
				<tr><td colspan={columns.length + (readonly ? 1 : 2)} class="px-4 py-6 text-center text-muted">{store.rows.length === 0 ? 'No rows yet.' : 'No rows match this view.'}</td></tr>
			{/each}
		</tbody>
		{#if store.showCalc || Object.keys(view.calc ?? {}).length > 0}
			<tfoot>
				<tr class="border-t border-border bg-surface-alt/70" data-testid="db-calc-row">
					{#if !readonly}<td></td>{/if}
					{#each columns as p (p.id)}
						<td class="px-0.5 py-0.5 align-middle"><CalcFooter {store} {view} property={p} /></td>
					{/each}
					<td></td>
				</tr>
			</tfoot>
		{/if}
	</table>
</div>

{#if visibleRows.length > renderedRows.length}
	<div class="mt-2 flex items-center justify-between text-xs text-muted">
		<span>Showing {renderedRows.length} of {visibleRows.length} rows</span>
		<button
			type="button"
			class="rounded-md border border-border bg-surface px-2.5 py-1 text-text hover:bg-surface-alt"
			onclick={() => (renderLimit += PAGE_SIZE)}
			data-testid="db-show-more"
		>
			Show more ({Math.min(PAGE_SIZE, visibleRows.length - renderedRows.length)} more)
		</button>
	</div>
{/if}

{#if !readonly}
	<div class="mt-2 flex items-center gap-2">
		<button type="button" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text max-sm:min-h-10" onclick={() => store.addRow()} data-testid="add-row"><Plus size={14} aria-hidden="true" />New row</button>
		<button type="button" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text max-sm:min-h-10" onclick={() => (panel = panel?.kind === 'add' ? null : { kind: 'add' })} data-testid="add-property"><Plus size={14} aria-hidden="true" />Property</button>
	</div>
{/if}

{#if panel?.kind === 'add' && !readonly}
	<form class="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3" onsubmit={(e) => { e.preventDefault(); addProperty(); }} data-testid="add-property-form">
		<label class="text-xs text-muted">Name<input class="mt-1 block rounded-md border border-border bg-surface px-2 py-1 text-sm text-text focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none" bind:value={newName} placeholder="e.g. Priority" required maxlength="100" data-testid="new-property-name" /></label>
		<div class="text-xs text-muted">
			<span class="block">Type</span>
			<div class="mt-1 w-40">
				<Select
					value={newType}
					options={newTypes.map((t) => ({ value: t, label: PROPERTY_LABEL[t] ?? t.replace('_', ' ') }))}
					ariaLabel="New property type"
					size="sm"
					testId="new-property-type"
					onValueChange={(next) => (newType = next as Exclude<PropertyType, 'title'>)}
				/>
			</div>
		</div>
		<button type="submit" class="cursor-pointer rounded-md bg-text px-3 py-1.5 text-sm text-surface hover:opacity-90" data-testid="create-property">Add</button>
		<button type="button" class="cursor-pointer px-2 py-1.5 text-sm text-muted hover:text-text" onclick={() => (panel = null)}>Cancel</button>
	</form>
{:else if panel?.kind === 'options' && !readonly}
	{#if optionsProp}
		{const p = $derived(optionsProp)}
		<div class="mt-3 rounded-lg border border-border bg-surface p-3" data-testid="options-editor">
			<div class="mb-2 flex items-center justify-between text-sm font-medium text-text">Options for “{p.name}”<button type="button" class="cursor-pointer text-muted hover:text-text" onclick={() => (panel = null)}>Done</button></div>
			<ul class="space-y-1">
				{#each p.options ?? [] as o (o.id)}
					<li class="flex items-center gap-2">
						<div class="w-24 shrink-0">
							<Select
								value={o.color}
								options={COLORS.map((c) => ({ value: c, label: c }))}
								ariaLabel="Color"
								size="sm"
								onValueChange={(next) => store.updateOption(p.id, o.id, { color: COLORS.find((c) => c === next) })}
							/>
						</div>
						<input class="flex-1 rounded-md border border-border bg-surface px-2 py-1 text-sm text-text focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none" value={o.name} onchange={(e) => { if (!store.updateOption(p.id, o.id, { name: e.currentTarget.value })) e.currentTarget.value = o.name; }} aria-label="Option name" maxlength="60" />
						<button type="button" class="inline-flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-surface-alt hover:text-red-600" aria-label="Remove option" onclick={() => store.removeOption(p.id, o.id)}><X size={13} aria-hidden="true" /></button>
					</li>
				{/each}
			</ul>
			<button type="button" class="mt-2 inline-flex items-center gap-1 text-sm text-muted underline hover:text-text" onclick={() => store.addOption(p.id)} data-testid="add-option"><Plus size={14} aria-hidden="true" />Add option</button>
		</div>
	{/if}
{/if}

{#if deleting}
	<ConfirmDialog
		title="Delete the “{deleting.name}” property?"
		message="Its values are erased from every row. This cannot be undone."
		confirmLabel="Delete property"
		danger
		onconfirm={confirmDelete}
		oncancel={() => (deleting = null)}
	/>
{/if}
