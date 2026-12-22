<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { Keyboard, Search, Sparkles, X } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { workspace } from '#lib/workspace.svelte.js';
	import {
		ALL_SHORTCUT_GROUPS,
		isMacPlatform,
		keyLabel,
		spokenKeys,
		type Key,
		type Shortcut,
		type ShortcutGroup
	} from './shortcuts.js';

	const mac = isMacPlatform();
	const close = () => (workspace.shortcutsOpen = false);

	let query = $state('');

	const EXTRA_BY_GROUP: Record<string, Shortcut[]> = {
		text: [
			{ id: 'find-replace', label: 'Find & Replace', keys: ['Mod', 'H'] },
			{ id: 'paste-plain', label: 'Paste as plain text', keys: ['Mod', 'Shift', 'V'] }
		],
		blocks: [{ id: 'focus-toolbar', label: 'Focus table / image toolbar', keys: ['Alt', 'F10'] }]
	};

	const groups: ShortcutGroup[] = ALL_SHORTCUT_GROUPS.map((g) => ({
		...g,
		shortcuts: [...g.shortcuts, ...(EXTRA_BY_GROUP[g.id] ?? [])]
	}));

	const EDITOR_TRIGGERS: { id: string; tokens: string[]; label: string }[] = [
		{ id: 'trigger-slash', tokens: ['/'], label: 'Insert block' },
		{ id: 'trigger-link', tokens: ['@', '[['], label: 'Link a page & create backlink' },
		{ id: 'trigger-emoji', tokens: [':name'], label: 'Emoji shortcode' },
		{ id: 'trigger-typography', tokens: ['->', '=>', '--', '...'], label: 'Smart typography' }
	];

	const normQuery = $derived(query.trim().toLowerCase());
	const filteredGroups = $derived(
		normQuery === ''
			? groups
			: groups
					.map((g) => ({
						...g,
						shortcuts: g.shortcuts.filter(
							(s) =>
								s.label.toLowerCase().includes(normQuery) ||
								g.title.toLowerCase().includes(normQuery) ||
								s.keys.some((k) => keyLabel(k, mac).toLowerCase().includes(normQuery))
						)
					}))
					.filter((g) => g.shortcuts.length > 0)
	);
	const filteredTriggers = $derived(
		normQuery === ''
			? EDITOR_TRIGGERS
			: EDITOR_TRIGGERS.filter(
					(t) =>
						t.label.toLowerCase().includes(normQuery) || t.tokens.some((tok) => tok.toLowerCase().includes(normQuery))
				)
	);
</script>

{#snippet combo(keys: Key[])}
	<span class="inline-flex items-center gap-1" role="group" aria-label={spokenKeys(keys, mac)}>
		{#each keys as k, i (`${k}-${i}`)}
			<kbd
				aria-hidden="true"
				class="inline-flex min-w-6 items-center justify-center rounded-md border border-border border-b-2 bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-text shadow-[0_1px_0_rgba(0,0,0,0.04)]"
			>
				{keyLabel(k, mac)}
			</kbd>
		{/each}
	</span>
{/snippet}

<Dialog.Root
	bind:open={workspace.shortcutsOpen}
	onOpenChange={(v) => {
		if (!v) query = '';
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fade={{ duration: 160 }}
						class="fixed inset-0 z-80 bg-black/45 backdrop-blur-[4px]"
						data-testid="shortcuts-overlay"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 200, easing: cubicOut }}
						class="fixed top-1/2 left-1/2 z-85 flex max-h-[86vh] w-[min(46rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-text shadow-2xl focus:outline-none"
						data-testid="shortcuts-dialog"
					>
						<div class="flex items-center justify-between gap-3 border-b border-border bg-surface-alt/35 px-5 py-4">
							<div class="flex items-center gap-3">
								<span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
									<Keyboard size={18} aria-hidden="true" />
								</span>
								<div>
									<Dialog.Title class="text-base font-semibold tracking-tight">Keyboard shortcuts</Dialog.Title>
									<p class="text-xs text-muted">Navigate, format, and write faster across Flow.</p>
								</div>
							</div>
							<Dialog.Close
								type="button"
								class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text shadow-xs transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-accent"
								onclick={close}
								data-testid="shortcuts-close"
							>
								<X size={14} aria-hidden="true" />
								Close
							</Dialog.Close>
						</div>

						<div class="border-b border-border/70 px-5 py-3">
							<div class="relative">
								<Search size={14} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
								<input
									type="search"
									bind:value={query}
									placeholder="Filter shortcuts or triggers…"
									autocomplete="off"
									class="block w-full rounded-xl border border-border bg-bg/50 py-1.5 pr-3 pl-9 text-sm text-text placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20"
								/>
							</div>
						</div>

						<div class="grid min-h-0 gap-4 overflow-y-auto px-5 py-4 sm:grid-cols-2">
							{#each filteredGroups as group (group.id)}
								<section class="rounded-xl border border-border/80 bg-bg/35 p-3.5" data-testid="shortcut-group" data-group={group.id}>
									<h3 class="mb-2 text-[11px] font-semibold tracking-wider text-accent uppercase">
										{group.title}
									</h3>
									<ul class="m-0 list-none space-y-0.5 p-0">
										{#each group.shortcuts as s (s.id)}
											<li
												class="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-surface-alt/70"
												data-testid="shortcut-row"
												data-shortcut={s.id}
											>
												<span class="min-w-0 text-text">{s.label}</span>
												<span class="flex shrink-0 items-center gap-1.5">
													{@render combo(s.keys)}
													{#if s.alt}
														<span class="text-[11px] text-muted">or</span>
														{@render combo(s.alt)}
													{/if}
												</span>
											</li>
										{/each}
									</ul>
								</section>
							{/each}

							{#if filteredTriggers.length > 0}
								<section class="rounded-xl border border-border/80 bg-bg/35 p-3.5 sm:col-span-2" data-testid="editor-triggers">
									<h3 class="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-accent uppercase">
										<Sparkles size={12} aria-hidden="true" />
										Editor triggers
									</h3>
									<ul class="m-0 grid list-none gap-x-6 gap-y-1 p-0 sm:grid-cols-2">
										{#each filteredTriggers as t (t.id)}
											<li
												class="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-surface-alt/70"
												data-testid={t.id}
											>
												<span class="min-w-0 text-text">{t.label}</span>
												<span class="flex shrink-0 flex-wrap items-center justify-end gap-1">
													{#each t.tokens as token (token)}
														<code class="rounded-md border border-border border-b-2 bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-text">{token}</code>
													{/each}
												</span>
											</li>
										{/each}
									</ul>
								</section>
							{/if}

							{#if filteredGroups.length === 0 && filteredTriggers.length === 0}
								<p class="py-8 text-center text-sm text-muted sm:col-span-2">No shortcuts match “{query}”.</p>
							{/if}
						</div>

						<p class="border-t border-border bg-surface-alt/25 px-5 py-3 text-xs text-muted" data-testid="shortcuts-note">
							Browsers keep {mac ? '⌘N and ⌘P' : 'Ctrl+N and Ctrl+P'} for a new window and printing, so Flow uses
							<strong class="text-text">{keyLabel('Alt', mac)} N</strong> for a new page. Press
							<kbd class="mx-0.5 rounded border border-border border-b-2 bg-surface px-1.5 py-0.5 font-sans text-[11px] text-text">?</kbd>
							anywhere outside a text field to open this list.
						</p>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
