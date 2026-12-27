<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		FilePlus2,
		Globe,
		Image as ImageIcon,
		Inbox,
		KanbanSquare,
		Layers,
		Tag
	} from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { createGettingStarted } from '#lib/components/shell/getting-started.js';
	import { describeError } from '#lib/components/tree/errors.js';
	import { relativeTime } from '#lib/relative-time.js';
	import type { Page, PageSummary } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Cards list this many pages. */
	const SHOWN = 6;

	const empty = $derived(workspace.loaded && workspace.pages.length === 0);
	const opened = $derived(workspace.recentPages.slice(0, SHOWN));
	const edited = $derived(
		[...workspace.pages].sort((a, b) => b.updated_at - a.updated_at).slice(0, SHOWN)
	);
	const recent = $derived(opened.length > 0 ? opened : edited);
	const favorites = $derived(workspace.favorites.slice(0, SHOWN));
	const hour = new Date().getHours();
	const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

	let busy = $state<'doc' | 'lab' | 'project' | 'tour' | null>(null);
	let failure = $state<string | null>(null);

	const labStats = $derived(data.labStats);

	async function start(what: 'doc' | 'lab' | 'project' | 'tour') {
		if (busy) return;
		busy = what;
		failure = null;
		try {
			if (what === 'tour') {
				await createGettingStarted();
			} else if (what === 'lab') {
				const page = await api<Page>('/api/pages', {
					method: 'POST',
					json: { kind: 'doc', parent_id: null }
				});
				const { cover_key: _c, content: _b, schema: _s, trashed_at: _t, created_at: _a, ...summary } = page;
				if (!workspace.pages.some((p) => p.id === page.id)) {
					workspace.pages = [...workspace.pages, summary];
				}
				await goto(`/p/${page.id}?publish=1`);
			} else {
				await workspace.create(what);
			}
		} catch (e) {
			failure = describeError(e);
		} finally {
			busy = null;
		}
	}

	const tile =
		'group flex cursor-pointer flex-col rounded-2xl border border-border bg-surface p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-alt/40 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60';
	const labTile =
		'group flex cursor-pointer flex-col rounded-2xl border border-accent/25 bg-accent-soft/20 p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/55 hover:bg-accent-soft/35 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60';
	const link =
		'flex items-center gap-2.5 px-4 py-2.5 text-[13.5px] transition-colors duration-150 hover:bg-surface-alt/75 focus-visible:bg-surface-alt focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2';
	const statCard =
		'flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-alt/50';
</script>

{#snippet card(testid: string, title: string, items: PageSummary[], linkId: string, hint: string)}
	<section class="min-w-0" aria-labelledby="{testid}-h" data-testid={testid}>
		<h2 id="{testid}-h" class="mb-2.5 text-[11px] font-medium tracking-[0.06em] text-muted/80 uppercase">
			{title}
		</h2>
		{#if items.length}
			<ul class="m-0 list-none divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-xs">
				{#each items as p (p.id)}
					<li>
						<a href="/p/{p.id}" class={link} data-testid={linkId}>
							<PageIcon icon={p.icon} kind={p.kind} class="shrink-0" />
							<span class="min-w-0 flex-1 truncate font-medium">{p.title || 'Untitled'}</span>
							<span class="hidden shrink-0 text-xs text-muted tabular-nums sm:inline">
								{relativeTime(p.updated_at)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-7 text-center text-sm text-muted">
				{hint}
			</p>
		{/if}
	</section>
{/snippet}

<div class="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
	<div class="studio-dot-grid -mx-4 -mt-8 mb-8 border-b border-border px-4 pt-10 pb-8 sm:-mx-6 sm:-mt-12 sm:px-6 sm:pt-14 sm:pb-10">
		<p class="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">{data.appName}</p>
		<h1 class="mt-2 font-serif text-4xl font-normal tracking-tight text-text sm:text-5xl" data-testid="greeting">
			{greeting}, {data.user?.name?.split(' ')[0] ?? 'there'}
		</h1>
		<p class="mt-2 max-w-xl text-sm leading-relaxed text-muted">
			Docs, projects, issues, and headless publishing — all in one calm studio.
		</p>
	</div>

	{#if labStats}
		<div class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="{data.siteHost} CMS overview">
			<a href="/web" class={statCard}>
				<span class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
					<Layers size={16} aria-hidden="true" />
				</span>
				<div class="min-w-0">
					<p class="text-lg font-bold leading-tight tabular-nums">{labStats.routes}</p>
					<p class="truncate text-xs text-muted">Site routes</p>
				</div>
			</a>
			<a href="/web/content" class={statCard}>
				<span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-text">
					<Globe size={16} aria-hidden="true" />
				</span>
				<div class="min-w-0">
					<p class="text-lg font-bold leading-tight tabular-nums">{labStats.published}</p>
					<p class="truncate text-xs text-muted">Live · {labStats.drafts} draft</p>
				</div>
			</a>
			<a href="/web/categories" class={statCard}>
				<span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-text">
					<Tag size={16} aria-hidden="true" />
				</span>
				<div class="min-w-0">
					<p class="text-lg font-bold leading-tight tabular-nums">{labStats.categories}</p>
					<p class="truncate text-xs text-muted">{data.categoryLabels?.plural ?? 'Categories'}</p>
				</div>
			</a>
			<a href="/web/media" class={statCard}>
				<span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-text">
					<ImageIcon size={16} aria-hidden="true" />
				</span>
				<div class="min-w-0">
					<p class="text-lg font-bold leading-tight tabular-nums">{labStats.media}</p>
					<p class="truncate text-xs text-muted">Media files</p>
				</div>
			</a>
			<a href="/web/inbox" class={statCard}>
				<span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-text">
					<Inbox size={16} aria-hidden="true" />
				</span>
				<div class="min-w-0">
					<p class="text-lg font-bold leading-tight tabular-nums">{labStats.inbox}</p>
					<p class="truncate text-xs text-muted">Inbox</p>
				</div>
			</a>
		</div>
	{/if}

	{#if failure}
		<p role="alert" class="mt-4 rounded-lg bg-red-600/10 px-3 py-2 text-sm text-red-700 dark:text-red-400" data-testid="home-error">
			{failure}
		</p>
	{/if}

	{#if empty}
		<section class="mt-8 rounded-2xl border border-dashed border-border bg-surface px-5 py-10 text-center sm:px-10" aria-labelledby="empty-h" data-testid="home-empty">
			<span class="mx-auto grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
				<FilePlus2 size={26} aria-hidden="true" />
			</span>
			<h2 id="empty-h" class="mt-4 text-lg font-semibold">Your workspace is empty</h2>
			<p class="mx-auto mt-1 max-w-md text-sm text-muted">
				Start with a page for notes and Lab docs, or a project to track tasks and issues as a table or kanban board.
			</p>
			<div class="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
				<button type="button" class="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60" disabled={busy !== null} onclick={() => start('doc')} data-testid="home-new-page">
					New page
				</button>
				<button type="button" class="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-surface-alt disabled:opacity-60" disabled={busy !== null} onclick={() => start('project')} data-testid="home-new-database">
					New project
				</button>
			</div>
			<div class="mx-auto mt-8 max-w-sm border-t border-border pt-5">
				<p class="text-sm text-muted">
					Want a guided start? This creates one ordinary page that explains the basics. You can delete it at any time.
				</p>
				<button type="button" class="mt-3 cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface-alt disabled:opacity-60" disabled={busy !== null} onclick={() => start('tour')} data-testid="home-getting-started">
					Create a Getting started page
				</button>
			</div>
		</section>
	{:else}
		<div class="mt-8 grid gap-4 sm:grid-cols-2">
			<button type="button" class={tile} disabled={busy !== null} onclick={() => start('doc')} data-testid="home-new-page">
				<span class="grid size-10 place-items-center rounded-xl border border-border bg-surface-alt text-text">
					<FilePlus2 size={18} aria-hidden="true" />
				</span>
				<div class="mt-4 text-[15px] font-semibold tracking-tight">New page</div>
				<div class="mt-1 text-[13px] leading-relaxed text-muted">Write notes, docs, or articles. Publish directly to any section on <span class="font-mono text-text">{data.siteHost}</span> when ready.</div>
				<span class="mt-5 inline-flex w-full items-center justify-center rounded-lg bg-text px-3 py-2 text-[13px] font-medium text-bg transition-opacity group-hover:opacity-90">
					Create page
				</span>
			</button>
			<button type="button" class={labTile} disabled={busy !== null} onclick={() => start('project')} data-testid="home-new-database">
				<span class="grid size-10 place-items-center rounded-xl border border-accent/25 bg-accent-soft text-accent">
					<KanbanSquare size={18} aria-hidden="true" />
				</span>
				<div class="mt-4 text-[15px] font-semibold tracking-tight">New project</div>
				<div class="mt-1 text-[13px] leading-relaxed text-muted">A complete workspace with table, board, calendar, sprints, and full pages inside every row.</div>
				<span class="mt-5 inline-flex w-full items-center justify-center rounded-lg border border-accent/35 bg-surface px-3 py-2 text-[13px] font-medium text-text transition-colors group-hover:border-accent/60">
					Create project
				</span>
			</button>
		</div>

		{#if workspace.loaded}
			<div class="mt-8 grid gap-6 md:grid-cols-2">
				{@render card('home-recent', opened.length > 0 ? 'Recent' : 'Recently edited', recent, 'home-recent-link', 'Pages you open show up here.')}
				{@render card('home-favorites', 'Favorites', favorites, 'home-favorite-link', 'Star a page and it is kept here.')}
			</div>
		{:else}
			<div class="mt-8 grid gap-6 md:grid-cols-2" aria-hidden="true">
				<div class="h-40 animate-pulse rounded-xl bg-surface-alt"></div>
				<div class="h-40 animate-pulse rounded-xl bg-surface-alt"></div>
			</div>
		{/if}
	{/if}
</div>
