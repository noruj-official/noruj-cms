<script lang="ts">
	import { ArrowUp } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { relativeTime } from '#lib/relative-time.js';
	import type { PageSummary } from '#lib/schemas.js';
	import { filterByTitle, groupByRecency } from './grouping.js';
	import { focusRing, iconButton, rowActive } from './styles.js';

	// The "More" popover of the Favorites section: the favorites that did not fit, filterable, grouped by last edit.
	let {
		items,
		currentId,
		anchor,
		onclose,
		ontop
	}: {
		items: PageSummary[];
		currentId: string | null;
		anchor: DOMRect;
		onclose: () => void;
		/** Moves a favorite to the top of the list, where the sidebar shows it. */
		ontop: (id: string) => void;
	} = $props();

	let query = $state('');
	let filterInput: HTMLInputElement | null = null;
	const uid = $props.id();
	const groups = $derived(groupByRecency(filterByTitle(items, query)));
	const count = $derived(groups.reduce((n, g) => n + g.items.length, 0));

	const virtualAnchor = $derived({ getBoundingClientRect: () => anchor });

	// Down / Up move between the filter box and the links.
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		const stops = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('input, a[href]')];
		const i = stops.indexOf(document.activeElement as HTMLElement);
		const next = stops[Math.min(stops.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
		if (!next) return;
		e.preventDefault();
		next.focus();
	}

	function handleInteractOutside(e: PointerEvent) {
		const target = e.target as Element | null;
		if (target?.closest('[data-testid="favorites-more"]')) e.preventDefault(); // that button toggles the popover itself
	}
</script>

<Popover.Root
	open={true}
	onOpenChange={(next) => {
		if (!next) onclose();
	}}
>
	<Popover.Portal>
		<Popover.Content
			forceMount
			customAnchor={virtualAnchor}
			side="bottom"
			align="start"
			sideOffset={4}
			collisionPadding={8}
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				filterInput?.focus();
			}}
			onInteractOutside={handleInteractOutside}
		>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly|global={{ y: -6, duration: 150, easing: cubicOut }}
							class="z-50 flex max-h-[min(400px,var(--bits-popover-content-available-height,400px))] w-[min(20rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-surface text-text shadow-lg outline-none"
							aria-label="More favorites"
							data-testid="favorites-popover"
							{onkeydown}
						>
							<input
								{@attach (el) => {
									filterInput = el;
									return () => {
										if (filterInput === el) filterInput = null;
									};
								}}
								type="text"
								bind:value={query}
								placeholder="Filter favorites…"
								aria-label="Filter favorites"
								autocomplete="off"
								spellcheck="false"
								maxlength="100"
								class="w-full border-0 border-b border-border bg-transparent px-3 py-2 text-sm text-text placeholder:text-muted focus:ring-0 focus:outline-none"
								data-testid="favorites-filter"
							/>
							<div class="min-h-0 flex-1 overflow-y-auto p-1">
								{#each groups as g (g.id)}
									<div role="group" aria-labelledby="{uid}-{g.id}" data-testid="favorites-group" data-group={g.id}>
										<p id="{uid}-{g.id}" class="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{g.label}</p>
										{#each g.items as f (f.id)}
											<div class="group relative rounded-md hover:bg-surface-alt {currentId === f.id ? rowActive : ''}" data-testid="favorite-more-item">
												<a
													href="/p/{f.id}"
													class="flex items-center gap-1 rounded-md py-1.5 pr-9 pl-2 text-sm text-text focus-visible:ring-accent {focusRing}"
													aria-current={currentId === f.id ? 'page' : undefined}
													data-testid="favorite-more-link"
													onclick={onclose}
												>
													<PageIcon icon={f.icon} kind={f.kind} class="shrink-0" />
													<span class="min-w-0 flex-1 truncate">{f.title || 'Untitled'}</span>
													<span class="shrink-0 text-[11px] text-muted">{relativeTime(f.updated_at)}</span>
												</a>
												<button
													type="button"
													class="absolute top-1/2 right-1 -translate-y-1/2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:ring-accent {iconButton}"
													aria-label="Move {f.title || 'Untitled'} to the top of the favorites"
													title="Move to top"
													data-testid="favorite-more-top"
													onclick={() => ontop(f.id)}
												>
													<ArrowUp size={14} aria-hidden="true" />
												</button>
											</div>
										{/each}
									</div>
								{/each}
								{#if count === 0}
									<p class="px-3 py-4 text-center text-sm text-muted" data-testid="favorites-empty">No favorites match “{query.trim()}”.</p>
								{/if}
							</div>
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
