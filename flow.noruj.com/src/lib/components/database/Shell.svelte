<script lang="ts">
	// The frame around every database layout: error banner, read-only / trash notices, view tabs, toolbar, the active
	// layout, and the row peek. It also wires the store to the browser: keyboard undo / redo, committing typed text when
	// the tab is hidden or closed (audit defect 10), re-reading the data when the tab comes back (defect 8), and flushing
	// before the page is left or the page tree is refreshed.
	import { api } from '#lib/api.js';
	import { KanbanSquare, X } from '@lucide/svelte';
	import { beforeNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	import { workspace } from '#lib/workspace.svelte.js';
	import BoardView from './BoardView.svelte';
	import CalendarView from './CalendarView.svelte';
	import GalleryView from './GalleryView.svelte';
	import ListView from './ListView.svelte';
	import ProjectPanel from './ProjectPanel.svelte';
	import RowPeek from './RowPeek.svelte';
	import TableView from './TableView.svelte';
	import Toolbar from './Toolbar.svelte';
	import ViewTabs from './ViewTabs.svelte';
	import type { DatabaseStore } from './store.svelte.js';

	// [embedded] `embedded` = the database is a block inside a document (see embed/EmbeddedDatabase.svelte): compact layout, the
	// rows scroll inside a box of about ten rows (or "Show all"), no lock banner (the embed's title bar says why it is read-only),
	// and undo / redo keys only act while focus is inside this database. The full-page view passes nothing and is unchanged.
	const EMBED_ROWS = 10;
	let { store, embedded = false }: { store: DatabaseStore; embedded?: boolean } = $props();

	const uid = $props.id();
	let root = $state<HTMLElement>();
	const view = $derived(store.view);
	let showAll = $state(false);
	let projectOpen = $state(false);
	let projectKey = $state<string | null>(null);
	const capped = $derived(embedded && !showAll && view.type !== 'calendar');
	const manyRows = $derived(embedded && view.type !== 'calendar' && store.visibleRows.length > EMBED_ROWS);
	// [/embedded]

	onMount(() => {
		store.root = root ?? null;
		store.restoreActiveView(); // after hydration: the server (and the first paint) show the first view
		if (!embedded && !store.trashed) {
			void api<{ projectKey: string | null }>(`/api/projects/key?pageId=${encodeURIComponent(store.pageId)}`)
				.then((r) => (projectKey = r.projectKey))
				.catch(() => {});
		}
		const flush = () => store.flush();
		workspace.flushers.add(flush); // a refresh of the page tree (duplicate, ...) must not race our pending edits
		return () => {
			workspace.flushers.delete(flush);
			void store.flush();
			store.root = null;
		};
	});
	beforeNavigate(() => void store.flush());

	const isTextField = (t: EventTarget | null) =>
		t instanceof HTMLTextAreaElement ||
		(t instanceof HTMLElement && t.isContentEditable) ||
		(t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(t.type));

	// Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo; inside a text field the browser's own text undo wins.
	function onkeydown(e: KeyboardEvent) {
		if (e.defaultPrevented || e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey || store.trashed) return;
		const key = e.key.toLowerCase();
		if (key !== 'z' && key !== 'y') return;
		if (isTextField(e.target) || document.querySelector('[aria-modal="true"]')) return;
		const t = e.target;
		if (t instanceof Node && t !== document.body && !root?.contains(t)) return;
		if (embedded && !(t instanceof Node && root?.contains(t))) return; // [embedded] never from the page body: the document's own undo owns it
		e.preventDefault();
		if (key === 'y' || e.shiftKey) store.redo();
		else store.undo();
	}
</script>

<svelte:document onvisibilitychange={() => (document.hidden ? store.commitDrafts() : void store.refresh())} />
<svelte:window onfocus={() => void store.refresh()} onpagehide={() => store.commitDrafts()} {onkeydown} />

<div bind:this={root} data-testid="db-shell" data-readonly={store.readOnly ? '' : undefined} data-embedded={embedded ? '' : undefined}>
	{#if store.error}
		<div class="mb-2 flex items-start gap-2 rounded-md bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
			<p role="alert" class="min-w-0 flex-1 [overflow-wrap:anywhere]" data-testid="db-error">{store.error}</p>
			<button type="button" class="inline-flex shrink-0 items-center justify-center rounded p-1 hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:outline-none max-sm:min-h-10 max-sm:px-3 dark:hover:bg-red-900" aria-label="Dismiss the error" onclick={store.dismissError} data-testid="db-error-dismiss"><X size={14} aria-hidden="true" /></button>
		</div>
	{/if}

	{#if store.trashed}
		<p class="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-700 dark:border-neutral-700 dark:text-neutral-300" role="status" data-testid="db-trashed">
			This database is in the trash, so its rows are not shown. Restore it (the bar at the top of the page) to see and edit them.
		</p>
	{:else}
		{#if store.locked && !embedded}
			<p class="mb-3 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100" role="status" data-testid="db-readonly">
				<span class="font-semibold">Read-only.</span> This database is locked. Unlock the page to change rows, properties or views.
			</p>
		{/if}

		<div class="flex items-start justify-between gap-2">
			<div class="min-w-0 flex-1">
				<ViewTabs {store} idPrefix={uid} />
			</div>
			{#if !store.readOnly}
				<button
					type="button"
					class="mt-0.5 inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10"
					onclick={() => (projectOpen = true)}
					data-testid="db-project-trigger"
				>
					<KanbanSquare size={14} aria-hidden="true" />
					<span>{projectKey ? `Project · ${projectKey}` : 'Project'}</span>
				</button>
			{/if}
		</div>
		{#if !embedded}
			<p class="mt-1 mb-2 text-xs text-muted">
				Each row is a full page with properties and a rich-text body — click any row to write notes or publish it to <span class="font-mono text-text">noruj.com</span>.
			</p>
		{/if}
		<Toolbar {store} {view} />

		<div
			id="{uid}-panel"
			role="tabpanel"
			aria-labelledby="{uid}-tab-{view.id}"
			data-testid="db-panel"
			data-layout={view.type}
			class={capped ? 'max-h-[26rem] overflow-auto overscroll-contain' : undefined}
			data-capped={capped ? '' : undefined}
		>
			{#if view.type === 'table'}
				<TableView {store} {view} />
			{:else if view.type === 'board'}
				<BoardView {store} {view} />
			{:else if view.type === 'gallery'}
				<GalleryView {store} {view} />
			{:else if view.type === 'list'}
				<ListView {store} {view} />
			{:else}
				<CalendarView {store} {view} />
			{/if}
		</div>

		{#if manyRows}
			<!-- [embedded] -->
			<div class="mt-1 flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
				<span data-testid="db-embed-count">{store.visibleRows.length} rows</span>
				<button type="button" class="rounded-md px-2 py-1 text-neutral-700 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 dark:text-neutral-300 dark:hover:bg-neutral-800" aria-expanded={showAll} onclick={() => (showAll = !showAll)} data-testid="db-embed-showall">
					{showAll ? 'Show fewer' : `Show all ${store.visibleRows.length}`}
				</button>
			</div>
		{/if}

		{#if store.openRowId}
			<RowPeek {store} rowId={store.openRowId} onclose={() => store.closeRow()} />
		{/if}

		{#if !store.readOnly}
			<ProjectPanel pageId={store.pageId} bind:open={projectOpen} onkeychange={(k) => (projectKey = k)} />
		{/if}
	{/if}
</div>
