<script lang="ts">
	import { KanbanSquare } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import PageIcon from './PageIcon.svelte';

	/**
	 * "Linked from": the other documents that mention this page or hold it as a sub-page card. Loaded after the page
	 * opens; when nothing links here it renders nothing at all (no heading, no height), so the page never jumps.
	 */
	type Link = { id: string; title: string; icon: string | null; kind: 'doc' };
	type LinkedIssue = { rowId: string; databaseId: string; issueKey: string | null };
	// `quiet` (a database page): while nothing links here the whole block is absent from the page, not just empty.
	let { pageId, quiet = false, initialBacklinks }: { pageId: string; quiet?: boolean; initialBacklinks?: Link[] } = $props();

	const OPEN_KEY = 'flow:backlinks-open';

	let links = $state.raw<Link[]>(untrack(() => initialBacklinks ?? []));
	let linkedIssues = $state.raw<LinkedIssue[]>([]);
	let loaded = $state(untrack(() => initialBacklinks !== undefined));
	let open = $state(readOpen());

	function readOpen(): boolean {
		try {
			return typeof localStorage === 'undefined' || localStorage.getItem(OPEN_KEY) !== '0';
		} catch {
			return true;
		}
	}
	function toggle() {
		open = !open;
		try {
			localStorage.setItem(OPEN_KEY, open ? '1' : '0');
		} catch {
			/* storage blocked: the choice lasts until the page is left */
		}
	}

	// (Re)load whenever the page changes, unless SSR already supplied `initialBacklinks`.
	// A late answer for a page that is no longer shown is ignored.
	$effect(() => {
		const id = pageId;
		if (initialBacklinks !== undefined) {
			links = initialBacklinks;
			loaded = true;
			return;
		}
		let current = true;
		loaded = false;
		links = [];
		api<Link[]>(`/api/pages/${id}/backlinks`)
			.then((list) => {
				if (current) links = list;
			})
			.catch(() => {
				if (current) links = []; // a failed lookup shows nothing rather than an error on every page
			})
			.finally(() => {
				if (current) loaded = true;
			});
		return () => {
			current = false;
		};
	});

	// Lazy-load linked issues for this page; ignore errors so pages never fail.
	$effect(() => {
		const id = pageId;
		let current = true;
		linkedIssues = [];
		api<{ links: LinkedIssue[] }>(`/api/projects/links?pageId=${encodeURIComponent(id)}`)
			.then((res) => {
				if (current) linkedIssues = res.links ?? [];
			})
			.catch(() => {
				if (current) linkedIssues = [];
			});
		return () => {
			current = false;
		};
	});

	// Titles and icons follow the sidebar list (a rename shows at once); a page that has since been trashed drops out.
	const shown = $derived(
		links.flatMap((l) => {
			const live = workspace.byId(l.id);
			if (workspace.loaded && !live) return [];
			return [{ id: l.id, title: live?.title ?? l.title, icon: live ? live.icon : l.icon, kind: l.kind }];
		})
	);
</script>

{#if !quiet || shown.length > 0 || linkedIssues.length > 0}
<div data-testid="backlinks" data-page={pageId} data-state={!loaded ? 'loading' : shown.length > 0 ? 'ready' : 'empty'}>
	{#if shown.length > 0}
		<section class="mt-10 border-t border-neutral-200 pt-3 dark:border-neutral-800" aria-label="Linked from">
			<h2 class="text-sm font-medium">
				<button
					type="button"
					class="-ml-1 flex items-center gap-1.5 rounded-md px-1 py-0.5 text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
					aria-expanded={open}
					aria-controls="backlinks-list"
					onclick={toggle}
					data-testid="backlinks-toggle"
				>
					<span class="inline-block w-3 text-xs transition-transform motion-reduce:transition-none {open ? 'rotate-90' : ''}" aria-hidden="true">▸</span>
					Linked from
					<span class="rounded-full bg-neutral-100 px-1.5 text-xs text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300" data-testid="backlinks-count">{shown.length}</span>
				</button>
			</h2>
			{#if open}
				<ul id="backlinks-list" class="mt-1 space-y-0.5" data-testid="backlinks-list">
					{#each shown as link (link.id)}
						<li>
							<a
								href="/p/{link.id}"
								class="flex items-center gap-2 rounded-md px-2 py-1 text-sm text-neutral-800 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
								data-testid="backlink"
								data-page-id={link.id}
							>
								<PageIcon icon={link.icon} kind={link.kind} class="shrink-0" />
								<span class="truncate">{link.title || 'Untitled'}</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}

	{#if linkedIssues.length > 0}
		<section class="mt-6 border-t border-border pt-3" aria-label="Linked issues" data-testid="linked-issues">
			<h2 class="flex items-center gap-1.5 text-sm font-medium text-muted">
				<KanbanSquare size={14} aria-hidden="true" />
				Linked issues
				<span class="rounded-full bg-surface-alt px-1.5 text-xs text-muted" data-testid="linked-issues-count">{linkedIssues.length}</span>
			</h2>
			<ul class="mt-1.5 space-y-1" data-testid="linked-issues-list">
				{#each linkedIssues as issue (issue.rowId)}
					<li>
						<a
							href="/p/{issue.databaseId}"
							class="flex items-center gap-2 rounded-md px-2 py-1 text-sm text-text transition-colors hover:bg-surface-alt"
							data-testid="linked-issue"
							data-row-id={issue.rowId}
						>
							<span class="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-xs font-medium text-accent">
								{issue.issueKey ?? 'Issue'}
							</span>
							<span class="truncate text-xs text-muted">
								{workspace.byId(issue.databaseId)?.title || 'Open database'}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
{/if}
