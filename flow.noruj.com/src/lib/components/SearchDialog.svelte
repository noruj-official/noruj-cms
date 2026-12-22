<script lang="ts">
	import { Command, Dialog } from 'bits-ui';
	import { Search } from '@lucide/svelte';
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

	// Debounced search; a newer keystroke cancels the in-flight request.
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
						class="studio-dot-grid studio-popover fixed top-[11vh] left-1/2 z-85 w-[min(38rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-border text-text outline-none"
						data-testid="search-dialog"
					>
						<Command.Root label="Search pages and rows" shouldFilter={false} loop bind:value={selectedValue}>
							<div class="border-b border-border/80 px-3 py-2.5">
								<div class="relative flex items-center rounded-xl border border-border-strong bg-surface/90 transition-colors focus-within:border-text/45">
									<Search
										size={16}
										class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
										aria-hidden="true"
									/>
									<Command.Input
										bind:ref={input}
										bind:value={query}
										autocomplete="off"
										spellcheck="false"
										maxlength={200}
										placeholder="Search pages and project items…"
										class="w-full border-0 bg-transparent py-2.5 pr-4 pl-10 text-[15px] text-text placeholder:text-muted focus:ring-0 focus:outline-none"
										data-testid="search-input"
									/>
								</div>
							</div>

							<Command.List
								aria-label={searching ? 'Search results' : 'Recent pages'}
								class="max-h-[50vh] overflow-y-auto p-1.5"
								data-testid="search-results"
							>
								<Command.Viewport>
									{#if !searching && openedHits.length > 0}
										<p class="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase" data-testid="search-heading">Recent</p>
									{:else if !searching && editedHits.length > 0}
										<p class="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase" data-testid="search-heading">Recently edited</p>
									{/if}

									{#each items as hit, i (`${hit.type}:${hit.id}`)}
										{#if !searching && openedHits.length > 0 && editedHits.length > 0 && i === openedHits.length}
											<p class="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase" data-testid="search-heading">Recently edited</p>
										{/if}
										<Command.Item
											value="{hit.type}:{hit.id}"
											onSelect={() => void choose(hit)}
											class="flex w-full cursor-pointer items-start gap-2 rounded-lg px-3 py-2 text-left transition-colors outline-none data-[selected]:bg-surface-alt"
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
												<span class="mt-0.5 shrink-0 rounded bg-surface-alt px-1.5 text-[10px] text-muted">item</span>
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

						<div class="flex items-center justify-between border-t border-border/80 bg-surface/65 px-3.5 py-2 text-[11px] text-muted" aria-hidden="true">
							<span>↑↓ to move · Enter to open · Esc to close</span>
							<span>{loading ? 'Searching…' : ''}</span>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
