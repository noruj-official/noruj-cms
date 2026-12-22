<script lang="ts">
	import { Dialog } from 'bits-ui';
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
	let active = $state(0);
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
		active = 0;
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
				active = 0;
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

	$effect(() => {
		if (workspace.searchOpen) {
			document.getElementById(`search-hit-${active}`)?.scrollIntoView({ block: 'nearest' });
		}
	});

	async function choose(hit: SearchHit | undefined) {
		if (!hit) return;
		close();
		await goto(hit.row_id ? `/p/${hit.page_id}?row=${hit.row_id}` : `/p/${hit.page_id}`);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			if (items.length === 0) return;
			active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			void choose(items[active]);
		} else if (e.key === 'Tab') {
			e.preventDefault();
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
						transition:fade={{ duration: 150 }}
						class="fixed inset-0 z-80 bg-black/45 backdrop-blur-[4px]"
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
						transition:fly={{ y: -10, duration: 180, easing: cubicOut }}
						class="fixed top-[12vh] left-1/2 z-85 w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface text-text shadow-2xl outline-none"
						data-testid="search-dialog"
					>
						<div class="relative border-b border-border">
							<Search
								size={16}
								class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
								aria-hidden="true"
							/>
							<input
								bind:this={input}
								bind:value={query}
								{onkeydown}
								type="text"
								role="combobox"
								aria-expanded="true"
								aria-controls="search-results"
								aria-activedescendant={items.length ? `search-hit-${active}` : undefined}
								aria-autocomplete="list"
								autocomplete="off"
								spellcheck="false"
								maxlength="200"
								placeholder="Search pages and database rows…"
								class="w-full border-0 bg-transparent py-3 pr-4 pl-11 text-base text-text focus:ring-0"
								data-testid="search-input"
							/>
						</div>

						<div
							id="search-results"
							role="listbox"
							aria-label={searching ? 'Search results' : 'Recent pages'}
							class="max-h-[50vh] overflow-y-auto p-1"
							data-testid="search-results"
						>
							{#if !searching && openedHits.length > 0}
								<p class="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase" data-testid="search-heading">Recent</p>
							{:else if !searching && editedHits.length > 0}
								<p class="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase" data-testid="search-heading">Recently edited</p>
							{/if}
							{#each items as hit, i (hit.type + hit.id)}
								{#if !searching && openedHits.length > 0 && editedHits.length > 0 && i === openedHits.length}
									<p class="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase" data-testid="search-heading">Recently edited</p>
								{/if}
								<button
									type="button"
									id="search-hit-{i}"
									role="option"
									aria-selected={i === active}
									tabindex="-1"
									class={[
										'flex w-full cursor-pointer items-start gap-2 rounded-lg px-3 py-2 text-left transition-colors',
										{ 'bg-surface-alt': i === active }
									]}
									onmousemove={() => (active = i)}
									onclick={() => choose(hit)}
									data-testid="search-hit"
									data-hit-type={hit.type}
								>
									<PageIcon icon={hit.icon} kind={hit.kind === 'database' ? 'database' : 'doc'} class="mt-0.5 shrink-0" />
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
										<span class="mt-0.5 shrink-0 rounded bg-surface-alt px-1.5 text-[10px] text-muted">row</span>
									{/if}
								</button>
							{/each}

							{#if error}
								<p role="alert" class="px-3 py-3 text-sm text-red-600 dark:text-red-400" data-testid="search-error">{error}</p>
							{:else if searching && !loading && items.length === 0}
								<p class="px-3 py-6 text-center text-sm text-muted" data-testid="search-empty">No results for “{query.trim()}”</p>
							{:else if !searching && items.length === 0}
								<p class="px-3 py-6 text-center text-sm text-muted">Nothing here yet. Create a page to get started.</p>
							{/if}
						</div>

						<div class="flex items-center justify-between border-t border-border px-3 py-1.5 text-[11px] text-muted" aria-hidden="true">
							<span>↑↓ to move · Enter to open · Esc to close</span>
							<span>{loading ? 'Searching…' : ''}</span>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
