<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A small toolbar pinned just above `target()` (a table or an image), fixed to the viewport so it follows the
	 * block while scrolling and stays on screen. It sits before the editor in the DOM so Shift+Tab from the editor
	 * (or Alt+F10) reaches it; Esc returns to the editor.
	 */
	let {
		target,
		version,
		label,
		testid,
		onescape,
		children
	}: { target: () => HTMLElement | null; version: number; label: string; testid: string; onescape: () => void; children: Snippet } = $props();

	let bar: HTMLDivElement;
	let left = $state(0);
	let top = $state(0);
	let shown = $state(false);

	function place() {
		const t = target();
		if (!t || !bar || !t.isConnected) {
			shown = false;
			return;
		}
		const r = t.getBoundingClientRect();
		if (r.bottom < 0 || r.top > window.innerHeight) {
			shown = false;
			return;
		}
		top = Math.max(8, r.top - bar.offsetHeight - 6);
		left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - bar.offsetWidth - 8));
		shown = true;
	}

	$effect(() => {
		void version; // re-measure after every editor transaction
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
	aria-label={label}
	data-testid={testid}
	data-context-bar
	class="floating-bar fixed z-40 flex max-w-[calc(100vw-1rem)] flex-nowrap items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-surface/95 p-1 text-sm text-text shadow-lg backdrop-blur-md transition-opacity duration-150 [scrollbar-width:none]"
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
	.floating-bar::-webkit-scrollbar {
		display: none;
	}
	.floating-bar :global(button) {
		flex-shrink: 0;
		white-space: nowrap;
		border-radius: 0.5rem;
		color: var(--text-muted);
		transition: background-color 120ms ease, color 120ms ease;
	}
	.floating-bar :global(button:hover) {
		background-color: var(--surface-alt);
		color: var(--text);
	}
	.floating-bar :global(button:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -1px;
	}
	.floating-bar :global(button[aria-pressed='true']) {
		background-color: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.floating-bar :global(button[aria-pressed='true']:hover) {
		background-color: var(--accent-soft);
		color: var(--accent);
	}
	.floating-bar :global(span) {
		flex-shrink: 0;
		background-color: var(--border);
	}
</style>
