<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { workspace } from '#lib/workspace.svelte.js';
	import { ALL_SHORTCUT_GROUPS, isMacPlatform, keyLabel, spokenKeys, type Key, type Shortcut, type ShortcutGroup } from './shortcuts.js';

	const mac = isMacPlatform();
	const close = () => (workspace.shortcutsOpen = false);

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
</script>

{#snippet combo(keys: Key[])}
	<span class="inline-flex items-center gap-1" role="group" aria-label={spokenKeys(keys, mac)}>
		{#each keys as k, i (`${k}-${i}`)}
			<kbd
				aria-hidden="true"
				class="min-w-6 rounded border border-border bg-surface-alt px-1.5 py-0.5 text-center font-sans text-xs text-text"
			>
				{keyLabel(k, mac)}
			</kbd>
		{/each}
	</span>
{/snippet}

<Dialog.Root bind:open={workspace.shortcutsOpen}>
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
						class="fixed top-1/2 left-1/2 z-85 flex max-h-[85vh] w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-surface text-text shadow-2xl focus:outline-none"
						data-testid="shortcuts-dialog"
					>
						<div class="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
							<Dialog.Title class="text-base font-semibold">Keyboard shortcuts</Dialog.Title>
							<Dialog.Close
								type="button"
								class="cursor-pointer rounded-md border border-border px-2.5 py-1 text-sm hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-accent"
								onclick={close}
								data-testid="shortcuts-close"
							>
								Close
							</Dialog.Close>
						</div>
						<div class="grid min-h-0 gap-x-8 gap-y-5 overflow-y-auto px-5 py-4 sm:grid-cols-2">
							{#each groups as group (group.id)}
								<section data-testid="shortcut-group" data-group={group.id}>
									<h3 class="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
										{group.title}
									</h3>
									<ul class="m-0 list-none p-0">
										{#each group.shortcuts as s (s.id)}
											<li
												class="flex items-center justify-between gap-3 border-b border-border/60 py-1.5 text-sm last:border-0"
												data-testid="shortcut-row"
												data-shortcut={s.id}
											>
												<span class="min-w-0">{s.label}</span>
												<span class="flex shrink-0 items-center gap-1.5">
													{@render combo(s.keys)}
													{#if s.alt}
														<span class="text-xs text-muted">or</span>
														{@render combo(s.alt)}
													{/if}
												</span>
											</li>
										{/each}
									</ul>
								</section>
							{/each}

							<section class="border-t border-border/70 pt-4 sm:col-span-2" data-testid="editor-triggers">
								<h3 class="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">
									Editor triggers
								</h3>
								<ul class="m-0 grid list-none gap-x-8 gap-y-1.5 p-0 sm:grid-cols-2">
									{#each EDITOR_TRIGGERS as t (t.id)}
										<li
											class="flex items-center justify-between gap-3 border-b border-border/60 py-1.5 text-sm last:border-0"
											data-testid={t.id}
										>
											<span class="min-w-0 text-text">{t.label}</span>
											<span class="flex shrink-0 flex-wrap items-center justify-end gap-1">
												{#each t.tokens as token (token)}
													<code class="rounded border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-xs text-text">{token}</code>
												{/each}
											</span>
										</li>
									{/each}
								</ul>
							</section>
						</div>
						<p class="border-t border-border px-5 py-3 text-xs text-muted" data-testid="shortcuts-note">
							Browsers keep {mac ? '⌘N and ⌘P' : 'Ctrl+N and Ctrl+P'} for a new window and printing, so Flow uses
							<strong>{keyLabel('Alt', mac)} N</strong> for a new page. Press
							<kbd class="rounded border border-border px-1 font-sans">?</kbd> anywhere outside a text field to open this list.
						</p>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
