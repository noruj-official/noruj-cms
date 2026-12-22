<script lang="ts">
	import { Check, MoreHorizontal } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { FONTS, type Font, type PageSettings } from '#lib/page-settings.js';
	import { readingTimeLabel, type PageInfo } from '#lib/page-info.js';
	import { relativeTime } from '#lib/relative-time.js';

	let {
		pageId,
		kind,
		settings,
		favorite,
		info,
		open,
		ontoggle,
		onclose,
		onchange,
		onhistory,
		onlock,
		oncopylink,
		onduplicate,
		onfavorite,
		ontrash
	}: {
		pageId: string;
		kind: 'doc' | 'database';
		settings: PageSettings;
		favorite: boolean;
		info: PageInfo;
		open: boolean;
		ontoggle: () => void;
		onclose: () => void;
		onchange: (patch: Partial<PageSettings>) => void;
		onhistory: () => void;
		onlock: (locked: boolean) => void;
		oncopylink: () => void;
		onduplicate: () => void;
		onfavorite: () => void;
		ontrash: () => void;
	} = $props();

	const FONT_LABEL: Record<Font, string> = { sans: 'Sans', serif: 'Serif', mono: 'Mono' };
	const FONT_CLASS: Record<Font, string> = { sans: 'font-sans', serif: 'font-serif', mono: 'font-mono' };

	// On a locked page the appearance of the page is frozen (the server refuses it): those items stay in the menu, readable
	// and focusable, but say so and do nothing.
	const locked = $derived(settings.locked);

	let trigger = $state<HTMLButtonElement | null>(null);

	/** Puts focus back on the "···" button (used when a dialog opened from the menu closes). */
	export function focus() {
		trigger?.focus();
	}

	function handleOpenChange(next: boolean) {
		if (next === open) return;
		if (next) ontoggle();
		else onclose();
	}

	/** An action that ends the menu (copy, duplicate, ...): close it first so focus returns, then do the thing. */
	const act = (fn: () => void) => () => {
		onclose();
		fn();
	};
	/** An appearance item: does nothing while the page is locked. */
	const style = (patch: Partial<PageSettings>) => (e: Event) => {
		e.preventDefault();
		if (!locked) onchange(patch);
	};

	const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

	const row =
		'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-text outline-none data-[highlighted]:bg-surface-alt data-[disabled]:cursor-not-allowed data-[disabled]:text-muted data-[disabled]:data-[highlighted]:bg-transparent';
	const sep = 'my-1 border-t border-border';
</script>

<DropdownMenu.Root {open} onOpenChange={handleOpenChange}>
	<DropdownMenu.Trigger
		bind:ref={trigger}
		type="button"
		class="inline-flex items-center justify-center rounded px-2 py-1 text-text hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-9 max-sm:px-2.5"
		aria-label="Page options"
		data-testid="page-options-button"
	>
		<MoreHorizontal size={16} aria-hidden="true" />
	</DropdownMenu.Trigger>

	<DropdownMenu.Portal>
		<DropdownMenu.Content
			forceMount
			side="bottom"
			align="end"
			sideOffset={6}
			collisionPadding={12}
		>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
							class="z-50 max-h-[calc(100dvh-7rem)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 text-text shadow-lg"
							data-testid="page-options"
						>
							<DropdownMenu.CheckboxItem
								checked={settings.fullWidth}
								disabled={locked}
								closeOnSelect={false}
								title={locked ? 'Unlock the page to change this' : undefined}
								class={row}
								onSelect={style({ fullWidth: !settings.fullWidth })}
								data-testid="menu-full-width"
							>
								<span class="grid w-4 place-items-center" aria-hidden="true">
									{#if settings.fullWidth}<Check size={14} />{/if}
								</span>
								Full width
							</DropdownMenu.CheckboxItem>
							<DropdownMenu.CheckboxItem
								checked={settings.smallText}
								disabled={locked}
								closeOnSelect={false}
								title={locked ? 'Unlock the page to change this' : undefined}
								class={row}
								onSelect={style({ smallText: !settings.smallText })}
								data-testid="menu-small-text"
							>
								<span class="grid w-4 place-items-center" aria-hidden="true">
									{#if settings.smallText}<Check size={14} />{/if}
								</span>
								Small text
							</DropdownMenu.CheckboxItem>

							<DropdownMenu.Separator class={sep} />
							<p class="px-2 py-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Font</p>
							<DropdownMenu.RadioGroup value={settings.font}>
								{#each FONTS as f (f)}
									<DropdownMenu.RadioItem
										value={f}
										disabled={locked}
										closeOnSelect={false}
										title={locked ? 'Unlock the page to change this' : undefined}
										class={[row, FONT_CLASS[f]]}
										onSelect={style({ font: f })}
										data-testid="menu-font-{f}"
									>
										<span class="grid w-4 place-items-center" aria-hidden="true">
											{#if settings.font === f}<Check size={14} />{/if}
										</span>
										{FONT_LABEL[f]}
									</DropdownMenu.RadioItem>
								{/each}
							</DropdownMenu.RadioGroup>

							<DropdownMenu.Separator class={sep} />
							<DropdownMenu.CheckboxItem
								checked={locked}
								class={row}
								onSelect={act(() => onlock(!locked))}
								data-testid="menu-lock"
							>
								<span class="grid w-4 place-items-center" aria-hidden="true">
									{#if locked}<Check size={14} />{/if}
								</span>
								Lock page
							</DropdownMenu.CheckboxItem>
							<DropdownMenu.Item class={row} onSelect={act(oncopylink)} data-testid="menu-copy-link">
								<span class="w-4" aria-hidden="true"></span>Copy link
							</DropdownMenu.Item>
							<DropdownMenu.Item class={row} data-testid="menu-new-tab">
								{#snippet child({ props: itemProps })}
									<a {...itemProps} href="/p/{pageId}" target="_blank" rel="noopener noreferrer" onclick={onclose}>
										<span class="w-4" aria-hidden="true"></span>Open in new tab
									</a>
								{/snippet}
							</DropdownMenu.Item>
							<DropdownMenu.Item class={row} onSelect={act(onduplicate)} data-testid="menu-duplicate-page">
								<span class="w-4" aria-hidden="true"></span>Duplicate
							</DropdownMenu.Item>
							<DropdownMenu.Item class={row} onSelect={act(onfavorite)} data-testid="menu-favorite-page">
								<span class="w-4" aria-hidden="true"></span>{favorite ? 'Unfavorite' : 'Favorite'}
							</DropdownMenu.Item>

							<DropdownMenu.Separator class={sep} />
							{#if kind === 'doc'}
								<DropdownMenu.Item class={row} onSelect={onhistory} data-testid="open-history">
									<span class="w-4" aria-hidden="true"></span>Version history
								</DropdownMenu.Item>
								<DropdownMenu.Item class={row} data-testid="export-md">
									{#snippet child({ props: itemProps })}
										<a {...itemProps} href="/api/pages/{pageId}/export?format=md" download onclick={onclose}>
											<span class="w-4" aria-hidden="true"></span>Export as Markdown
										</a>
									{/snippet}
								</DropdownMenu.Item>
								<DropdownMenu.Item class={row} data-testid="export-html">
									{#snippet child({ props: itemProps })}
										<a {...itemProps} href="/api/pages/{pageId}/export?format=html" download onclick={onclose}>
											<span class="w-4" aria-hidden="true"></span>Export as HTML
										</a>
									{/snippet}
								</DropdownMenu.Item>
								<DropdownMenu.Item class={row} data-testid="export-txt">
									{#snippet child({ props: itemProps })}
										<a {...itemProps} href="/api/pages/{pageId}/export?format=txt" download onclick={onclose}>
											<span class="w-4" aria-hidden="true"></span>Export as plain text
										</a>
									{/snippet}
								</DropdownMenu.Item>
							{:else}
								<DropdownMenu.Item class={row} data-testid="export-csv">
									{#snippet child({ props: itemProps })}
										<a {...itemProps} href="/api/pages/{pageId}/export?format=csv" download onclick={onclose}>
											<span class="w-4" aria-hidden="true"></span>Export as CSV
										</a>
									{/snippet}
								</DropdownMenu.Item>
							{/if}

							<DropdownMenu.Separator class={sep} />
							<DropdownMenu.Item
								disabled={locked}
								title={locked ? 'Unlock the page to move it to the trash' : undefined}
								class={[row, !locked && 'text-red-700 dark:text-red-300']}
								onSelect={locked ? undefined : act(ontrash)}
								data-testid="menu-trash-page"
								data-agent-confirm="Move this page to the trash?"
							>
								<span class="w-4" aria-hidden="true"></span>Move to trash
							</DropdownMenu.Item>

							<dl class="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-border px-2 pt-2 pb-1.5 text-xs text-muted" data-testid="page-info">
								<dt>Created</dt>
								<dd class="text-right" data-testid="info-created">{when(info.createdAt)}</dd>
								<dt>Last edited</dt>
								<dd class="text-right" title={when(info.updatedAt)} data-testid="info-edited">{relativeTime(info.updatedAt)}</dd>
								{#if kind === 'doc'}
									<dt>Words</dt>
									<dd class="text-right" data-testid="info-words">{info.words ?? 0}</dd>
									<dt>Characters</dt>
									<dd class="text-right" data-testid="info-characters">{info.characters ?? 0}</dd>
									<dt>Reading time</dt>
									<dd class="text-right" data-testid="info-reading">{readingTimeLabel(info.minutes ?? 0)}</dd>
								{/if}
							</dl>
						</div>
					</div>
				{/if}
			{/snippet}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
