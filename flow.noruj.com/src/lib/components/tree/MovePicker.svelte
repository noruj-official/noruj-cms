<script lang="ts">
	import { Command, Dialog } from 'bits-ui';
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

	type Option = { id: string | null; title: string; icon: string | null; depth: number; path: string; current: boolean };

	let query = $state('');
	let selectedValue = $state('');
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
			if (excluded.has(p.id)) continue;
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
				const first = options.find((o) => !o.current);
				selectedValue = first ? (first.id ?? 'root') : '';
			});
		}
		lastFor = id;
	});

	$effect(() => {
		if (ctl.moving && workspace.loaded && !workspace.byId(ctl.moving)) ctl.moving = null;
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
						<Command.Root label="Move destination" shouldFilter={false} loop bind:value={selectedValue}>
							<Command.Input
								bind:ref={input}
								bind:value={query}
								aria-label="Search destinations"
								autocomplete="off"
								spellcheck="false"
								maxlength={200}
								placeholder="Search pages…"
								class="w-full border-0 border-b border-border bg-transparent px-4 py-2 text-base text-text placeholder:text-muted focus:ring-0 focus:outline-none"
								data-testid="move-search"
							/>

							<Command.List aria-label="Destinations" class="max-h-[50vh] overflow-y-auto p-1" data-testid="move-options">
								<Command.Viewport>
									{#each options as o (o.id ?? 'root')}
										<Command.Item
											value={o.id ?? 'root'}
											disabled={o.current}
											onSelect={() => void choose(o)}
											class={[
												'flex w-full items-center gap-2 rounded-lg py-1.5 pr-3 text-left text-sm transition-colors outline-none',
												o.current ? 'cursor-default opacity-60' : 'cursor-pointer data-[selected]:bg-surface-alt'
											]}
											style="padding-left: {12 + o.depth * 14}px"
											data-testid="move-option"
											data-dest={o.id ?? 'root'}
										>
											<PageIcon icon={o.icon} class="shrink-0" />
											<span class="min-w-0 flex-1 truncate">
												{o.title}{#if o.path}<span class="ml-2 text-xs text-muted">{o.path}</span>{/if}
											</span>
											{#if o.current}<span class="shrink-0 text-xs text-muted">current</span>{/if}
										</Command.Item>
									{:else}
										<Command.Empty forceMount class="px-3 py-6 text-center text-sm text-muted" data-testid="move-empty">
											No matching pages
										</Command.Empty>
									{/each}
								</Command.Viewport>
							</Command.List>
						</Command.Root>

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
