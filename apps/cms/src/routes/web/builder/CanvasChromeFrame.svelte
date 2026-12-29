<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SitePageRecord } from '#ui/blocks.js';
	import { CUSTOM_CHROME_SLUGS, type CustomSiteDataContext } from '#ui/custom-blocks.js';
	import PageBlocks from '#ui/components/PageBlocks.svelte';
	import SiteHeaderBar from '#ui/components/SiteHeaderBar.svelte';
	import SiteFooterBar from '#ui/components/SiteFooterBar.svelte';
	import type { FooterVariant, HeaderVariant } from '#ui/site-content.js';

	interface Props {
		siteName: string;
		pages: SitePageRecord[];
		activeSlug: string;
		announcement?: string;
		headerVariant?: HeaderVariant;
		footerVariant?: FooterVariant;
		siteData?: CustomSiteDataContext;
		children: Snippet;
	}

	let {
		siteName,
		pages,
		activeSlug,
		announcement = '',
		headerVariant = 'classic',
		footerVariant = 'classic',
		siteData = {},
		children
	}: Props = $props();

	const customHeader = $derived(
		pages.find((p) => p.slug === '_header' && (p.status === 'published' || p.liveSlug) && p.blocks.length > 0) ?? null
	);
	const customFooter = $derived(
		pages.find((p) => p.slug === '_footer' && (p.status === 'published' || p.liveSlug) && p.blocks.length > 0) ?? null
	);

	const navPages = $derived(
		pages
			.filter((p) => p.showInNav && p.slug !== 'home' && p.slug !== 'about' && !CUSTOM_CHROME_SLUGS.has(p.slug))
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

	{#if customHeader && activeSlug !== '_header'}
		<header class="shrink-0 px-4 pt-2">
			<PageBlocks blocks={customHeader.blocks} {siteData} previewMode />
		</header>
	{:else if activeSlug !== '_header' && headerVariant !== 'classic'}
		<header class="shrink-0">
			<SiteHeaderBar
				variant={headerVariant}
				brandName={siteName || 'My Site'}
				navItems={[
					{ label: 'Home', href: '/' },
					{ label: 'About', href: '/about' },
					...navPages.map((np) => ({ label: np.title, href: `/${np.slug}` }))
				]}
				currentPath={activeSlug === 'home' ? '/' : `/${activeSlug}`}
				secondaryLabel="Log in"
				secondaryHref="/about"
				primaryLabel="Get started"
				primaryHref="/about"
				showThemeToggle={true}
				showBackdrop={true}
				previewMode
			/>
		</header>
	{:else if activeSlug !== '_header'}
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
	{/if}

	<div class="flex-1">
		{@render children()}
	</div>

	{#if customFooter && activeSlug !== '_footer'}
		<footer>
			<PageBlocks blocks={customFooter.blocks} {siteData} previewMode />
		</footer>
	{:else if activeSlug !== '_footer' && footerVariant !== 'classic'}
		<footer>
			<SiteFooterBar
				variant={footerVariant}
				brandName={siteName || 'Your Brand'}
				tagline={siteData.brand?.tagline ?? ''}
				socialItems={siteData.socialItems ?? []}
				flatLinks={[
					{ label: 'Home', href: '/' },
					{ label: 'About', href: '/about' },
					...navPages.map((np) => ({ label: np.title, href: `/${np.slug}` }))
				]}
				previewMode
			/>
		</footer>
	{:else if activeSlug !== '_footer'}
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
	{/if}
</div>
