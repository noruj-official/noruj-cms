<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { X } from '@lucide/svelte';

	interface Props {
		open: boolean;
	}

	let { open = $bindable(false) }: Props = $props();

	const shortcuts = [
		{ keys: '⌘K', label: 'Open command palette & quick insert' },
		{ keys: '⌘S', label: 'Save draft without publishing' },
		{ keys: '⌘Z', label: 'Undo last change' },
		{ keys: '⇧⌘Z', label: 'Redo change' },
		{ keys: '⌘D', label: 'Duplicate selected block' },
		{ keys: '⌥↑ / ⌥↓', label: 'Move selected block up / down' },
		{ keys: 'Delete', label: 'Delete selected block' },
		{ keys: 'Esc', label: 'Deselect active block' },
		{ keys: '?', label: 'Show this keyboard shortcut guide' }
	];
</script>

<Dialog.Root bind:open>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
		<Dialog.Content
			class="fixed top-1/2 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface p-5 shadow-xl outline-none"
		>
			<div class="flex items-center justify-between gap-2 pb-3">
				<Dialog.Title class="font-serif text-xl tracking-tight text-text">
					Keyboard shortcuts
				</Dialog.Title>
				<Dialog.Close
					aria-label="Close shortcuts dialog"
					class="grid size-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-text"
				>
					<X size={15} aria-hidden="true" />
				</Dialog.Close>
			</div>
			<ul class="divide-y divide-border/70">
				{#each shortcuts as s (s.keys)}
					<li class="flex items-center justify-between gap-4 py-2 text-xs">
						<span class="text-muted">{s.label}</span>
						<kbd class="shrink-0 rounded-md border border-border bg-surface-alt px-2 py-0.5 font-mono text-[10.5px] font-medium text-text">
							{s.keys}
						</kbd>
					</li>
				{/each}
			</ul>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
