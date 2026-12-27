<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SitePageRecord } from '#ui/blocks.js';

	interface Props {
		siteName: string;
		pages: SitePageRecord[];
		activeSlug: string;
		announcement?: string;
		children: Snippet;
	}

	let { siteName, pages, activeSlug, announcement = '', children }: Props = $props();

	const navPages = $derived(
		pages
			.filter((p) => p.showInNav && p.slug !== 'home' && p.slug !== 'about')
			.sort((a, b) => a.sortOrder - b.sortOrder)
			.slice(0, 5)
	);
</script>

<div class="flex min-h-[540px] flex-col">
	{#if announcement.trim()}
		<div class="bg-[var(--accent)] px-4 py-1.5 text-center text-[11px] font-medium text-white">
			{announcement}
		</div>
	{/if}

	<header class="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)]/90 px-5 backdrop-blur-sm">
		<div class="flex items-center gap-2">
			<span class="grid size-6 place-items-center rounded-md bg-[var(--accent)] font-serif text-xs font-semibold text-white">
				{(siteName || 'S').slice(0, 1).toUpperCase()}
			</span>
			<span class="font-serif text-base font-medium tracking-tight text-[var(--text)]">
				{siteName || 'My Site'}
			</span>
		</div>
		<nav class="hidden items-center gap-4 text-[12px] font-medium sm:flex" aria-label="Preview navigation">
			<span class={activeSlug === 'home' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>Home</span>
			<span class={activeSlug === 'about' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>About</span>
			{#each navPages as np (np.id)}
				<span class={activeSlug === np.slug ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>
					{np.title}
				</span>
			{/each}
		</nav>
	</header>

	<div class="flex-1">
		{@render children()}
	</div>

	<footer class="border-t border-[var(--border)] bg-[var(--surface)]/60 px-5 py-6">
		<div class="mx-auto flex max-w-[var(--max-w,1200px)] flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]">
			<span>© {new Date().getFullYear()} {siteName || 'My Site'}</span>
			<div class="flex items-center gap-3">
				<span>Home</span>
				<span>About</span>
				{#each navPages.slice(0, 3) as np (np.id)}
					<span>{np.title}</span>
				{/each}
			</div>
		</div>
	</footer>
</div>
