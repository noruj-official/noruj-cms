<script lang="ts">
	import { onMount } from 'svelte';
	import type { Heading } from '#lib/page-doc.js';

	let { headings, onselect }: { headings: Heading[]; onselect: (index: number) => void } = $props();

	const KEY = 'flow.outline.open';
	let open = $state(true);
	onMount(() => {
		try {
			if (localStorage.getItem(KEY) === '0') open = false;
		} catch {
			/* storage unavailable: keep the default */
		}
	});
	function toggle() {
		open = !open;
		try {
			localStorage.setItem(KEY, open ? '1' : '0');
		} catch {
			/* ignore */
		}
	}
	const uid = $props.id();
</script>

{#if headings.length > 0}
	<section aria-label="On this page" class="mt-3 rounded-lg border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-800" data-testid="outline">
		<button type="button" class="flex w-full items-center gap-1 text-left text-xs font-semibold tracking-wide text-neutral-600 dark:text-neutral-400 uppercase" aria-expanded={open} aria-controls="{uid}-list" onclick={toggle} data-testid="outline-toggle">
			<span aria-hidden="true" class="inline-block w-3 text-[10px]">{open ? '▾' : '▸'}</span>On this page
			<span class="font-normal tracking-normal normal-case">({headings.length})</span>
		</button>
		<ul id="{uid}-list" class="mt-1 space-y-0.5" hidden={!open}>
			{#each headings as h, i (i)}
				<li style:padding-left="{(h.level - 1) * 0.9}rem">
					<button type="button" class="block w-full truncate rounded px-1 py-0.5 text-left text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100" data-level={h.level} onclick={() => onselect(i)} data-testid="outline-item">{h.text || 'Untitled heading'}</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
