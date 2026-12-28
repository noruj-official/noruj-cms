<script lang="ts">
	import { History } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import type { SitePageRecord, SitePageRevision } from '#ui/blocks.js';

	let { page, dirty, saving, onRestore }: {
		page: SitePageRecord;
		dirty: boolean;
		saving: boolean;
		onRestore: (revision: number) => void;
	} = $props();
	let expanded = $state(false);
	let pending = $state<SitePageRevision | null>(null);
	let confirming = $state(false);
	let request = $state.raw<Promise<{ revisions: SitePageRevision[] }> | null>(null);

	function refresh() {
		request = api<{ revisions: SitePageRevision[] }>(`/api/site/pages/${page.id}/revisions`);
	}
</script>

<section class="border-b border-border text-xs">
	<button type="button" aria-expanded={expanded}
		class="flex w-full cursor-pointer items-center gap-2 px-4 py-3 font-semibold hover:bg-surface-alt"
		onclick={() => { expanded = !expanded; if (expanded) refresh(); }}>
		<History size={14} aria-hidden="true" /> Publication history
		<span class="ml-auto font-normal text-muted">{expanded ? 'Hide' : 'Show'}</span>
	</button>
	{#if expanded && request}
		<div class="max-h-72 overflow-y-auto px-4 pb-3">
			{#await request}
				<p role="status">Loading versions…</p>
			{:then result}
				{#if dirty}
					<p class="pb-2 text-muted">Save your changes before restoring a version.</p>
				{/if}
				{#each result.revisions as item (item.revision)}
					<div class="space-y-1 border-t border-border py-2">
						<div class="flex items-center justify-between gap-2">
							<time class="text-muted" datetime={new Date(item.revision).toISOString()}>{new Date(item.revision).toLocaleString()}</time>
							{#if item.live}<strong class="text-accent">Live</strong>{/if}
						</div>
						<p class="break-words font-medium">{item.title}</p>
						<p class="break-all text-muted">{item.slug} · {item.blockCount} {item.blockCount === 1 ? 'block' : 'blocks'}</p>
						{#if !item.live || page.status === 'draft'}
							<button type="button" disabled={dirty || saving}
								class="cursor-pointer py-1 font-medium text-accent hover:underline disabled:opacity-50"
								onclick={() => { pending = item; confirming = true; }}>Restore as draft</button>
						{/if}
					</div>
				{:else}
					<p class="text-muted">No published versions yet.</p>
				{/each}
			{:catch}
				<p role="alert">Could not load versions. <button type="button" class="underline" onclick={refresh}>Retry</button></p>
			{/await}
		</div>
	{/if}
</section>
<ConfirmDialog bind:open={confirming} title="Restore this version as a draft?"
	message={`This replaces the saved draft with “${pending?.title ?? ''}”. The public page stays unchanged.`}
	confirmLabel="Restore draft" oncancel={() => (confirming = false)}
	onconfirm={() => { confirming = false; if (pending && !dirty && !saving) onRestore(pending.revision); }} />
