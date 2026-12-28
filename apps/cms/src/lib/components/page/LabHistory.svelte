<script lang="ts">
	import { GitCompare, History, RotateCcw } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import type { LabDraftDiff, LabEntryRevision, LabEntryView } from '#lib/lab.js';

	let {
		entry,
		busy,
		onEntryChange
	}: {
		entry: LabEntryView;
		busy: boolean;
		onEntryChange: (next: LabEntryView, message: string) => void;
	} = $props();

	let expanded = $state(false);
	let loading = $state(false);
	let acting = $state(false);
	let errorMsg = $state('');
	let revisions = $state<LabEntryRevision[]>([]);
	let diff = $state<LabDraftDiff | null>(null);
	let pendingRestore = $state<LabEntryRevision | null>(null);
	let confirmRestoreOpen = $state(false);
	let confirmDiscardOpen = $state(false);

	async function refresh() {
		loading = true;
		errorMsg = '';
		try {
			const res = await api<{ revisions: LabEntryRevision[]; diff: LabDraftDiff }>(
				`/api/studio/${encodeURIComponent(entry.id)}/revisions`
			);
			revisions = res.revisions;
			diff = res.diff;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not load publication history';
		} finally {
			loading = false;
		}
	}

	async function restore(revision: number) {
		if (acting || busy) return;
		acting = true;
		errorMsg = '';
		try {
			const res = await api<{ entry: LabEntryView }>(
				`/api/studio/${encodeURIComponent(entry.id)}/revisions`,
				{
					method: 'POST',
					json: { revision, expectedUpdatedAt: entry.updatedAt }
				}
			);
			onEntryChange(res.entry, 'Restored version as a draft');
			await refresh();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not restore version';
		} finally {
			acting = false;
		}
	}

	async function discardDraft() {
		if (acting || busy) return;
		acting = true;
		errorMsg = '';
		try {
			const res = await api<{ entry: LabEntryView }>(
				`/api/studio/${encodeURIComponent(entry.id)}/revisions?expectedUpdatedAt=${encodeURIComponent(String(entry.updatedAt))}`,
				{ method: 'DELETE' }
			);
			onEntryChange(res.entry, 'Pending draft discarded');
			await refresh();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not discard draft';
		} finally {
			acting = false;
		}
	}
</script>

<section class="rounded-xl border border-border bg-surface-alt/40 text-xs">
	<button
		type="button"
		aria-expanded={expanded}
		class="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 font-semibold hover:bg-surface-alt"
		onclick={() => {
			expanded = !expanded;
			if (expanded) void refresh();
		}}
	>
		<History size={14} aria-hidden="true" />
		<span>History &amp; compare</span>
		{#if entry.liveSlug}
			<span class="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
				Pending draft
			</span>
		{/if}
		<span class="ml-auto font-normal text-muted">{expanded ? 'Hide' : 'Show'}</span>
	</button>

	{#if expanded}
		<div class="space-y-3 border-t border-border px-3 py-3">
			{#if loading}
				<p role="status" class="text-muted">Loading versions…</p>
			{:else if errorMsg}
				<p role="alert" class="rounded-lg bg-red-600/10 px-2.5 py-2 text-red-700 dark:text-red-400">
					{errorMsg}
					<button type="button" class="ml-2 cursor-pointer underline" onclick={() => void refresh()}>
						Retry
					</button>
				</p>
			{:else}
				{#if diff?.hasDraft}
					<div class="space-y-2 rounded-lg border border-border bg-surface p-2.5">
						<div class="flex items-center justify-between gap-2">
							<span class="inline-flex items-center gap-1.5 font-semibold">
								<GitCompare size={13} class="text-accent" aria-hidden="true" />
								Live vs. draft ({diff.changes.length})
							</span>
							<button
								type="button"
								disabled={acting || busy}
								class="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400"
								onclick={() => (confirmDiscardOpen = true)}
							>
								<RotateCcw size={11} aria-hidden="true" />
								Discard draft
							</button>
						</div>

						{#if diff.changes.length === 0}
							<p class="text-muted">No field differences from the live post.</p>
						{:else}
							<div class="max-h-48 overflow-y-auto rounded-md border border-border">
								<table class="w-full table-fixed border-collapse text-left text-[11px]">
									<thead class="bg-surface-alt text-muted">
										<tr>
											<th class="w-20 px-2 py-1 font-medium">Field</th>
											<th class="px-2 py-1 font-medium">Live</th>
											<th class="px-2 py-1 font-medium">Draft</th>
										</tr>
									</thead>
									<tbody>
										{#each diff.changes as change (change.field)}
											<tr class="border-t border-border align-top">
												<td class="px-2 py-1 font-medium">{change.label}</td>
												<td class="break-words px-2 py-1 text-muted">{change.live || '(empty)'}</td>
												<td class="break-words px-2 py-1 font-medium">{change.draft || '(empty)'}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
					</div>
				{/if}

				<div class="max-h-60 overflow-y-auto">
					{#each revisions as item (item.revision)}
						<div class="space-y-1 border-t border-border py-2 first:border-t-0 first:pt-0">
							<div class="flex items-center justify-between gap-2">
								<time class="text-muted" datetime={new Date(item.revision).toISOString()}>
									{new Date(item.revision).toLocaleString()}
								</time>
								{#if item.live}
									<strong class="text-accent">Live</strong>
								{/if}
							</div>
							<p class="break-words font-medium">{item.title}</p>
							<p class="break-all text-muted">
								/{item.routeSlug ?? item.routeId}/{item.slug} · {item.blockCount}
								{item.blockCount === 1 ? 'block' : 'blocks'} · {item.bodyLength} chars
							</p>
							{#if !item.live || entry.status === 'draft'}
								<button
									type="button"
									disabled={acting || busy}
									class="cursor-pointer py-0.5 font-medium text-accent hover:underline disabled:opacity-50"
									onclick={() => {
										pendingRestore = item;
										confirmRestoreOpen = true;
									}}
								>
									Restore as draft
								</button>
							{/if}
						</div>
					{:else}
						<p class="text-muted">No published versions yet.</p>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</section>

<ConfirmDialog
	bind:open={confirmRestoreOpen}
	title="Restore this version as a draft?"
	message={`This replaces the saved draft with “${pendingRestore?.title ?? ''}”. The live post stays unchanged until you publish.`}
	confirmLabel="Restore draft"
	oncancel={() => (confirmRestoreOpen = false)}
	onconfirm={() => {
		confirmRestoreOpen = false;
		if (pendingRestore) void restore(pendingRestore.revision);
	}}
/>

<ConfirmDialog
	bind:open={confirmDiscardOpen}
	title="Discard pending draft?"
	message="This removes your staged changes and reverts the working copy to the currently live post."
	confirmLabel="Discard draft"
	danger
	oncancel={() => (confirmDiscardOpen = false)}
	onconfirm={() => {
		confirmDiscardOpen = false;
		void discardDraft();
	}}
/>
