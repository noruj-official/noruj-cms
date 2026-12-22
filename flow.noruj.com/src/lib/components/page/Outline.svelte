<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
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
	<section aria-label="On this page" class="mt-3 rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm" data-testid="outline">
		<button type="button" class="flex w-full cursor-pointer items-center gap-1.5 text-left text-[10.5px] font-medium tracking-[0.06em] text-muted uppercase transition-colors hover:text-text" aria-expanded={open} aria-controls="{uid}-list" onclick={toggle} data-testid="outline-toggle">
			<ChevronRight size={12} class={['shrink-0 transition-transform duration-150', open && 'rotate-90']} aria-hidden="true" />
			On this page
			<span class="font-normal tracking-normal normal-case">({headings.length})</span>
		</button>
		<ul id="{uid}-list" class="mt-1.5 space-y-0.5" hidden={!open}>
			{#each headings as h, i (i)}
				<li style:padding-left="{(h.level - 1) * 0.9}rem">
					<button type="button" class="block w-full cursor-pointer truncate rounded-lg px-1.5 py-1 text-left text-[13px] text-muted transition-colors hover:bg-surface-alt hover:text-text" data-level={h.level} onclick={() => onselect(i)} data-testid="outline-item">{h.text || 'Untitled heading'}</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
