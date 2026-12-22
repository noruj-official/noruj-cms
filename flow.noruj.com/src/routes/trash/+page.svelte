<script lang="ts">
	import { Trash2 } from '@lucide/svelte';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { api } from '#lib/api.js';
	import { relativeTime } from '#lib/relative-time.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';
	import ConfirmBox from './ConfirmBox.svelte';

	type Item = { id: string; kind: 'doc' | 'database'; title: string; icon: string | null; trashed_at: number; descendants: number; rows: number };

	let { data }: PageProps = $props();

	let items = $state<Item[]>(untrack(() => data.items));
	let totalPages = $state(untrack(() => data.total_pages));
	let loaded = $state(true);
	let error = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);

	async function load() {
		const r = await api<{ items: Item[]; total_pages: number }>('/api/trash/items');
		items = r.items;
		totalPages = r.total_pages;
		loaded = true;
	}
	// Reload whenever the sidebar's page list changes, so trashing something from the sidebar while this page is open
	// shows up here too. Skip the initial run because SSR already provided the initial list.
	let skippedInitial = false;
	$effect(() => {
		void workspace.pages;
		if (!skippedInitial) {
			skippedInitial = true;
			return;
		}
		untrack(() => void load().catch((e) => (error = e instanceof Error ? e.message : 'Could not load the trash')));
	});

	async function run(action: () => Promise<unknown>) {
		error = null;
		note = null;
		busy = true;
		try {
			await action();
			// The list on screen first (it does not wait for the sidebar's page list, which can be large); the sidebar refreshes
			// alongside, and the effect above reloads the list once more when the page list changes.
			await Promise.all([load(), workspace.refresh()]);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Something went wrong';
		} finally {
			busy = false;
		}
	}
	const restore = (id: string) => run(() => api(`/api/pages/${id}/restore`, { method: 'POST' }));

	const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
	/** "Document · 3 pages", "Database · 12 rows": what the entry holds. */
	const contents = (i: Item) => (i.kind === 'database' ? `Database · ${i.rows === 0 ? 'no rows' : plural(i.rows, 'row')}` : i.descendants > 0 ? `Document · ${plural(i.descendants + 1, 'page')}` : 'Document');

	// Destructive actions (and "Restore all") ask first, in a dialog of our own (not the browser's confirm()).
	let pending = $state<{ kind: 'one'; id: string; title: string } | { kind: 'all' } | { kind: 'restore-all' } | null>(null);
	const ask = (p: NonNullable<typeof pending>) => (pending = p);
	async function confirmPending() {
		const p = pending;
		pending = null;
		if (!p) return;
		if (p.kind === 'one') await run(() => api(`/api/pages/${p.id}?permanent=1`, { method: 'DELETE' }));
		else if (p.kind === 'all') await run(() => api('/api/trash', { method: 'DELETE' }));
		else
			await run(async () => {
				const r = await api<{ restored: number; items: number }>('/api/trash/restore-all', { method: 'POST' });
				note = r.restored === 0 ? 'The trash was already empty.' : `Restored ${plural(r.restored, 'page')} from ${plural(r.items, 'item')}.`;
			});
	}
</script>

<svelte:head><title>Trash</title></svelte:head>

<div class="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold text-text">Trash</h1>
			<p class="mt-1 text-sm text-muted" data-testid="trash-summary">
				{#if !loaded}Loading…{:else if items.length === 0}Nothing here.{:else}{plural(items.length, 'item')} · {plural(totalPages, 'page')} in total. Pages stay here until you delete them forever.{/if}
			</p>
		</div>
		{#if items.length}
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					disabled={busy}
					class="cursor-pointer rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
					onclick={() => ask({ kind: 'restore-all' })}
					data-testid="restore-all">Restore all</button
				>
				<button
					type="button"
					disabled={busy}
					class="cursor-pointer rounded-md border border-red-300 bg-surface px-3 py-1.5 text-sm text-red-700 transition-colors hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
					onclick={() => ask({ kind: 'all' })}
					data-testid="empty-trash">Empty trash</button
				>
			</div>
		{/if}
	</div>
	{#if error}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="trash-error">{error}</p>{/if}
	{#if note}<p role="status" class="mt-3 text-sm text-green-800 dark:text-green-300" data-testid="restore-all-result">{note}</p>{/if}

	<ul class="mt-6 divide-y divide-border rounded-xl border border-border bg-surface" data-testid="trash-list">
		{#each items as p (p.id)}
			<li class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
				<PageIcon icon={p.icon} kind={p.kind} class="text-lg" />
				<div class="min-w-0 flex-1 basis-40">
					<div class="truncate font-medium text-text">{p.title || 'Untitled'}</div>
					<div class="mt-0.5 text-xs text-muted">
						<span title={new Date(p.trashed_at).toLocaleString()} data-testid="trashed-at">Deleted {relativeTime(p.trashed_at)}</span>
						<span aria-hidden="true" class="mx-1">·</span><span data-testid="trash-size">{contents(p)}</span>
					</div>
				</div>
				<div class="flex gap-3 text-sm">
					<button type="button" class="cursor-pointer rounded px-1 py-1 text-text underline decoration-border underline-offset-2 transition-colors hover:decoration-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none" disabled={busy} onclick={() => restore(p.id)} data-testid="restore">Restore</button>
					<button type="button" class="cursor-pointer rounded px-1 py-1 text-red-700 underline underline-offset-2 transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none dark:text-red-400" disabled={busy} onclick={() => ask({ kind: 'one', id: p.id, title: p.title || 'Untitled' })} data-testid="delete-forever">Delete forever</button>
				</div>
			</li>
		{:else}
			{#if loaded}
				<li class="px-4 py-12 text-center" data-testid="trash-empty">
					<div class="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-surface-alt text-muted" aria-hidden="true">
						<Trash2 size={20} />
					</div>
					<p class="mt-3 font-medium text-text">Trash is empty</p>
					<p class="mt-1 text-sm text-muted">Pages you delete wait here until you remove them for good.</p>
				</li>
			{/if}
		{/each}
	</ul>
</div>

<ConfirmBox
	open={pending !== null}
	danger={pending?.kind !== 'restore-all'}
	title={pending?.kind === 'all' ? 'Empty the trash?' : pending?.kind === 'restore-all' ? 'Restore everything?' : 'Delete forever?'}
	message={pending?.kind === 'all'
		? 'Everything in the trash is permanently deleted, with the pages inside it. This cannot be undone.'
		: pending?.kind === 'restore-all'
			? `All ${plural(totalPages, 'page')} in the trash (${plural(items.length, 'item')}) come back to where they were, sub-pages included.`
			: `"${pending?.kind === 'one' ? pending.title : ''}" and everything inside it will be permanently deleted. This cannot be undone.`}
	confirmLabel={pending?.kind === 'all' ? 'Empty trash' : pending?.kind === 'restore-all' ? 'Restore all' : 'Delete forever'}
	oncancel={() => (pending = null)}
	onconfirm={() => void confirmPending()}
/>
