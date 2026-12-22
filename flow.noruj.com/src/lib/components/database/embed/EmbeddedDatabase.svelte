<script lang="ts">
	// A database shown inside a document: a title bar (icon, name, rows, "Open as page", Remove) above the SAME shell the
	// database's own page uses (view tabs, toolbar, the layouts), in its compact `embedded` mode. It fetches the database
	// through the signed-in user's session, so another user's database id answers 404 and reads "Database unavailable".
	import { GripVertical, Lock, X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { onPageLinkAux, onPageLinkClick, onPageLinkMouseDown, pageHref } from '#lib/editor/open-page.js';
	import { UNTITLED } from '#lib/editor/page-suggest.js';
	import type { Page } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import Shell from '../Shell.svelte';
	import type { EmbedProps } from './embed-props.js';
	import { loadEmbedded, UNAVAILABLE_TEXT, type EmbedFailure } from './embed-state.js';
	import { EmbeddedStore } from './embed-store.svelte.js';
	import EmbedSkeleton from './EmbedSkeleton.svelte';

	let { id, view, editable, uid, onremove, onviewchange, onselect }: EmbedProps = $props();

	type Phase = { kind: 'loading' } | { kind: 'ready'; store: EmbeddedStore; page: Page } | EmbedFailure;
	let phase = $state.raw<Phase>({ kind: 'loading' });
	let current = 0;

	async function load(target: string) {
		const mine = ++current;
		phase = { kind: 'loading' };
		const result = await loadEmbedded(target);
		if (mine !== current) return; // the embed went away or points elsewhere now
		if (!result.ok) {
			phase = result.failure;
			return;
		}
		const store = new EmbeddedStore({
			page: result.data.page,
			rows: result.data.rows,
			// The host page decides; the database's own lock arrives as `remoteLocked` (and is kept up to date by the store's refresh).
			readonly: () => !editable,
			view: untrack(() => view),
			onviewchange: (v) => onviewchange(v)
		});
		store.remoteLocked = result.data.page.locked === true;
		phase = { kind: 'ready', store, page: result.data.page };
	}

	$effect(() => {
		const target = id;
		void untrack(() => load(target));
		return () => void current++;
	});

	// The database can be put in the trash while the embed is open (the store learns it on its next refresh).
	const shown = $derived<Phase>(phase.kind === 'ready' && phase.store.trashed ? { kind: 'unavailable', reason: 'trashed' } : phase);

	const live = $derived(workspace.byId(id));
	const title = $derived(live?.title || (phase.kind === 'ready' ? phase.page.title : '') || UNTITLED);
	const icon = $derived(live ? live.icon : phase.kind === 'ready' ? phase.page.icon : null);
	const href = $derived(pageHref(id));

	const iconButton =
		'rounded-md px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 max-sm:px-3 dark:text-neutral-300 dark:hover:bg-neutral-800';
	const frame = 'db-embed not-prose rounded-lg border border-neutral-200 bg-white whitespace-normal text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100';
</script>

{#if shown.kind === 'loading'}
	<EmbedSkeleton {id} />
{:else if shown.kind === 'ready'}
	<section class={frame} aria-labelledby="{uid}-title" data-testid="db-embed" data-state="ready" data-database-id={id} data-readonly={shown.store.readOnly ? '' : undefined}>
		<header class="flex items-center gap-1.5 border-b border-neutral-200 px-2 py-1.5 text-sm dark:border-neutral-800">
			{#if editable}
				<span class="inline-flex cursor-grab items-center justify-center rounded p-1 text-neutral-600 select-none hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800" data-drag-handle draggable="true" title="Drag to move this block" aria-hidden="true" data-testid="db-embed-handle"><GripVertical size={14} aria-hidden="true" /></span>
			{/if}
			<PageIcon {icon} kind="database" class="shrink-0" />
			<button type="button" id="{uid}-title" class="min-w-0 flex-1 truncate rounded px-1 text-left font-medium hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:hover:bg-neutral-800" title="Select this block" onclick={onselect} data-testid="db-embed-title">{title}</button>
			<span class="shrink-0 text-xs text-neutral-600 max-sm:sr-only dark:text-neutral-400" data-testid="db-embed-rows">{shown.store.rows.length} {shown.store.rows.length === 1 ? 'row' : 'rows'}</span>
			<span class="flex shrink-0 items-center gap-0.5">
				<a {href} class={iconButton} draggable="false" onclick={(e) => onPageLinkClick(e, href)} onauxclick={(e) => onPageLinkAux(e, href)} onmousedown={onPageLinkMouseDown} data-testid="db-embed-open">Open as page</a>
				{#if editable}
					<button type="button" class="inline-flex items-center justify-center {iconButton}" aria-label="Remove this database from the page (the database itself is kept)" title="Remove from this page (the database is kept)" onclick={onremove} data-testid="db-embed-remove"><X size={14} aria-hidden="true" /></button>
				{/if}
			</span>
		</header>
		{#if shown.store.readOnly}
			<p class="flex items-center gap-1.5 border-b border-neutral-200 bg-sky-50 px-3 py-1 text-xs text-sky-900 dark:border-neutral-800 dark:bg-sky-950 dark:text-sky-100" role="status" data-testid="db-embed-readonly">
				<Lock size={12} aria-hidden="true" /> Read-only: {editable ? 'this database is locked' : 'this page is locked'}
			</p>
		{/if}
		<div class="p-2 sm:p-3">
			<Shell store={shown.store} embedded />
		</div>
	</section>
{:else if shown.kind === 'unavailable'}
	<div class="{frame} flex flex-wrap items-center gap-3 px-3 py-2.5" role="group" aria-labelledby="{uid}-title" data-testid="db-embed" data-state="unavailable" data-reason={shown.reason} data-database-id={id}>
		<PageIcon icon="🚫" class="shrink-0 text-xl leading-none opacity-70" />
		<span class="min-w-0 flex-1">
			<span id="{uid}-title" class="block font-medium" data-testid="db-embed-title">Database unavailable</span>
			<span class="block text-xs text-neutral-600 dark:text-neutral-400" data-testid="db-embed-reason">{UNAVAILABLE_TEXT[shown.reason]}</span>
		</span>
		{#if editable}
			<button type="button" class="rounded-md border border-neutral-300 px-2.5 py-1 text-sm text-neutral-900 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800" onclick={onremove} data-testid="db-embed-remove">Remove</button>
		{/if}
	</div>
{:else}
	<div class="{frame} flex flex-wrap items-center gap-3 px-3 py-2.5" role="alert" data-testid="db-embed" data-state="error" data-database-id={id}>
		<span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
			<span class="block font-medium" data-testid="db-embed-title">The database could not be loaded</span>
			<span class="block text-xs text-neutral-600 dark:text-neutral-400" data-testid="db-embed-reason">{shown.message}</span>
		</span>
		<button type="button" class="rounded-md border border-neutral-300 px-2.5 py-1 text-sm text-neutral-900 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800" onclick={() => void load(id)} data-testid="db-embed-retry">Try again</button>
		{#if editable}
			<button type="button" class="rounded-md px-2.5 py-1 text-sm text-red-700 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none max-sm:min-h-10 dark:text-red-300 dark:hover:bg-neutral-800" onclick={onremove} data-testid="db-embed-remove">Remove</button>
		{/if}
	</div>
{/if}
