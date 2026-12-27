<script lang="ts">
	import { RotateCcw, Search, Trash2 } from '@lucide/svelte';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { api } from '#lib/api.js';
	import { relativeTime } from '#lib/relative-time.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';
	import ConfirmDialog from '#ui/components/ConfirmDialog.svelte';

	type Item = {
		id: string;
		kind: 'doc' | 'project';
		title: string;
		icon: string | null;
		trashed_at: number;
		descendants: number;
		rows: number;
	};

	let { data }: PageProps = $props();

	let items = $state<Item[]>(untrack(() => data.items));
	let totalPages = $state(untrack(() => data.total_pages));
	let loaded = $state(true);
	let error = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);
	let query = $state('');

	const shown = $derived(
		query.trim() === ''
			? items
			: items.filter((p) => (p.title || 'Untitled').toLowerCase().includes(query.trim().toLowerCase()))
	);

	async function load() {
		const r = await api<{ items: Item[]; total_pages: number }>('/api/trash/items');
		items = r.items;
		totalPages = r.total_pages;
		loaded = true;
	}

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
			await Promise.all([load(), workspace.refresh()]);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Something went wrong';
		} finally {
			busy = false;
		}
	}
	const restore = (id: string) => run(() => api(`/api/pages/${id}/restore`, { method: 'POST' }));

	const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
	const contents = (i: Item) =>
		i.kind === 'project'
			? `Project · ${i.rows === 0 ? 'no rows' : plural(i.rows, 'row')}`
			: i.descendants > 0
				? `Document · ${plural(i.descendants + 1, 'page')}`
				: 'Document';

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
				note =
					r.restored === 0
						? 'The trash was already empty.'
						: `Restored ${plural(r.restored, 'page')} from ${plural(r.items, 'item')}.`;
			});
	}
</script>

<svelte:head><title>Trash</title></svelte:head>

<div class="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
	<!-- Editorial header -->
	<header class="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
		<div class="flex items-start gap-3.5">
			<span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface-alt text-muted shadow-xs ring-1 ring-border">
				<Trash2 size={20} aria-hidden="true" />
			</span>
			<div>
				<p class="font-mono text-[11px] font-medium tracking-wider text-muted uppercase">Archive</p>
				<h1 class="mt-0.5 text-2xl font-semibold tracking-tight text-text sm:text-3xl">Trash</h1>
				<p class="mt-1 text-sm text-muted" data-testid="trash-summary">
					{#if !loaded}
						Loading…
					{:else if items.length === 0}
						Nothing here. Deleted pages wait here until you remove them forever.
					{:else}
						{plural(items.length, 'item')} · {plural(totalPages, 'page')} in total. Pages stay here until you delete them forever.
					{/if}
				</p>
			</div>
		</div>
		{#if items.length}
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					disabled={busy}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-medium text-text shadow-xs transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
					onclick={() => ask({ kind: 'restore-all' })}
					data-testid="restore-all"
				>
					<RotateCcw size={13} aria-hidden="true" />
					Restore all
				</button>
				<button
					type="button"
					disabled={busy}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-300 bg-surface px-3.5 py-2 text-xs font-medium text-red-700 shadow-xs transition-colors hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/60"
					onclick={() => ask({ kind: 'all' })}
					data-testid="empty-trash"
				>
					<Trash2 size={13} aria-hidden="true" />
					Empty trash
				</button>
			</div>
		{/if}
	</header>

	{#if error}
		<p role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300" data-testid="trash-error">
			{error}
		</p>
	{/if}
	{#if note}
		<p role="status" class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200" data-testid="restore-all-result">
			{note}
		</p>
	{/if}

	{#if items.length > 0}
		<div class="relative mt-6 max-w-sm">
			<label for="trash-search" class="sr-only">Filter trash</label>
			<Search size={15} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
			<input
				id="trash-search"
				type="search"
				bind:value={query}
				placeholder="Filter deleted items…"
				class="block w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-sm text-text shadow-xs placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20"
			/>
		</div>
	{/if}

	<ul class="mt-5 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-xs" data-testid="trash-list">
		{#each shown as p (p.id)}
			<li class="group flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3.5 transition-colors hover:bg-surface-alt/40">
				<span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-alt/80 ring-1 ring-border/70">
					<PageIcon icon={p.icon} kind={p.kind} class="text-lg" />
				</span>
				<div class="min-w-0 flex-1 basis-40">
					<div class="truncate text-sm font-semibold text-text">{p.title || 'Untitled'}</div>
					<div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
						<span title={new Date(p.trashed_at).toLocaleString()} data-testid="trashed-at">Deleted {relativeTime(p.trashed_at)}</span>
						<span aria-hidden="true">·</span>
						<span data-testid="trash-size">{contents(p)}</span>
					</div>
				</div>
				<div class="flex items-center gap-1.5 text-xs">
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-text shadow-xs transition-colors hover:border-accent/40 hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50"
						disabled={busy}
						onclick={() => restore(p.id)}
						data-testid="restore"
					>
						<RotateCcw size={12} aria-hidden="true" />
						Restore
					</button>
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/60"
						disabled={busy}
						onclick={() => ask({ kind: 'one', id: p.id, title: p.title || 'Untitled' })}
						data-testid="delete-forever"
					>
						<Trash2 size={12} aria-hidden="true" />
						Delete forever
					</button>
				</div>
			</li>
		{:else}
			{#if loaded && items.length > 0}
				<li class="px-6 py-10 text-center text-sm text-muted">No deleted item matches “{query}”.</li>
			{:else if loaded}
				<li class="px-6 py-16 text-center" data-testid="trash-empty">
					<div class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-surface-alt text-muted shadow-xs ring-1 ring-border" aria-hidden="true">
						<Trash2 size={22} />
					</div>
					<p class="mt-4 text-sm font-semibold text-text">Trash is empty</p>
					<p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted">
						Pages and databases you delete wait safely here until you restore them or remove them for good.
					</p>
				</li>
			{/if}
		{/each}
	</ul>
</div>

<ConfirmDialog
	open={pending !== null}
	testid="trash-dialog"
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
