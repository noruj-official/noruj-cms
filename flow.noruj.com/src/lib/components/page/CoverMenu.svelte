<script lang="ts">
	import { Popover } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import type { CoverPreset } from '#lib/page-settings.js';
	import { COVER_CLASS, COVER_LABEL, COVER_PRESETS } from './covers.js';

	const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	let {
		open = true,
		preset,
		hasCover = false,
		trigger,
		ontoggle,
		onpreset,
		onupload,
		onremove,
		onclose
	}: {
		open?: boolean;
		preset: CoverPreset | null;
		hasCover?: boolean;
		trigger?: Snippet<[{ props: Record<string, unknown> }]>;
		ontoggle?: () => void;
		onpreset: (p: CoverPreset) => void;
		onupload: () => void;
		onremove?: () => void;
		onclose: () => void;
	} = $props();

	let anchorMarker = $state<HTMLSpanElement | null>(null);
	const anchorEl = $derived.by(() => {
		if (trigger || !anchorMarker) return undefined;
		const prev = anchorMarker.previousElementSibling;
		return (prev instanceof HTMLElement ? prev : anchorMarker.parentElement) ?? undefined;
	});

	function handleOpenChange(next: boolean) {
		if (next === open) return;
		if (next) ontoggle?.();
		else onclose();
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
			align="end"
			sideOffset={6}
			collisionPadding={12}
			trapFocus={true}
			customAnchor={anchorEl}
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
							class="studio-popover z-50 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border p-3 text-text outline-none"
							role="dialog"
							aria-label="Choose a cover"
							tabindex="-1"
							data-testid="cover-menu"
						>
							<p class="text-[10.5px] font-medium tracking-[0.06em] text-muted/75 uppercase">Colour</p>
							<div class="mt-2 grid grid-cols-3 gap-2">
								{#each COVER_PRESETS as p (p)}
									<button
										type="button"
										class={[
											'h-10 cursor-pointer rounded-md ring-offset-2 ring-offset-surface focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
											COVER_CLASS[p],
											{ 'ring-2 ring-accent': preset === p }
										]}
										aria-label={COVER_LABEL[p]}
										aria-pressed={preset === p}
										onclick={() => onpreset(p)}
										data-testid="cover-preset-{p}"
									></button>
								{/each}
							</div>
							<button
								type="button"
								class="mt-3 w-full cursor-pointer rounded-lg border border-border px-2 py-1.5 text-sm text-text hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
								onclick={onupload}
								data-testid="cover-upload"
							>
								Upload an image…
							</button>
							{#if hasCover && onremove}
								<button
									type="button"
									class="mt-1.5 w-full cursor-pointer rounded-lg px-2 py-1.5 text-sm text-red-700 hover:bg-red-500/12 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none dark:text-red-400"
									onclick={onremove}
									data-testid="cover-remove"
								>
									Remove cover
								</button>
							{/if}
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
