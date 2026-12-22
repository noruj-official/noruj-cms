<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { fold } from '#lib/search-text.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { getTree } from './controller.svelte.js';
	import { subtreeIds } from './drop.js';
	import { describeError } from './errors.js';

	const ctl = getTree();
	const uid = $props.id();

	type Option = { id: string | null; title: string; icon: string | null; depth: number; path: string; current: boolean };

	let query = $state('');
	let active = $state(0);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let input = $state<HTMLInputElement | null>(null);

	const moving = $derived(ctl.moving ? workspace.byId(ctl.moving) : undefined);
	const isOpen = $derived(Boolean(ctl.moving && moving));

	const options = $derived.by<Option[]>(() => {
		const m = moving;
		if (!m) return [];
		const words = fold(query.trim()).split(/\s+/).filter(Boolean);
		const matches = (text: string) => words.every((w) => fold(text).includes(w));
		const excluded = subtreeIds((p) => workspace.childrenOf(p), m.id);
		const out: Option[] = [];
		if (matches('Top level')) out.push({ id: null, title: 'Top level', icon: '🏠', depth: 0, path: '', current: m.parent_id === null });
		const stack = workspace.childrenOf(null).map((p) => ({ p, depth: 0, path: '' })).reverse();
		for (let guard = 0; stack.length && guard < 200_000; guard++) {
			const { p, depth, path } = stack.pop()!;
			if (p.kind !== 'doc' || excluded.has(p.id)) continue;
			const title = p.title || 'Untitled';
			if (matches(`${path} ${title}`)) {
				out.push({ id: p.id, title, icon: p.icon, depth: words.length ? 0 : depth, path, current: m.parent_id === p.id });
			}
			const here = path ? `${path} / ${title}` : title;
			for (const c of workspace.childrenOf(p.id).slice().reverse()) stack.push({ p: c, depth: depth + 1, path: here });
		}
		return out;
	});

	let lastFor: string | null = null;
	$effect(() => {
		const id = ctl.moving;
		if (id && id !== lastFor) {
			untrack(() => {
				query = '';
				error = null;
				busy = false;
				active = firstEnabled();
			});
		}
		lastFor = id;
	});

	$effect(() => {
		if (ctl.moving && workspace.loaded && !workspace.byId(ctl.moving)) ctl.moving = null;
	});

	function firstEnabled(from = 0): number {
		const i = options.findIndex((o, k) => k >= from && !o.current);
		return i === -1 ? 0 : i;
	}

	const activeIndex = $derived(Math.min(active, Math.max(0, options.length - 1)));

	$effect(() => {
		if (ctl.moving) document.getElementById(`${uid}-opt-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
	});

	async function choose(o: Option | undefined) {
		const m = moving;
		if (!o || o.current || busy || !m) return;
		busy = true;
		error = null;
		try {
			await workspace.move(m.id, { parent_id: o.id });
			ctl.closePicker();
		} catch (e) {
			error = describeError(e);
		} finally {
			busy = false;
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			if (options.length) active = (activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			void choose(options[activeIndex]);
		} else if (e.key === 'Tab') {
			e.preventDefault();
		}
	}
</script>

<Dialog.Root
	open={isOpen}
	onOpenChange={(v) => {
		if (!v) ctl.closePicker();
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
				{#if open && moving}
					<div
						{...props}
						aria-label="Move “{moving.title || 'Untitled'}” to"
						transition:fly={{ y: -10, duration: 180, easing: cubicOut }}
						class="fixed top-[12vh] left-1/2 z-85 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface text-text shadow-2xl outline-none"
						data-testid="move-dialog"
					>
						<div class="px-4 pt-3 text-xs text-muted">Move “{moving.title || 'Untitled'}” to…</div>
						<input
							bind:this={input}
							bind:value={query}
							oninput={() => (active = firstEnabled())}
							{onkeydown}
							type="text"
							role="combobox"
							aria-expanded="true"
							aria-controls="{uid}-list"
							aria-activedescendant={options.length ? `${uid}-opt-${activeIndex}` : undefined}
							aria-autocomplete="list"
							aria-label="Search destinations"
							autocomplete="off"
							spellcheck="false"
							maxlength="200"
							placeholder="Search pages…"
							class="w-full border-0 border-b border-border bg-transparent px-4 py-2 text-base text-text focus:ring-0"
							data-testid="move-search"
						/>

						<div id="{uid}-list" role="listbox" aria-label="Destinations" class="max-h-[50vh] overflow-y-auto p-1" data-testid="move-options">
							{#each options as o, i (o.id ?? 'root')}
								<button
									type="button"
									id="{uid}-opt-{i}"
									role="option"
									aria-selected={i === activeIndex}
									aria-disabled={o.current}
									tabindex="-1"
									class={[
										'flex w-full items-center gap-2 rounded-lg py-1.5 pr-3 text-left text-sm transition-colors',
										{ 'bg-surface-alt': i === activeIndex, 'cursor-default opacity-60': o.current, 'cursor-pointer': !o.current }
									]}
									style="padding-left: {12 + o.depth * 14}px"
									onmousemove={() => (active = i)}
									onclick={() => choose(o)}
									data-testid="move-option"
									data-dest={o.id ?? 'root'}
								>
									<PageIcon icon={o.icon} class="shrink-0" />
									<span class="min-w-0 flex-1 truncate">
										{o.title}{#if o.path}<span class="ml-2 text-xs text-muted">{o.path}</span>{/if}
									</span>
									{#if o.current}<span class="shrink-0 text-xs text-muted">current</span>{/if}
								</button>
							{:else}
								<p class="px-3 py-6 text-center text-sm text-muted" data-testid="move-empty">No matching pages</p>
							{/each}
						</div>

						{#if error}
							<p role="alert" class="border-t border-border px-4 py-2 text-sm text-red-600 dark:text-red-400" data-testid="move-error">{error}</p>
						{/if}
						<div class="flex items-center justify-between border-t border-border px-3 py-1.5 text-[11px] text-muted" aria-hidden="true">
							<span>↑↓ to choose · Enter to move · Esc to cancel</span>
							<span>{busy ? 'Moving…' : ''}</span>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
