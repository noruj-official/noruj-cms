<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Snippet } from 'svelte';

	/**
	 * Floating formatting toolbar pinned just above the current non-empty text selection.
	 * Uses fixed positioning and stays within the viewport (including 375 px phones).
	 */
	let {
		editor,
		version,
		onescape,
		children
	}: { editor: Editor; version: number; onescape: () => void; children: Snippet } = $props();

	let bar = $state<HTMLDivElement>();
	let left = $state(0);
	let top = $state(0);
	let shown = $state(false);

	function place() {
		if (!bar || editor.isDestroyed) {
			shown = false;
			return;
		}
		const { from, to, empty } = editor.state.selection;
		if (empty) {
			shown = false;
			return;
		}
		try {
			const a = editor.view.coordsAtPos(from);
			const b = editor.view.coordsAtPos(to);
			const minTop = Math.min(a.top, b.top);
			const maxBottom = Math.max(a.bottom, b.bottom);
			if (maxBottom < 0 || minTop > window.innerHeight) {
				shown = false;
				return;
			}
			const centerX = (a.left + b.right) / 2;
			const barWidth = bar.offsetWidth || 240;
			const barHeight = bar.offsetHeight || 36;
			top = minTop - barHeight - 8 >= 8 ? minTop - barHeight - 8 : Math.min(window.innerHeight - barHeight - 8, maxBottom + 8);
			left = Math.min(Math.max(8, centerX - barWidth / 2), Math.max(8, window.innerWidth - barWidth - 8));
			shown = true;
		} catch {
			shown = false;
		}
	}

	$effect(() => {
		void version;
		place();
		window.addEventListener('scroll', place, true);
		window.addEventListener('resize', place);
		return () => {
			window.removeEventListener('scroll', place, true);
			window.removeEventListener('resize', place);
		};
	});
</script>

<div
	bind:this={bar}
	role="toolbar"
	tabindex="-1"
	aria-label="Selection formatting"
	data-testid="selection-bar"
	data-context-bar
	class="selection-bar fixed z-40 flex max-w-[calc(100vw-1rem)] flex-nowrap items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-surface p-1 text-sm text-text shadow-lg transition-opacity duration-150 [scrollbar-width:none]"
	style:left="{left}px"
	style:top="{top}px"
	style:visibility={shown ? 'visible' : 'hidden'}
	onmousedown={(e) => e.preventDefault()}
	onkeydown={(e) => {
		if (e.key === 'Escape') {
			e.preventDefault();
			onescape();
		}
	}}
>
	{@render children()}
</div>

<style>
	.selection-bar::-webkit-scrollbar {
		display: none;
	}
	.selection-bar :global(button) {
		flex-shrink: 0;
		white-space: nowrap;
		border-radius: 0.5rem;
		color: var(--text);
		transition: background-color 120ms ease, color 120ms ease;
	}
	.selection-bar :global(button:hover) {
		background-color: var(--surface-alt);
		color: var(--text);
	}
	.selection-bar :global(button:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -1px;
	}
	.selection-bar :global(button[aria-pressed='true']) {
		background-color: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.selection-bar :global(button[aria-pressed='true']:hover) {
		background-color: var(--accent-soft);
		color: var(--accent);
	}
	.selection-bar :global(span) {
		flex-shrink: 0;
		background-color: var(--border);
	}
</style>
