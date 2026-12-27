<script lang="ts">
	import { Command, Dialog } from 'bits-ui';
	import { CornerDownLeft, Database, FilePlus2, Globe, Search, Settings } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { api } from '#lib/api.js';
	import { parseQuery, segments } from '#lib/search-text.js';
	import type { PageSummary, SearchHit } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';

	let query = $state('');
	let hits = $state<SearchHit[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let selectedValue = $state('');
	let input = $state<HTMLInputElement | null>(null);

	const terms = $derived(parseQuery(query));
	const searching = $derived(terms.length > 0);

	const OPENED_SHOWN = 5;
	const LIST_SIZE = 8;
	const asHit = (p: PageSummary): SearchHit => ({
		type: 'page',
		id: p.id,
		page_id: p.id,
		kind: p.kind,
		title: p.title,
		icon: p.icon,
		context: null,
		snippet: ''
	});
	const openedHits = $derived(workspace.recentPages.slice(0, OPENED_SHOWN));
	const editedHits = $derived.by(() => {
		const seen = new Set(openedHits.map((p) => p.id));
		return workspace.pages
			.filter((p) => !seen.has(p.id))
			.sort((a, b) => b.updated_at - a.updated_at)
			.slice(0, LIST_SIZE - openedHits.length);
	});
	const recent = $derived<SearchHit[]>([...openedHits, ...editedHits].map(asHit));
	const items = $derived(searching ? hits : recent);

	function close() {
		workspace.searchOpen = false;
	}

	function resetState() {
		query = '';
		hits = [];
		error = null;
		selectedValue = '';
		loading = false;
	}

	$effect(() => {
		if (!workspace.searchOpen) return;
		const q = query.trim();
		if (parseQuery(q).length === 0) {
			hits = [];
			loading = false;
			error = null;
			return;
		}
		loading = true;
		const ctrl = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const found = await api<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}`, {
					signal: ctrl.signal
				});
				hits = found;
				error = null;
				selectedValue = found[0] ? `${found[0].type}:${found[0].id}` : '';
			} catch (e) {
				if (ctrl.signal.aborted) return;
				hits = [];
				error = e instanceof Error ? e.message : 'Search failed';
			} finally {
				if (!ctrl.signal.aborted) loading = false;
			}
		}, 150);
		return () => {
			clearTimeout(timer);
			ctrl.abort();
		};
	});

	async function choose(hit: SearchHit) {
		close();
		await goto(hit.row_id ? `/p/${hit.page_id}?row=${hit.row_id}` : `/p/${hit.page_id}`);
	}

	async function runQuick(action: 'doc' | 'project' | 'site' | 'settings') {
		close();
		if (action === 'doc' || action === 'project') {
			await workspace.create(action);
		} else if (action === 'site') {
			await goto('/site');
		} else {
			await goto('/settings');
		}
	}

	const label = (h: SearchHit) => h.title || 'Untitled';
</script>

<Dialog.Root
	bind:open={workspace.searchOpen}
	onOpenChange={(v) => {
		if (v) resetState();
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fade={{ duration: 160 }}
						class="fixed inset-0 z-80 bg-black/55 backdrop-blur-[6px]"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content
			forceMount
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				input?.focus();
			}}
		>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						aria-label="Search"
						transition:fly={{ y: -12, duration: 200, easing: cubicOut }}
						class="studio-popover fixed top-[10vh] left-1/2 z-85 w-[min(40rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-border text-text outline-none"
						data-testid="search-dialog"
					>
						<Command.Root label="Search pages and rows" shouldFilter={false} loop bind:value={selectedValue}>
							<div class="border-b border-border/80 p-3">
								<div class="relative flex items-center rounded-full border border-border bg-surface-alt/70 transition-colors focus-within:border-border-strong focus-within:bg-surface">
									<Search
										size={16}
										class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
										aria-hidden="true"
									/>
									<Command.Input
										bind:ref={input}
										bind:value={query}
										autocomplete="off"
										spellcheck="false"
										maxlength={200}
										placeholder="Search pages, projects, or jump anywhere…"
										class="w-full border-0 bg-transparent py-2.5 pr-4 pl-11 text-[15px] text-text placeholder:text-muted focus:ring-0 focus:outline-none"
										data-testid="search-input"
									/>
								</div>
							</div>

							<Command.List
								aria-label={searching ? 'Search results' : 'Quick actions and recent pages'}
								class="max-h-[54vh] overflow-y-auto p-2"
								data-testid="search-results"
							>
								<Command.Viewport>
									{#if !searching}
										<p class="px-3 pt-1.5 pb-1 text-[10.5px] font-semibold tracking-[0.07em] text-muted uppercase">Quick actions</p>
										<div class="mb-2 space-y-0.5">
											<Command.Item
												value="action:new-doc"
												onSelect={() => void runQuick('doc')}
												class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors outline-none data-[selected]:bg-surface-alt"
											>
												<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"><FilePlus2 size={14} aria-hidden="true" /></span>
												<span class="flex-1 font-medium text-text">New page</span>
											</Command.Item>
											<Command.Item
												value="action:new-project"
												onSelect={() => void runQuick('project')}
												class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors outline-none data-[selected]:bg-surface-alt"
											>
												<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-500/12 text-blue-600 dark:text-blue-400"><Database size={14} aria-hidden="true" /></span>
												<span class="flex-1 font-medium text-text">New project</span>
											</Command.Item>
											<Command.Item
												value="action:publishing"
												onSelect={() => void runQuick('site')}
												class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors outline-none data-[selected]:bg-surface-alt"
											>
												<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"><Globe size={14} aria-hidden="true" /></span>
												<span class="flex-1 font-medium text-text">Open Publishing</span>
											</Command.Item>
											<Command.Item
												value="action:settings"
												onSelect={() => void runQuick('settings')}
												class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors outline-none data-[selected]:bg-surface-alt"
											>
												<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted"><Settings size={14} aria-hidden="true" /></span>
												<span class="flex-1 font-medium text-text">Settings &amp; Theme</span>
											</Command.Item>
										</div>
									{/if}

									{#if !searching && openedHits.length > 0}
										<p class="px-3 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.07em] text-muted uppercase" data-testid="search-heading">Recents</p>
									{:else if !searching && editedHits.length > 0}
										<p class="px-3 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.07em] text-muted uppercase" data-testid="search-heading">Recently edited</p>
									{/if}

									{#each items as hit, i (`${hit.type}:${hit.id}`)}
										{#if !searching && openedHits.length > 0 && editedHits.length > 0 && i === openedHits.length}
											<p class="px-3 pt-3 pb-1 text-[10.5px] font-semibold tracking-[0.07em] text-muted uppercase" data-testid="search-heading">Recently edited</p>
										{/if}
										<Command.Item
											value="{hit.type}:{hit.id}"
											onSelect={() => void choose(hit)}
											class="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors outline-none data-[selected]:bg-surface-alt"
											data-testid="search-hit"
											data-hit-type={hit.type}
										>
											<PageIcon icon={hit.icon} kind={hit.kind === 'project' ? 'project' : 'doc'} class="mt-0.5 shrink-0" />
											<span class="min-w-0 flex-1">
												<span class="block truncate text-sm font-medium">
													{#each segments(label(hit), terms) as s, k (k)}{#if s.hit}<mark class="rounded bg-accent-soft px-0.5 text-inherit">{s.text}</mark>{:else}{s.text}{/if}{/each}
												</span>
												{#if hit.context}
													<span class="block truncate text-xs text-muted">in {hit.context}</span>
												{/if}
												{#if hit.snippet}
													<span class="block truncate text-xs text-muted">
														{#each segments(hit.snippet, terms) as s, k (k)}{#if s.hit}<mark class="rounded bg-accent-soft px-0.5 text-inherit">{s.text}</mark>{:else}{s.text}{/if}{/each}
													</span>
												{/if}
											</span>
											{#if hit.type === 'row'}
												<span class="mt-0.5 shrink-0 rounded-full bg-surface-alt px-2 py-0.5 text-[10px] font-medium text-muted">item</span>
											{/if}
										</Command.Item>
									{/each}

									{#if error}
										<p role="alert" class="px-3 py-3 text-sm text-red-600 dark:text-red-400" data-testid="search-error">{error}</p>
									{:else if searching && !loading && items.length === 0}
										<Command.Empty forceMount class="px-3 py-6 text-center text-sm text-muted" data-testid="search-empty">
											No results for “{query.trim()}”
										</Command.Empty>
									{:else if !searching && items.length === 0}
										<p class="px-3 py-6 text-center text-sm text-muted">Nothing here yet. Create a page to get started.</p>
									{/if}
								</Command.Viewport>
							</Command.List>
						</Command.Root>

						<div class="flex items-center justify-between border-t border-border/80 bg-surface-alt/45 px-4 py-2 text-[11px] text-muted" aria-hidden="true">
							<div class="flex items-center gap-4">
								<span class="inline-flex items-center gap-1.5">
									<kbd class="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-text">↑↓</kbd>
									Navigate
								</span>
								<span class="inline-flex items-center gap-1.5">
									<kbd class="inline-flex items-center rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-text"><CornerDownLeft size={10} /></kbd>
									Select
								</span>
								<span class="inline-flex items-center gap-1.5">
									<kbd class="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-text">ESC</kbd>
									Close
								</span>
							</div>
							<span>{loading ? 'Searching…' : ''}</span>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
