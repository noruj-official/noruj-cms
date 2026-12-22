<script lang="ts">
	// The board layout: one column per group of the grouped property (select / multi-select option, checkbox state or date
	// bucket) with the rows as cards. The view (groupOrder, groupHidden, hideEmptyGroups, cardProps, cover, cardSize) decides
	// what is shown; the store does every change, so each one is saved, undoable and refused when the database is read-only.
	//
	// Pointer (mouse, pen, touch via the grip): drag a card inside / between columns, drag a column header to reorder.
	// Keyboard, with the focus on a card or a column: arrows move between them, "," and "." send a card to the previous / next
	// column, Enter opens it, "n" adds a card, Delete removes it (Ctrl+Z brings it back). Every column menu has Move left / right.
	import { tick } from 'svelte';
	import { groupProperty, groupRows, NONE_KEY, valueAfterMove, type Group } from '#lib/db/group.js';
	import type { Color, RowSummary, View } from '#lib/db/types.js';
	import ConfirmDialog from '../page/ConfirmDialog.svelte';
	import Column from './board/Column.svelte';
	import { BoardDnd } from './board/dnd.svelte.js';
	import HiddenColumns from './board/HiddenColumns.svelte';
	import {
		cardSlot,
		columnAt,
		focusAfterRemoval,
		isNoopDrop,
		navigate,
		normalizeGroupOrder,
		reorderToIndex,
		shiftKey,
		sizeOf,
		type NavDir
	} from './board/helpers.js';
	import { localToday, newRowDefaultsOf } from './query-adapter.js';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, view }: { store: DatabaseStore; view: View } = $props();

	let boardEl = $state<HTMLElement>();
	let renamingKey = $state<string | null>(null);
	let deleting = $state<Group<RowSummary> | null>(null);
	/** Spoken by screen readers after a move that has no other visible sign (the live region below). */
	let note = $state('');

	const readonly = $derived(store.readOnly);
	const effectiveView = $derived.by(() => {
		if (view.groupBy) return view;
		const fallback = store.properties.find((p) => p.type === 'select' || p.type === 'multi_select' || p.type === 'checkbox' || p.type === 'date');
		return fallback ? { ...view, groupBy: fallback.id } : view;
	});
	const groupProp = $derived(groupProperty(effectiveView, store.schema));
	/** The cell the grouping reads can be written (not created / last-edited time): cards can change column and be created in one. */
	const canMoveGroup = $derived(
		!!groupProp && (groupProp.type === 'select' || groupProp.type === 'multi_select' || groupProp.type === 'checkbox' || groupProp.type === 'date')
	);
	/** Columns are the options of a select / multi-select: they can be renamed, recoloured and deleted. */
	const optionGrouped = $derived(groupProp?.type === 'select' || groupProp?.type === 'multi_select');
	const groups = $derived(
		groupProp ? groupRows(store.visibleRows, effectiveView, store.schema, { today: localToday(), firstDay: view.firstDay }, { includeHidden: true }) : []
	);
	const columns = $derived(groups.filter((g) => !g.hidden));
	const hiddenByUser = $derived(groups.filter((g) => g.hidden && (view.groupHidden ?? []).includes(g.key)));
	const allKeys = $derived(groups.map((g) => g.key));
	const visibleKeys = $derived(columns.map((g) => g.key));
	const columnChoices = $derived(columns.map((c) => ({ key: c.key, label: c.label })));
	const cardProps = $derived.by(() => {
		const ids = view.cardProps ?? store.visibleProperties.filter((p) => p.type !== 'title' && p.id !== groupProp?.id).slice(0, 3).map((p) => p.id);
		return ids.map((id) => store.propertyById(id)).filter((p): p is NonNullable<typeof p> => !!p && p.type !== 'title');
	});
	const size = $derived(sizeOf(view.cardSize));
	const dnd = new BoardDnd({
		root: () => boardEl,
		enabled: () => !store.readOnly,
		crossColumns: () => canMoveGroup,
		dropCard: (rowId, fromKey, toKey, index) => dropCard(rowId, fromKey, toKey, index),
		dropColumn: (key, index) => dropColumn(key, index)
	});
	$effect(() => () => dnd.destroy());
	const drag = $derived(dnd.drag);


	// ------------------------------------------------------------------------------------------------ small helpers
	const esc = (s: string) => CSS.escape(s);
	const columnEl = (key: string) => boardEl?.querySelector<HTMLElement>(`[data-col-key="${esc(key)}"]`) ?? null;
	const cardEl = (key: string, id: string) => columnEl(key)?.querySelector<HTMLElement>(`[data-row-id="${esc(id)}"]`) ?? null;
	const labelOf = (key: string) => groups.find((g) => g.key === key)?.label ?? key;

	async function focusCard(key: string, id: string) {
		await tick();
		(cardEl(key, id) ?? columnEl(key))?.focus();
	}
	async function focusColumn(key: string) {
		await tick();
		columnEl(key)?.focus();
	}
	async function focusMenuButton(key: string) {
		await tick();
		await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
		columnEl(key)?.querySelector<HTMLElement>('[data-testid="column-menu-btn"]')?.focus();
	}

	// ------------------------------------------------------------------------------------------------ columns
	function saveOrder(next: string[]) {
		store.updateView({ groupOrder: normalizeGroupOrder(next) }, view.id);
	}
	function shiftColumn(key: string, dir: -1 | 1) {
		if (readonly) return;
		const next = shiftKey(allKeys, visibleKeys, key, dir);
		if (!next) return;
		saveOrder(next);
		note = `Moved column ${labelOf(key)} ${dir < 0 ? 'left' : 'right'}.`;
		void focusMenuButton(key);
	}
	function dropColumn(key: string, index: number) {
		if (readonly) return;
		const next = reorderToIndex(allKeys, visibleKeys, key, index);
		if (!next) return;
		saveOrder(next);
		note = `Moved column ${labelOf(key)}.`;
	}

	function hideColumn(key: string) {
		if (readonly) return;
		const label = labelOf(key);
		const at = visibleKeys.indexOf(key);
		store.updateView({ groupHidden: [...new Set([...(view.groupHidden ?? []), key])] }, view.id);
		note = `Column ${label} hidden.`;
		const neighbour = visibleKeys[at + 1] ?? visibleKeys[at - 1];
		if (neighbour) void focusColumn(neighbour);
	}
	function showColumn(key: string) {
		if (readonly) return;
		const next = (view.groupHidden ?? []).filter((k) => k !== key);
		store.updateView({ groupHidden: next.length > 0 ? next : undefined }, view.id);
		note = `Column ${labelOf(key)} shown.`;
	}

	function startRename(key: string) {
		if (readonly || !optionGrouped || key === NONE_KEY) return;
		renamingKey = key;
	}
	function finishRename(key: string, name: string | null, refocus: boolean) {
		if (renamingKey !== key) return; // already finished (Enter, then the field loses focus)
		renamingKey = null;
		const trimmed = name?.trim() ?? '';
		if (groupProp && trimmed !== '' && trimmed !== labelOf(key)) store.updateOption(groupProp.id, key, { name: trimmed });
		if (refocus) void focusMenuButton(key);
	}
	function recolor(key: string, color: Color) {
		if (readonly || !groupProp || key === NONE_KEY) return;
		store.updateOption(groupProp.id, key, { color });
	}

	async function askDeleteColumn(key: string) {
		const group = columns.find((c) => c.key === key);
		if (readonly || !optionGrouped || key === NONE_KEY || !group) return;
		await tick(); // let the menu hand focus back first, so the dialog returns it to the menu button
		deleting = group;
	}
	function confirmDeleteColumn() {
		const group = deleting;
		deleting = null;
		if (!group || !groupProp || readonly) return;
		store.removeOption(groupProp.id, group.key);
		note = `Column ${group.label} deleted. Its cards are in No value.`;
	}

	// ------------------------------------------------------------------------------------------------ cards
	/** Puts a card in another column: the grouped cell gets the target's value (a multi-select swaps only the source's option). */
	function moveToColumn(row: RowSummary, fromKey: string, toKey: string) {
		if (!groupProp || !canMoveGroup || readonly || fromKey === toKey) return;
		const res = valueAfterMove(effectiveView, store.schema, row.props[groupProp.id], fromKey, toKey, { today: localToday() });
		if (res) store.setCell(row.id, res.prop, res.value);
	}

	function dropCard(rowId: string, fromKey: string, toKey: string, index: number) {
		const row = store.rowById(rowId);
		const target = columns.find((c) => c.key === toKey);
		if (readonly || !row || !target) return;
		const ids = target.rows.map((r) => r.id);
		if (toKey === fromKey && isNoopDrop(ids, index, rowId)) return;
		const slot = cardSlot(ids, index, rowId);
		store.transaction(() => {
			if (toKey !== fromKey) moveToColumn(row, fromKey, toKey);
			if (slot) store.moveRow(rowId, slot);
		});
		note = toKey === fromKey ? `Card moved within ${target.label}.` : `Card moved to ${target.label}.`;
	}

	async function moveByKey(row: RowSummary, fromKey: string, delta: -1 | 1) {
		const to = columnAt(visibleKeys, fromKey, delta);
		if (!to || readonly || !canMoveGroup) return;
		store.transaction(() => moveToColumn(row, fromKey, to));
		note = `Card moved to ${labelOf(to)}.`;
		await focusCard(to, row.id);
	}

	async function addCard(key: string, where: 'top' | 'bottom') {
		const col = columns.find((c) => c.key === key);
		if (readonly || !canMoveGroup || !col) return;
		const first = col.rows[0];
		const row = store.addRow(newRowDefaultsOf(store.schema, effectiveView, key), where === 'top' && first ? { before: first.id } : { end: true });
		if (!row) return;
		await tick();
		cardEl(key, row.id)?.querySelector<HTMLInputElement>('input')?.focus();
	}

	async function removeCard(row: RowSummary, key: string) {
		if (readonly) return;
		const col = columns.find((c) => c.key === key);
		const next = col ? focusAfterRemoval(col.rows.map((r) => r.id), row.id) : null;
		if (!store.deleteRows([row.id])) return;
		note = 'Card deleted. Press Control Z to undo.';
		if (next) await focusCard(key, next);
		else await focusColumn(key);
	}

	function duplicateCard(row: RowSummary) {
		if (!readonly) void store.duplicateRow(row.id);
	}

	// ------------------------------------------------------------------------------------------------ keyboard
	const ARROWS: Record<string, NavDir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

	function onBoardKeydown(e: KeyboardEvent) {
		if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
		const t = e.target;
		if (!(t instanceof HTMLElement) || t.matches('input, textarea, select, [contenteditable]')) return;
		const colEl = t.closest<HTMLElement>('[data-col-key]');
		if (!colEl) return;
		const key = colEl.dataset.colKey!;
		const onCard = t.matches('[data-testid="card"]');
		const row = onCard ? store.rowById(t.dataset.rowId ?? '') : undefined;
		if (onCard && !row) return;

		const dir = ARROWS[e.key];
		if (dir && (onCard || t === colEl) && !e.shiftKey) {
			const to = navigate(columns.map((c) => ({ key: c.key, ids: c.rows.map((r) => r.id) })), { key, id: row?.id ?? null }, dir);
			if (!to) return;
			e.preventDefault();
			if (to.id === null) void focusColumn(to.key);
			else void focusCard(to.key, to.id);
		} else if (e.key === 'Enter' && row) {
			e.preventDefault();
			store.openRow(row.id);
		} else if ((e.key === ',' || e.key === '.' || e.key === '<' || e.key === '>') && row) {
			e.preventDefault();
			void moveByKey(row, key, e.key === ',' || e.key === '<' ? -1 : 1);
		} else if ((e.key === 'n' || e.key === 'N') && !e.shiftKey) {
			e.preventDefault();
			void addCard(key, 'bottom');
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && row) {
			e.preventDefault();
			void removeCard(row, key);
		}
	}
	const keys = (node: HTMLElement) => {
		node.addEventListener('keydown', onBoardKeydown);
		return () => node.removeEventListener('keydown', onBoardKeydown);
	};

	// ------------------------------------------------------------------------------------------------ drag feedback
	const cardDropIndex = (col: Group<RowSummary>): number | null => {
		const d = drag;
		if (d?.kind !== 'card' || d.overKey !== col.key) return null;
		if (d.fromKey === col.key && isNoopDrop(col.rows.map((r) => r.id), d.index, d.rowId)) return null;
		return d.index;
	};
	const columnDropIndex = $derived.by(() => {
		const d = drag;
		return d?.kind === 'column' && reorderToIndex(allKeys, visibleKeys, d.key, d.index) ? d.index : null;
	});
</script>

{#if !groupProp}
	<p class="rounded-lg border border-dashed border-border bg-surface-alt/50 p-6 text-center text-sm text-muted">
		Add a <strong>Select</strong>, <strong>Multi-select</strong>, <strong>Checkbox</strong> or <strong>Date</strong> property to group cards on the board.
	</p>
{:else}
	<div class="relative">
		<div
			bind:this={boardEl}
			{@attach keys}
			class="flex gap-3 overflow-x-auto px-2 pt-1 pb-4 {drag ? 'cursor-grabbing select-none' : ''}"
			role="group"
			aria-label="Board columns"
			data-testid="board-view"
			data-view={view.id}
		>
			{#each columns as col, i (col.key)}
				<Column
					{store}
					{col}
					columns={columnChoices}
					props={cardProps}
					{size}
					coverProp={view.cover}
					editable={!readonly}
					canMove={canMoveGroup && !readonly}
					canRename={!!optionGrouped}
					position={i}
					count={columns.length}
					renaming={renamingKey === col.key}
					{dnd}
					cardDropIndex={cardDropIndex(col)}
					columnDropBefore={columnDropIndex === i}
					columnDropAfter={columnDropIndex === columns.length && i === columns.length - 1}
					onstartrename={startRename}
					onrename={finishRename}
					oncolor={recolor}
					onhide={hideColumn}
					onshift={shiftColumn}
					ondeletecolumn={(key) => void askDeleteColumn(key)}
					onadd={(key, where) => void addCard(key, where)}
					onmove={moveToColumn}
					ondelete={(row, key) => void removeCard(row, key)}
					onduplicate={duplicateCard}
				/>
			{/each}
		</div>

		{#if drag}
			<div
				class="pointer-events-none fixed z-50 flex max-w-60 items-center gap-2 truncate rounded-xl border border-accent bg-surface px-3 py-2 text-sm font-medium text-text shadow-xl ring-2 ring-accent/25"
				style:left="{drag.x + 14}px"
				style:top="{drag.y + 14}px"
				data-testid="drag-ghost"
				aria-hidden="true"
			>
				<span class="h-2 w-2 shrink-0 rounded-full bg-accent"></span>
				<span class="truncate">{drag.label}</span>
			</div>
		{/if}

		{#if hiddenByUser.length > 0}
			<HiddenColumns groups={hiddenByUser} editable={!readonly} hideEmpty={view.hideEmptyGroups === true} onshow={showColumn} />
		{/if}

		<p class="sr-only" role="status" aria-live="polite" data-testid="board-status">{note}</p>
	</div>
{/if}

{#if deleting}
	<ConfirmDialog
		title="Delete the column “{deleting.label}”?"
		message={deleting.rows.length > 0
			? `Its ${deleting.rows.length} ${deleting.rows.length === 1 ? 'card stays' : 'cards stay'} and move${deleting.rows.length === 1 ? 's' : ''} to “No value”. The option is removed from the property.`
			: 'The option is removed from the property.'}
		confirmLabel="Delete column"
		danger
		onconfirm={confirmDeleteColumn}
		oncancel={() => (deleting = null)}
	/>
{/if}
