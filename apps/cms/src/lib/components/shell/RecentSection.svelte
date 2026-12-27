<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { workspace } from '#lib/workspace.svelte.js';
	import { focusRing, rowActive, rowHover, sectionLabel } from './styles.js';

	let { currentId }: { currentId: string | null } = $props();

	/** Pages shown; the home screen and the search dialog list more. */
	const SHOWN = 5;
	const items = $derived(workspace.recentPages.slice(0, SHOWN));
	const uid = $props.id();
</script>

{#if workspace.loaded && items.length}
	<section aria-labelledby="{uid}-h" data-testid="recent-section">
		<h2 id="{uid}-h" class="pt-2.5 pb-1 {sectionLabel}">
			<button
				type="button"
				class="flex w-full cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-left uppercase {rowHover} {focusRing}"
				aria-expanded={workspace.recentOpen}
				aria-controls="{uid}-list"
				data-testid="recent-toggle"
				onclick={() => workspace.setRecentOpen(!workspace.recentOpen)}
			>
				<ChevronRight size={12} class={['transition-transform duration-150', workspace.recentOpen && 'rotate-90']} aria-hidden="true" />
				<span>Recent</span>
			</button>
		</h2>
		{#if workspace.recentOpen}
			<ul id="{uid}-list" transition:slide={{ duration: 150, easing: cubicOut }} class="m-0 list-none space-y-0.5 p-0" data-testid="recent-list">
				{#each items as p (p.id)}
					<li>
						<a
							href="/p/{p.id}"
							class={['flex items-center gap-1.5 truncate rounded-lg px-2 py-1 text-[13px]', rowHover, focusRing, currentId === p.id && rowActive]}
							aria-current={currentId === p.id ? 'page' : undefined}
							data-testid="recent-link"
						>
							<PageIcon icon={p.icon} kind={p.kind} />
							<span class="truncate">{p.title || 'Untitled'}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
