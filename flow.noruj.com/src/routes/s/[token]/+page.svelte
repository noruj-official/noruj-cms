<script lang="ts">
	import DocPreview from '#lib/components/page/DocPreview.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.page.title || 'Shared page'}</title>
	<meta name="robots" content="noindex,nofollow" />
</svelte:head>

<main class="mx-auto max-w-3xl px-4 py-10 text-text sm:px-6" data-testid="shared-page">
	<header class="studio-dot-grid mb-6 rounded-t-2xl border-b border-border pb-5 pt-2">
		<p class="mb-2 font-mono text-[11px] font-medium tracking-[0.12em] text-accent uppercase">Read-only shared page</p>
		<h1 class="font-serif text-4xl font-normal tracking-tight text-text sm:text-5xl">
			{#if data.page.icon && !data.page.icon.startsWith('file:')}<span class="mr-2" aria-hidden="true">{data.page.icon}</span>{/if}
			{data.page.title || 'Untitled'}
		</h1>
		<p class="mt-1 text-xs text-muted">
			Updated {new Date(data.page.updated_at).toLocaleString()}
		</p>
	</header>

	<article class="prose prose-neutral dark:prose-invert max-w-none">
		<DocPreview content={data.page.content} />
	</article>
</main>
