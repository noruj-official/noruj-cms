<script lang="ts">
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { workspace } from '#lib/workspace.svelte.js';
	import { onPageLinkAux, onPageLinkClick, onPageLinkMouseDown, pageHref } from './open-page.js';
	import { UNTITLED } from './page-suggest.js';

	/** A page inside this page, drawn as a card: icon, live title and an Open affordance. The document stores the id only. */
	let { id, uid }: { id: string; uid: string } = $props();

	const target = $derived(workspace.byId(id));
	const status = $derived(!workspace.loaded ? 'loading' : target ? 'ready' : 'missing');
	// A malformed id (only possible in a hand-made document) is shown as unavailable and is not a link.
	const href = $derived(id ? pageHref(id) : undefined);
</script>

<a
	{href}
	draggable="false"
	class="sub-page-card group my-2 flex items-center gap-3 rounded-lg border px-3 py-2 no-underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400 {status === 'ready'
		? 'border-neutral-200 bg-white text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800'
		: 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800'}"
	data-testid="sub-page"
	data-page-id={id}
	data-status={status}
	aria-describedby="{uid}-help"
	title="Opens the page. Removing this card does not delete the page: it stays in the sidebar."
	onclick={(e) => href && onPageLinkClick(e, href)}
	onauxclick={(e) => href && onPageLinkAux(e, href)}
	onmousedown={onPageLinkMouseDown}
>
	{#if status === 'ready' && target}
		<PageIcon icon={target.icon} kind={target.kind} class="shrink-0 text-xl leading-none" />
		<span class="min-w-0 flex-1">
			<span class="block truncate font-medium" data-testid="sub-page-title">{target.title || UNTITLED}</span>
			<span class="block text-xs text-neutral-600 dark:text-neutral-400">Page inside this page</span>
		</span>
	{:else if status === 'missing'}
		<PageIcon icon="🚫" class="shrink-0 text-xl leading-none opacity-70" />
		<span class="min-w-0 flex-1">
			<span class="block truncate font-medium italic" data-testid="sub-page-title">Unavailable page</span>
			<span class="block text-xs text-neutral-600 dark:text-neutral-400">It is in the trash or no longer exists</span>
		</span>
	{:else}
		<PageIcon icon="📄" class="shrink-0 text-xl leading-none opacity-50" />
		<span class="min-w-0 flex-1">
			<span class="block truncate font-medium" data-testid="sub-page-title">…</span>
		</span>
	{/if}
	<span class="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-neutral-700 group-hover:bg-neutral-200 dark:text-neutral-300 dark:group-hover:bg-neutral-700" data-testid="sub-page-open">Open</span>
	<span id="{uid}-help" class="sr-only">Removing this card does not delete the page.</span>
</a>
