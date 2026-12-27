<script lang="ts">
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { workspace } from '#lib/workspace.svelte.js';
	import { onPageLinkAux, onPageLinkClick, onPageLinkMouseDown, pageHref } from './open-page.js';
	import { UNTITLED } from './page-suggest.js';

	/** An inline link to a page, drawn inside the editor. The document stores the id only; icon and title are read live. */
	let { id }: { id: string } = $props();

	const target = $derived(workspace.byId(id));
	// Until the sidebar list has arrived nothing is known: show a neutral placeholder, not "unavailable".
	const status = $derived(!workspace.loaded ? 'loading' : target ? 'ready' : 'missing');
	// A malformed id (only possible in a hand-made document) is shown as unavailable and is not a link.
	const href = $derived(id ? pageHref(id) : undefined);
</script>

<a
	{href}
	draggable="false"
	class="page-mention inline-flex max-w-[min(20rem,100%)] items-baseline gap-1 rounded-md px-1.5 align-bottom leading-[1.5] font-medium no-underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400 {status === 'ready'
		? 'bg-neutral-100 text-neutral-900 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700'
		: 'bg-neutral-100/60 font-normal text-neutral-600 italic hover:bg-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:hover:bg-neutral-700'}"
	data-testid="page-mention"
	data-page-id={id}
	data-status={status}
	title={status === 'missing' ? 'This page is not available: it is in the trash or no longer exists.' : undefined}
	aria-busy={status === 'loading' ? 'true' : undefined}
	onclick={(e) => href && onPageLinkClick(e, href)}
	onauxclick={(e) => href && onPageLinkAux(e, href)}
	onmousedown={onPageLinkMouseDown}
>
	{#if status === 'ready' && target}
		<PageIcon icon={target.icon} kind={target.kind} class="shrink-0" />
		<span class="truncate" data-testid="page-mention-title">{target.title || UNTITLED}</span>
	{:else if status === 'missing'}
		<PageIcon icon="🚫" class="shrink-0 opacity-70" />
		<span class="truncate" data-testid="page-mention-title">Unavailable page</span>
	{:else}
		<PageIcon icon="📄" class="shrink-0 opacity-50" />
		<span class="truncate" data-testid="page-mention-title">…</span>
	{/if}
</a>
