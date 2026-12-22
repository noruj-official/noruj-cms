<script lang="ts">
	import { Dialog } from 'bits-ui';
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
		<Dialog.Overlay class="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px]" />
		<Dialog.Content
			class="fixed inset-y-0 right-0 z-50 h-full w-full max-w-2xl overflow-y-auto border-l border-border bg-surface text-text shadow-2xl focus:outline-none"
			aria-label="Row details"
			data-testid="db-row-peek"
		>
			<RowDetail {store} {rowId} {onclose} />
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
