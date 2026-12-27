<script lang="ts">
	import { HardDrive, Trash2 } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import { onMount } from 'svelte';
	import ConfirmDialog from '#ui/components/ConfirmDialog.svelte';
	import type { PageData } from './$types';

	let { storage }: { storage: PageData['storage'] } = $props();

	type Tally = { count: number; bytes: number };
	type Sweep = {
		dry_run: boolean;
		files: Tally;
		in_use: Tally;
		unused: Tally;
		recent_unused: Tally;
		deleted: Tally;
		remaining: number;
	};

	const size = (n: number) =>
		n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
	const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

	let sweep = $state<Sweep | null>(null);
	let sweepError = $state<string | null>(null);
	let working = $state(false);
	let confirming = $state(false);
	let cleanupNote = $state<string | null>(null);

	const files = $derived(sweep?.files ?? storage);
	const unusedRatio = $derived(files.bytes > 0 && sweep ? Math.min(100, Math.round((sweep.unused.bytes / files.bytes) * 100)) : 0);

	async function check() {
		sweepError = null;
		try {
			sweep = await api<Sweep>('/api/maintenance/sweep', { method: 'POST', json: { dry_run: true } });
		} catch (e) {
			sweepError = message(e, 'Could not check for unused images.');
		}
	}

	onMount(() => {
		void check();
	});

	async function startCleanup() {
		cleanupNote = null;
		working = true;
		await check();
		working = false;
		if (sweepError || !sweep) return;
		if (sweep.unused.count === 0) {
			cleanupNote = 'Nothing to clean up: every image is used, or was uploaded in the last 24 hours.';
		} else {
			confirming = true;
		}
	}

	async function cleanup() {
		confirming = false;
		working = true;
		cleanupNote = null;
		try {
			const r = await api<Sweep>('/api/maintenance/sweep', { method: 'POST', json: { dry_run: false } });
			cleanupNote = `Deleted ${plural(r.deleted.count, 'image')} and freed ${size(r.deleted.bytes)}.${r.remaining > 0 ? ` ${plural(r.remaining, 'more unused image')} remain: run the clean-up again.` : ''}`;
		} catch (e) {
			sweepError = message(e, 'The clean-up failed.');
		}
		await check();
		working = false;
	}
</script>

<section id="settings-storage" class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="storage-title" data-testid="storage-section">
	<div class="flex items-center gap-2.5">
		<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
			<HardDrive size={16} aria-hidden="true" />
		</span>
		<div>
			<h2 id="storage-title" class="text-base font-semibold tracking-tight text-text">Storage</h2>
			<p class="text-xs text-muted">Images uploaded in the last 24 hours are always preserved during clean-up.</p>
		</div>
	</div>
	<div class="mt-4 grid gap-3 sm:grid-cols-2">
		<div class="rounded-xl border border-border bg-bg/40 p-4">
			<p class="text-xs font-medium text-muted">Total images</p>
			<p class="mt-1 text-lg font-semibold text-text tabular-nums" data-testid="storage-images">{plural(files.count, 'image')} · {size(files.bytes)}</p>
		</div>
		<div class="rounded-xl border border-border bg-bg/40 p-4">
			<p class="text-xs font-medium text-muted">Unused images</p>
			<p class="mt-1 text-lg font-semibold text-text tabular-nums" data-testid="storage-unused">
				{#if sweep}{plural(sweep.unused.count, 'image')} · {size(sweep.unused.bytes)}{:else if sweepError}unknown{:else}checking…{/if}
			</p>
		</div>
	</div>
	{#if sweep && files.bytes > 0}
		<div class="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
			<div class="h-full rounded-full bg-accent transition-all duration-300" style:width="{Math.max(0, 100 - unusedRatio)}%"></div>
		</div>
	{/if}
	{#if sweep && sweep.recent_unused.count > 0}
		<p class="mt-2.5 text-xs text-muted" data-testid="storage-recent">
			Kept for now: <strong class="font-medium text-text">{plural(sweep.recent_unused.count, 'new image')}</strong> not in a page yet (uploaded in the last 24 hours).
		</p>
	{/if}
	<button
		type="button"
		disabled={working}
		class="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-text px-4 py-2 text-sm font-medium text-bg shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
		onclick={() => void startCleanup()}
		data-testid="cleanup-images"
	>
		<Trash2 size={15} aria-hidden="true" />
		{working ? 'Working…' : 'Clean up unused images'}
	</button>
	{#if sweepError}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="storage-error">{sweepError}</p>{/if}
	{#if cleanupNote}<p role="status" class="mt-3 text-sm text-text" data-testid="cleanup-result">{cleanupNote}</p>{/if}
</section>

<ConfirmDialog
	open={confirming}
	danger={true}
	testid="cleanup-dialog"
	title="Delete unused images?"
	message={sweep
		? `${plural(sweep.unused.count, 'unused image')} (${size(sweep.unused.bytes)}) will be deleted permanently. Images in use are not touched. This cannot be undone.`
		: ''}
	confirmLabel="Delete {sweep ? plural(sweep.unused.count, 'image') : 'images'}"
	oncancel={() => (confirming = false)}
	onconfirm={() => void cleanup()}
/>
