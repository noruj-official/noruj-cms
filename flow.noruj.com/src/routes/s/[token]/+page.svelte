<script lang="ts">
	import DocPreview from '#lib/components/page/DocPreview.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.page.title || 'Shared page'}</title>
	<meta name="robots" content="noindex,nofollow" />
</svelte:head>

<main class="mx-auto max-w-3xl px-4 py-10 sm:px-6" data-testid="shared-page">
	<header class="mb-6 border-b border-neutral-200 pb-4 dark:border-neutral-800">
		<p class="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Read-only shared page</p>
		<h1 class="text-3xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
			{#if data.page.icon && !data.page.icon.startsWith('file:')}<span class="mr-2" aria-hidden="true">{data.page.icon}</span>{/if}
			{data.page.title || 'Untitled'}
		</h1>
		<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
			Updated {new Date(data.page.updated_at).toLocaleString()}
		</p>
	</header>

	<article class="prose prose-neutral dark:prose-invert max-w-none">
		<DocPreview content={data.page.content} />
	</article>
</main>
