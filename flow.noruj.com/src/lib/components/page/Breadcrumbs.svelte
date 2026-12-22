<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import PageIcon from './PageIcon.svelte';
	import { workspace } from '#lib/workspace.svelte.js';

	let { pageId, parentId }: { pageId: string; parentId: string | null } = $props();

	const MAX_SHOWN = 3; // ancestors shown next to the page; older ones collapse into "…"

	// Ancestors from the sidebar tree (nearest parent last). The tree is the live source (a move changes it at once);
	// `parentId` from the page's own data is the fallback while the tree loads or when the page is trashed.
	const chain = $derived.by(() => {
		const byId = new Map(workspace.pages.map((p) => [p.id, p]));
		const out: { id: string; title: string; icon: string | null }[] = [];
		const seen = new Set([pageId]);
		let next = byId.get(pageId)?.parent_id ?? parentId;
		while (next && !seen.has(next) && out.length < 25) {
			seen.add(next);
			const p = byId.get(next);
			if (!p) break;
			out.unshift({ id: p.id, title: p.title, icon: p.icon });
			next = p.parent_id;
		}
		return out;
	});
	const hidden = $derived(chain.slice(0, Math.max(0, chain.length - MAX_SHOWN)));
	const shown = $derived(chain.slice(-MAX_SHOWN));
</script>

{#if chain.length > 0}
	<nav aria-label="Breadcrumb" class="mb-1.5 min-w-0 text-xs text-muted" data-testid="breadcrumbs">
		<ol class="flex min-w-0 items-center gap-0.5 sm:gap-1">
			{#if hidden.length > 0}
				<li
					class="shrink-0 rounded-md px-1.5 py-0.5 text-muted"
					title={hidden.map((c) => c.title || 'Untitled').join(' / ')}
					data-testid="crumb-more"
				>
					<span aria-hidden="true">…</span>
					<span class="sr-only">{hidden.length} more parent pages</span>
				</li>
			{/if}
			{#each shown as c, i (c.id)}
				{#if i > 0 || hidden.length > 0}
					<li class="flex shrink-0 items-center text-muted/60" aria-hidden="true">
						<ChevronRight size={12} strokeWidth={2} />
					</li>
				{/if}
				<li class="min-w-0 {i === shown.length - 1 ? 'shrink' : 'shrink-[2]'}">
					<a
						href="/p/{c.id}"
						title={c.title || 'Untitled'}
						class={[
							'flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors duration-150 hover:bg-surface-alt hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
							i === shown.length - 1 ? 'font-medium text-text' : 'text-muted'
						]}
						data-testid="crumb"
					>
						{#if c.icon}<PageIcon icon={c.icon} />{/if}
						<span class="max-w-36 truncate sm:max-w-44">{c.title || 'Untitled'}</span>
					</a>
				</li>
			{/each}
		</ol>
	</nav>
{/if}
