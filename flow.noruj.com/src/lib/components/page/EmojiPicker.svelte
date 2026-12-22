<script lang="ts">
	import { Popover, Tabs } from 'bits-ui';
	import { untrack, type Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { uploadImage } from '#lib/api.js';
	import { fileIcon, MAX_ICON_BYTES, parseIcon } from '#lib/page-icon.js';
	import { EMOJI_CATEGORIES, EMOJIS, randomEmoji, searchEmoji } from './emoji-data.js';
	import PageIcon from './PageIcon.svelte';

	const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	// `onpick` receives an emoji, `file:<key>` (an uploaded image) or null (remove the icon).
	let {
		open = true,
		current,
		trigger,
		ontoggle,
		onpick,
		onclose
	}: {
		open?: boolean;
		current: string | null;
		trigger?: Snippet<[{ props: Record<string, unknown> }]>;
		ontoggle?: () => void;
		onpick: (icon: string | null) => void;
		onclose: () => void;
	} = $props();

	const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];
	const TABS = [
		['emoji', 'Emoji'],
		['upload', 'Upload']
	] as const;
	let tab = $state<'emoji' | 'upload'>(untrack(() => (parseIcon(current)?.kind === 'file' ? 'upload' : 'emoji')));
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);
	let dragging = $state(false);
	let fileInput = $state<HTMLInputElement>();
	let uploadBtn = $state<HTMLButtonElement>();
	const hasImage = $derived(parseIcon(current)?.kind === 'file');

	let query = $state('');
	let active = $state(0); // index into `shown` that owns the roving tab stop
	let scroller = $state<HTMLDivElement>();
	let search = $state<HTMLInputElement>();

	let anchorMarker = $state<HTMLSpanElement | null>(null);
	const anchorEl = $derived.by(() => {
		if (trigger || !anchorMarker) return undefined;
		const prev = anchorMarker.previousElementSibling;
		return (prev instanceof HTMLElement ? prev : anchorMarker.parentElement) ?? undefined;
	});

	const results = $derived(searchEmoji(query));
	const searching = $derived(query.trim() !== '');
	// Browsing shows every category in order (one scrollable list with headings); searching shows a flat result list.
	const groups = $derived(
		searching ? [{ name: 'Results', items: results }] : EMOJI_CATEGORIES.map((name) => ({ name, items: EMOJIS.filter((e) => e.category === name) }))
	);
	const shown = $derived(groups.flatMap((g) => g.items));

	const buttons = () => [...(scroller?.querySelectorAll<HTMLButtonElement>('[data-emoji]') ?? [])];

	function handleOpenChange(next: boolean) {
		if (next) {
			tab = parseIcon(current)?.kind === 'file' ? 'upload' : 'emoji';
			query = '';
			active = 0;
			uploadError = null;
			if (!open) ontoggle?.();
		} else if (open) {
			onclose();
		}
	}

	// Move focus to the nearest button in a direction, by position (rows of different categories do not line up).
	function moveFocus(from: HTMLElement, dir: 'up' | 'down') {
		const all = buttons();
		const a = from.getBoundingClientRect();
		let best: HTMLElement | undefined;
		let bestScore = Infinity;
		for (const b of all) {
			const r = b.getBoundingClientRect();
			const dy = dir === 'down' ? r.top - a.top : a.top - r.top;
			if (dy < a.height / 2) continue;
			const score = dy * 4 + Math.abs(r.left - a.left);
			if (score < bestScore) {
				bestScore = score;
				best = b;
			}
		}
		best?.focus();
	}

	function onGridKey(e: KeyboardEvent, index: number) {
		const el = e.currentTarget as HTMLElement;
		const all = buttons();
		const go = (i: number) => {
			e.preventDefault();
			all[Math.max(0, Math.min(all.length - 1, i))]?.focus();
		};
		if (e.key === 'ArrowRight') go(index + 1);
		else if (e.key === 'ArrowLeft') go(index - 1);
		else if (e.key === 'Home') go(0);
		else if (e.key === 'End') go(all.length - 1);
		else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			if (e.key === 'ArrowUp' && index < 8) search?.focus();
			else moveFocus(el, e.key === 'ArrowDown' ? 'down' : 'up');
		}
	}

	function onSearchKey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			buttons()[0]?.focus();
		} else if (e.key === 'Enter') {
			e.preventDefault();
			const first = shown[0];
			if (first) onpick(first.char);
		}
	}

	function jump(name: string) {
		query = '';
		requestAnimationFrame(() => scroller?.querySelector<HTMLElement>(`[data-category="${name}"]`)?.scrollIntoView({ block: 'start' }));
	}

	// ---- upload: checked here first (type, 2 MB); the server checks again (it knows the real type and size) ---------
	async function useFile(file: File | undefined) {
		if (!file || uploading) return;
		uploadError = null;
		if (!TYPES.includes(file.type)) return void (uploadError = 'Choose a PNG, JPEG, GIF, WebP or AVIF image.');
		if (file.size === 0) return void (uploadError = 'That file is empty.');
		if (file.size > MAX_ICON_BYTES) return void (uploadError = 'That image is larger than 2 MB. Choose a smaller one.');
		uploading = true;
		try {
			const { key } = await uploadImage(file);
			onpick(fileIcon(key));
		} catch (e) {
			uploadError = e instanceof Error ? e.message : 'The upload failed. Try again.';
		} finally {
			uploading = false;
		}
	}
</script>

{#if !trigger}
	<span bind:this={anchorMarker} class="hidden" aria-hidden="true"></span>
{/if}

<Popover.Root {open} onOpenChange={handleOpenChange}>
	{#if trigger}
		<Popover.Trigger>
			{#snippet child({ props })}
				{@render trigger({ props })}
			{/snippet}
		</Popover.Trigger>
	{/if}
	<Popover.Portal>
		<Popover.Content
			forceMount
			side="bottom"
			align="start"
			sideOffset={6}
			collisionPadding={12}
			trapFocus={true}
			customAnchor={anchorEl}
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				if (tab === 'upload') uploadBtn?.focus();
				else search?.focus();
			}}
			onCloseAutoFocus={(e) => {
				if (!trigger && anchorEl) {
					e.preventDefault();
					anchorEl.focus();
				}
			}}
		>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: reduced() ? 0 : 150, easing: cubicOut }}
							class="studio-popover z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border p-2.5 text-text outline-none"
							role="dialog"
							aria-label="Choose an icon"
							tabindex="-1"
							data-testid="emoji-picker"
						>
							<Tabs.Root
								value={tab}
								onValueChange={(v) => {
									if (v === 'emoji' || v === 'upload') tab = v;
								}}
								loop={true}
							>
								<div class="mb-2 flex items-center gap-1">
									<Tabs.List class="flex gap-0.5 rounded-lg bg-surface-alt p-0.5" aria-label="Icon type">
										{#each TABS as [id, label] (id)}
											<Tabs.Trigger
												value={id}
												id="icon-tab-{id}"
												aria-controls="icon-panel-{id}"
												class="cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none data-[state=active]:bg-surface data-[state=active]:text-text data-[state=active]:shadow-sm"
												data-testid="icon-tab-{id}"
											>
												{label}
											</Tabs.Trigger>
										{/each}
									</Tabs.List>
									<span class="flex-1"></span>
									<button
										type="button"
										class="cursor-pointer rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
										onclick={() => onpick(randomEmoji())}
										data-testid="random-icon"
									>
										🎲 Random
									</button>
									<button
										type="button"
										class="cursor-pointer rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
										onclick={() => onpick(null)}
										data-testid="remove-icon"
									>
										Remove
									</button>
								</div>

								<Tabs.Content value="emoji" id="icon-panel-emoji" tabindex={-1} class="outline-none">
									<input
										type="text"
										class="mb-2 w-full rounded-lg border border-border bg-surface/80 px-2.5 py-1.5 text-sm text-text placeholder:text-muted focus-visible:border-border-strong focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none"
										placeholder="Search emoji…"
										aria-label="Search emoji"
										autocomplete="off"
										bind:this={search}
										bind:value={query}
										oninput={() => (active = 0)}
										onkeydown={onSearchKey}
										data-autofocus
										data-testid="emoji-search"
									/>
									{#if !searching}
										<div class="mb-1 flex flex-wrap gap-1" aria-label="Emoji categories" role="group">
											{#each EMOJI_CATEGORIES as name (name)}
												<button
													type="button"
													class="cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
													onclick={() => jump(name)}
													data-testid="emoji-category"
												>
													{name}
												</button>
											{/each}
										</div>
									{/if}

									<!-- role="menu" is the contract the page tests (and screen readers' menu navigation) use for the picker's buttons. -->
									<div bind:this={scroller} class="max-h-64 overflow-y-auto" role="menu" aria-label="Emoji">
										{#each groups as g (g.name)}
											{#if g.items.length}
												<p class="sticky top-0 bg-surface/90 px-1 py-1 text-[10.5px] font-medium tracking-[0.06em] text-muted/75 uppercase backdrop-blur-xs" data-category={g.name}>
													{g.name}
												</p>
												<div class="grid grid-cols-8 gap-0.5">
													{#each g.items as e (e.char)}
														{const index = $derived(shown.indexOf(e))}
														<button
															type="button"
															class={[
																'cursor-pointer rounded p-1 text-xl hover:bg-surface-alt focus-visible:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
																{ 'bg-surface-alt ring-1 ring-accent': current === e.char }
															]}
															title={e.name}
															tabindex={index === active ? 0 : -1}
															data-emoji={e.char}
															onfocus={() => (active = index)}
															onkeydown={(ev) => onGridKey(ev, index)}
															onclick={() => onpick(e.char)}
														>
															{e.char}
														</button>
													{/each}
												</div>
											{/if}
										{/each}
										{#if searching && results.length === 0}
											<p class="px-1 py-3 text-center text-sm text-muted" data-testid="emoji-empty">No emoji match “{query.trim()}”.</p>
										{/if}
									</div>
								</Tabs.Content>

								<Tabs.Content value="upload" id="icon-panel-upload" tabindex={-1} class="space-y-2 outline-none" data-testid="icon-upload-panel">
									<!-- A button (not a bare drop target) so the keyboard can use it; a dropped file works as well. -->
									<button
										bind:this={uploadBtn}
										type="button"
										data-autofocus
										disabled={uploading}
										class={[
											'flex w-full cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-3 py-6 text-center text-sm text-text hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60',
											dragging ? 'border-accent bg-surface-alt' : 'border-border'
										]}
										onclick={() => fileInput?.click()}
										ondragover={(e) => {
											e.preventDefault();
											dragging = true;
										}}
										ondragleave={() => (dragging = false)}
										ondrop={(e) => {
											e.preventDefault();
											dragging = false;
											void useFile(e.dataTransfer?.files?.[0]);
										}}
										data-testid="icon-upload"
									>
										{#if hasImage && !uploading}<PageIcon icon={current} class="text-3xl" />{/if}
										<span class="font-medium">{uploading ? 'Uploading…' : hasImage ? 'Replace the image' : 'Choose an image'}</span>
										<span class="text-xs text-muted">or drop one here</span>
									</button>
									<input
										bind:this={fileInput}
										type="file"
										accept={TYPES.join(',')}
										class="hidden"
										tabindex="-1"
										aria-label="Icon image"
										data-testid="icon-upload-input"
										onchange={(e) => {
											void useFile(e.currentTarget.files?.[0]);
											e.currentTarget.value = '';
										}}
									/>
									<p class="text-xs text-muted">PNG, JPEG, GIF, WebP or AVIF, up to 2 MB. Square images look best.</p>
									{#if uploadError}
										<p role="alert" class="rounded-md bg-red-500/12 p-2 text-xs text-red-700 dark:text-red-300" data-testid="icon-upload-error">
											{uploadError}
										</p>
									{/if}
								</Tabs.Content>
							</Tabs.Root>
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
