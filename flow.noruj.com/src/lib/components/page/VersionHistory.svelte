<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { api } from '#lib/api.js';
	import { formatBytes, relativeTime } from '#lib/relative-time.js';
	import type { Page } from '#lib/schemas.js';
	import type { Version, VersionReason, VersionSummary } from '#lib/versions.js';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import DocPreview from './DocPreview.svelte';

	let {
		pageId,
		beforeAction,
		onrestored,
		onclose,
		locked = false
	}: {
		pageId: string;
		locked?: boolean;
		beforeAction: () => Promise<unknown>;
		onrestored: (page: Page, snapshot: VersionSummary | null) => void;
		onclose: () => void;
	} = $props();

	let versions = $state<VersionSummary[]>([]);
	let max = $state(30);
	let intervalMs = $state(300_000);
	let loading = $state(true);
	let selectedId = $state<string | null>(null);
	let selected = $state<Version | null>(null);
	let loadingSelected = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let busy = $state(false);
	let asking = $state(false);

	const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const REASON: Record<VersionReason, string | null> = { auto: null, manual: 'Saved by you', restore: 'Before a restore' };

	async function loadList(select?: string) {
		const r = await api<{ versions: VersionSummary[]; max: number; interval_ms: number }>(`/api/pages/${pageId}/versions`);
		versions = r.versions;
		max = r.max;
		intervalMs = r.interval_ms;
		const target = select ?? (selectedId && r.versions.some((v) => v.id === selectedId) ? selectedId : r.versions[0]?.id);
		if (target) await choose(target);
		else {
			selectedId = null;
			selected = null;
		}
	}

	async function choose(id: string) {
		selectedId = id;
		loadingSelected = true;
		try {
			const v = await api<Version>(`/api/pages/${pageId}/versions/${id}`);
			if (selectedId === id) selected = v;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not load that version';
		} finally {
			if (selectedId === id) loadingSelected = false;
		}
	}

	async function run(fn: () => Promise<void>) {
		error = null;
		notice = null;
		busy = true;
		try {
			await fn();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Something went wrong';
		} finally {
			busy = false;
		}
	}

	const saveVersion = () =>
		run(async () => {
			await beforeAction();
			const r = await api<{ version: VersionSummary; created: boolean }>(`/api/pages/${pageId}/versions`, { method: 'POST' });
			await loadList(r.version.id);
			notice = r.created ? 'Version saved.' : 'Nothing has changed since the latest version.';
		});

	const restore = () =>
		run(async () => {
			if (!selectedId) return;
			await beforeAction();
			const r = await api<{ page: Page; snapshot: VersionSummary | null }>(`/api/pages/${pageId}/versions/${selectedId}/restore`, { method: 'POST' });
			asking = false;
			onrestored(r.page, r.snapshot);
		});

	onMount(() => {
		loadList()
			.catch((e) => (error = e instanceof Error ? e.message : 'Could not load the history'))
			.finally(() => (loading = false));
	});
</script>

<Dialog.Root
	open={true}
	onOpenChange={(v) => {
		if (!v && !asking) onclose();
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fade={{ duration: 180 }}
						class="fixed inset-0 z-70 bg-black/55 backdrop-blur-[6px]"
						data-testid="version-history"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fly={{ x: 480, duration: 240, easing: cubicOut }}
						class="studio-popover fixed inset-y-0 right-0 z-75 flex w-full max-w-3xl flex-col border-l border-border text-text outline-none"
					>
						<header class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
							<div class="min-w-0 flex-1">
								<Dialog.Title class="text-base font-semibold">Version history</Dialog.Title>
								<p class="text-xs text-muted">
									Saved while you edit (at most every {Math.round(intervalMs / 60000)} minutes); the newest {max} are kept.
								</p>
							</div>
							<button
								type="button"
								class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface-alt disabled:opacity-50"
								disabled={busy || loading}
								onclick={saveVersion}
								data-testid="save-version"
							>
								Save version
							</button>
							<Dialog.Close
								type="button"
								class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt hover:text-text"
								aria-label="Close"
								onclick={onclose}
								data-testid="close-history"
							>
								<X size={18} />
							</Dialog.Close>
						</header>

						{#if notice}<p class="px-4 pt-2 text-sm text-emerald-700 dark:text-emerald-400" role="status" data-testid="history-notice">{notice}</p>{/if}
						{#if error}<p role="alert" class="mx-4 mt-2 rounded-lg bg-red-600/10 p-2 text-sm text-red-700 dark:text-red-400" data-testid="history-error">{error}</p>{/if}

						<div class="flex min-h-0 flex-1 flex-col md:flex-row">
							<div class="max-h-56 shrink-0 overflow-y-auto border-b border-border md:max-h-none md:w-64 md:border-r md:border-b-0" data-testid="version-list">
								{#if loading}
									<p class="p-4 text-sm text-muted">Loading…</p>
								{:else if versions.length === 0}
									<p class="p-4 text-sm text-muted" data-testid="no-versions">
										No versions yet. They appear as you edit, or when you click “Save version”.
									</p>
								{:else}
									<ul>
										{#each versions as v (v.id)}
											<li>
												<button
													type="button"
													class={[
														'block w-full cursor-pointer border-b border-border/60 px-3 py-2 text-left transition-colors hover:bg-surface-alt',
														{ 'bg-surface-alt': selectedId === v.id }
													]}
													aria-current={selectedId === v.id ? 'true' : undefined}
													onclick={() => choose(v.id)}
													data-testid="version-item"
													data-reason={v.reason}
												>
													<span class="flex items-baseline justify-between gap-2">
														<span class="text-sm font-medium">{when(v.created_at)}</span>
														<span class="shrink-0 text-xs text-muted tabular-nums">{formatBytes(v.size)}</span>
													</span>
													<span class="block truncate text-xs text-muted">{v.preview || '(empty)'}</span>
													<span class="block text-[11px] text-muted">{relativeTime(v.created_at)}{REASON[v.reason] ? ` · ${REASON[v.reason]}` : ''}</span>
												</button>
											</li>
										{/each}
									</ul>
								{/if}
							</div>

							<section class="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Preview" data-testid="version-preview">
								{#if selected && selected.id === selectedId}
									<div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
										<div class="min-w-0 flex-1">
											<p class="truncate text-sm font-semibold" data-testid="version-title">{selected.title || 'Untitled'}</p>
											<p class="text-xs text-muted">{when(selected.created_at)} · {formatBytes(selected.size)}</p>
										</div>
										<button
											type="button"
											class="cursor-pointer rounded-lg bg-text px-3 py-1.5 text-sm font-medium text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
											disabled={busy || locked}
											onclick={() => (asking = true)}
											data-testid="restore-version"
										>
											Restore this version
										</button>
										{#if locked}
											<p class="w-full text-xs text-muted" data-testid="restore-locked">This page is locked. Unlock it to restore a version.</p>
										{/if}
									</div>
									<div class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
										<DocPreview content={selected.content} />
									</div>
								{:else if loadingSelected}
									<p class="p-4 text-sm text-muted">Loading…</p>
								{:else if !loading}
									<p class="p-4 text-sm text-muted">Select a version to preview it.</p>
								{/if}
							</section>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

{#if asking}
	<ConfirmDialog
		title="Restore this version?"
		message="The page will go back to how it was then. What is on the page now is saved as a version first, so you can undo this."
		confirmLabel="Restore"
		{busy}
		onconfirm={restore}
		oncancel={() => (asking = false)}
	/>
{/if}
