<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import RowDetail from './RowDetail.svelte';
	import type { DatabaseStore } from './store.svelte.js';

	let { store, rowId, onclose }: { store: DatabaseStore; rowId: string; onclose: () => void } = $props();
</script>

<Dialog.Root
	open={true}
	onOpenChange={(v) => {
		if (!v) onclose();
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fade={{ duration: 180 }}
						class="fixed inset-0 z-40 bg-black/50 backdrop-blur-[5px]"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fly={{ x: 420, duration: 240, easing: cubicOut }}
						class="studio-popover fixed inset-y-0 right-0 z-50 h-full w-full max-w-2xl overflow-y-auto border-l border-border text-text outline-none"
						aria-label="Row details"
						data-testid="db-row-peek"
					>
						<RowDetail {store} {rowId} {onclose} />
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
