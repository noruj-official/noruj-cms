<script lang="ts">
	import { ArrowDown, ArrowUp, StarOff } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';

	// The "…" menu of one favorite: re-order with the keyboard (Move up / Move down) or remove it from the list.
	let {
		label,
		anchor,
		canUp,
		canDown,
		onclose,
		onmoveup,
		onmovedown,
		onremove
	}: {
		label: string;
		anchor: { x: number; y: number; top: number };
		canUp: boolean;
		canDown: boolean;
		/** `restoreFocus`: false when an action is about to move focus itself. */
		onclose: (restoreFocus: boolean) => void;
		onmoveup: () => void;
		onmovedown: () => void;
		onremove: () => void;
	} = $props();

	let contentEl = $state<HTMLElement | null>(null);
	let closed = false;

	const virtualAnchor = $derived({
		getBoundingClientRect: () => new DOMRect(anchor.x, anchor.top, 0, Math.max(0, anchor.y - anchor.top))
	});

	function closeOnce(restoreFocus: boolean) {
		if (closed) return;
		closed = true;
		onclose(restoreFocus);
	}

	function handleInteractOutside(e: PointerEvent) {
		const target = e.target as Element | null;
		if (target?.closest('[data-testid="favorite-menu-button"]')) {
			e.preventDefault(); // that button toggles the menu itself
			return;
		}
		e.preventDefault();
		closeOnce(false);
	}

	function handleEscapeKeydown(e: KeyboardEvent) {
		e.preventDefault();
		closeOnce(true);
	}

	function handleSelect(fn: () => void) {
		closed = true;
		fn();
	}

	const itemClass =
		'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-text outline-none data-[highlighted]:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset data-[disabled]:pointer-events-none data-[disabled]:opacity-40';
</script>

<DropdownMenu.Root
	open={true}
	onOpenChange={(next) => {
		if (!next) closeOnce(false);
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
				const first = contentEl?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])');
				if (first) {
					e.preventDefault();
					first.focus();
				}
			}}
		>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly|global={{ y: -6, duration: 150, easing: cubicOut }}
							aria-label="Actions for {label}"
							class="z-50 w-52 rounded-xl border border-border bg-surface p-1 text-text shadow-lg outline-none"
							data-testid="favorite-menu"
						>
							<DropdownMenu.Item class={itemClass} disabled={!canUp} data-testid="favorite-move-up" onSelect={() => handleSelect(onmoveup)}>
								<ArrowUp size={14} class="shrink-0 text-muted" aria-hidden="true" />
								Move up
							</DropdownMenu.Item>
							<DropdownMenu.Item class={itemClass} disabled={!canDown} data-testid="favorite-move-down" onSelect={() => handleSelect(onmovedown)}>
								<ArrowDown size={14} class="shrink-0 text-muted" aria-hidden="true" />
								Move down
							</DropdownMenu.Item>
							<DropdownMenu.Separator class="my-1 border-t border-border" />
							<DropdownMenu.Item class={itemClass} data-testid="favorite-remove" onSelect={() => handleSelect(onremove)}>
								<StarOff size={14} class="shrink-0 text-muted" aria-hidden="true" />
								Remove from favorites
							</DropdownMenu.Item>
						</div>
					</div>
				{/if}
			{/snippet}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
