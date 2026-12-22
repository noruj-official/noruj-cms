<script lang="ts">
	import { Dialog } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';

	let {
		open = $bindable(false),
		side = 'right',
		widthClass = 'w-[min(92vw,440px)]',
		ariaLabel = 'Panel',
		children
	}: {
		open: boolean;
		side?: 'left' | 'right';
		widthClass?: string;
		ariaLabel?: string;
		children: Snippet;
	} = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open: isOpen })}
				{#if isOpen}
					<div
						{...props}
						transition:fade={{ duration: 180 }}
						class="fixed inset-0 z-70 bg-black/40 backdrop-blur-[3px]"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open: isOpen })}
				{#if isOpen}
					<div
						{...props}
						aria-label={ariaLabel}
						transition:fly={{ x: side === 'left' ? -320 : 380, duration: 220, easing: cubicOut }}
						class={[
							'fixed inset-y-0 z-75 flex flex-col overflow-y-auto bg-surface text-text shadow-2xl outline-none',
							side === 'left' ? 'left-0 border-r border-border' : 'right-0 border-l border-border',
							widthClass
						]}
					>
						{@render children()}
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
