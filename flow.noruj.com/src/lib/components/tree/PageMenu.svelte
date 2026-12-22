<script lang="ts">
	import { Copy, FilePlus2, FolderInput, Pencil, Star, StarOff, Trash2 } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import type { PageSummary } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { getTree, type MenuState } from './controller.svelte.js';

	const ctl = getTree();
	const item = $derived(ctl.menu ? workspace.byId(ctl.menu.id) : undefined);
	const isOpen = $derived(Boolean(ctl.menu && item));

	// Keep the last active menu & item so the exit fly transition can finish after ctl.menu clears.
	let snapshot = $state<{ menu: MenuState; item: PageSummary } | null>(null);
	$effect(() => {
		if (ctl.menu && item) snapshot = { menu: ctl.menu, item };
	});

	// The menu closes when the item it belongs to disappears (trashed from elsewhere, say).
	$effect(() => {
		if (ctl.menu && !item) ctl.closeMenu(false);
	});

	let contentEl = $state<HTMLElement | null>(null);

	const activeMenu = $derived(ctl.menu ?? snapshot?.menu ?? null);
	const activeItem = $derived(item ?? snapshot?.item ?? null);

	const virtualAnchor = $derived.by(() => {
		const m = activeMenu;
		if (!m) return null;
		return {
			getBoundingClientRect: () => new DOMRect(m.x, m.top, 0, Math.max(0, m.y - m.top))
		};
	});

	function handleInteractOutside(e: PointerEvent) {
		const target = e.target as Element | null;
		if (target?.closest('[data-testid="page-menu-button"]')) {
			e.preventDefault(); // that button toggles the menu itself
			return;
		}
		e.preventDefault();
		ctl.closeMenu(false);
	}

	function handleEscapeKeydown(e: KeyboardEvent) {
		e.preventDefault();
		ctl.closeMenu(true);
	}

	// Each action closes the menu first; the ones that move focus themselves (rename, picker) do not restore it.
	function act(restoreFocus: boolean, fn: (id: string) => void) {
		const id = ctl.menu?.id;
		if (!id) return;
		ctl.closeMenu(restoreFocus);
		fn(id);
	}

	const itemClass =
		'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-text outline-none data-[highlighted]:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset';
</script>

<DropdownMenu.Root
	open={isOpen}
	onOpenChange={(next) => {
		if (!next && ctl.menu) ctl.closeMenu(false);
	}}
>
	<DropdownMenu.Portal>
		<DropdownMenu.Content
			forceMount
			bind:ref={contentEl}
			customAnchor={virtualAnchor}
			side="bottom"
			align="start"
			sideOffset={4}
			collisionPadding={8}
			onInteractOutside={handleInteractOutside}
			onEscapeKeydown={handleEscapeKeydown}
			onCloseAutoFocus={(e) => e.preventDefault()}
			onOpenAutoFocus={(e) => {
				const first = contentEl?.querySelector<HTMLElement>('[role="menuitem"]');
				if (first) {
					e.preventDefault();
					first.focus();
				}
			}}
		>
			{#snippet child({ wrapperProps, props, open: menuOpen })}
				{#if menuOpen && activeItem}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
							aria-label="Actions for {activeItem.title || 'Untitled'}"
							class="z-50 w-52 rounded-xl border border-border bg-surface p-1 text-text shadow-lg outline-none"
							data-testid="page-menu"
						>
							<DropdownMenu.Item class={itemClass} data-testid="menu-rename" onSelect={() => act(false, (id) => ctl.startRename(id))}>
								<Pencil size={14} class="shrink-0 text-muted" aria-hidden="true" />
								Rename
							</DropdownMenu.Item>
							{#if activeItem.kind === 'doc'}
								<DropdownMenu.Item class={itemClass} data-testid="menu-add-subpage" onSelect={() => act(false, (id) => void ctl.addChild(id))}>
									<FilePlus2 size={14} class="shrink-0 text-muted" aria-hidden="true" />
									Add sub-page
								</DropdownMenu.Item>
							{/if}
							<DropdownMenu.Item class={itemClass} data-testid="menu-duplicate" onSelect={() => act(false, (id) => void ctl.duplicate(id))}>
								<Copy size={14} class="shrink-0 text-muted" aria-hidden="true" />
								Duplicate
							</DropdownMenu.Item>
							<DropdownMenu.Item class={itemClass} data-testid="menu-move" onSelect={() => act(false, (id) => ctl.openPicker(id))}>
								<FolderInput size={14} class="shrink-0 text-muted" aria-hidden="true" />
								Move to…
							</DropdownMenu.Item>
							<DropdownMenu.Item class={itemClass} data-testid="menu-favorite" onSelect={() => act(true, (id) => void ctl.toggleFavorite(id))}>
								{#if activeItem.favorite}
									<StarOff size={14} class="shrink-0 text-muted" aria-hidden="true" />
									Unfavorite
								{:else}
									<Star size={14} class="shrink-0 text-muted" aria-hidden="true" />
									Favorite
								{/if}
							</DropdownMenu.Item>
							<DropdownMenu.Separator class="my-1 border-t border-border" />
							<DropdownMenu.Item
								class="{itemClass} text-red-600 dark:text-red-400"
								data-testid="menu-trash"
								data-agent-confirm="Move this page to the trash?"
								onSelect={() => act(false, (id) => void ctl.trash(id))}
							>
								<Trash2 size={14} class="shrink-0" aria-hidden="true" />
								Move to trash
							</DropdownMenu.Item>
						</div>
					</div>
				{/if}
			{/snippet}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
