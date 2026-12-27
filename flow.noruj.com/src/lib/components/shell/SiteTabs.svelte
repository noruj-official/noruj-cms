<script module lang="ts">
	export const SITE_TAB_ORDER = ['/site', '/site/design', '/lab', '/categories', '/media', '/inbox'] as const;

	export function siteTabIndex(pathname: string): number {
		if (pathname === '/site/design' || pathname.startsWith('/site/design/')) return 1;
		return SITE_TAB_ORDER.findIndex((href) => href !== '/site/design' && (pathname === href || pathname.startsWith(`${href}/`)));
	}
</script>

<script lang="ts">
	import { Globe, Image as ImageIcon, Inbox, Layers, Palette, Tag } from '@lucide/svelte';
	import { page } from '$app/state';
	import { DEFAULT_TAXONOMY_LABELS } from '#lib/noruj-lab.js';

	const categoriesLabel = $derived(
		(page.data.categoryLabels?.plural as string | undefined) ?? DEFAULT_TAXONOMY_LABELS.plural
	);

	const TABS = $derived([
		{ href: '/site', label: 'Routes', icon: Layers, testId: 'site-tab-routes' },
		{ href: '/site/design', label: 'Design', icon: Palette, testId: 'site-tab-design' },
		{ href: '/lab', label: 'Content', icon: Globe, testId: 'site-tab-content' },
		{ href: '/categories', label: categoriesLabel, icon: Tag, testId: 'site-tab-categories' },
		{ href: '/media', label: 'Media', icon: ImageIcon, testId: 'site-tab-media' },
		{ href: '/inbox', label: 'Inbox', icon: Inbox, testId: 'site-tab-inbox' }
	]);

	const path = $derived(page.url.pathname);
</script>

<nav aria-label="Publishing sections" class="mb-6 flex items-center gap-0.5 overflow-x-auto border-b border-border" data-testid="site-tabs">
	{#each TABS as tab (tab.href)}
		{const active = $derived(tab.href === '/site' ? path === '/site' : path === tab.href || path.startsWith(`${tab.href}/`))}
		{const Icon = $derived(tab.icon)}
		<a
			href={tab.href}
			aria-current={active ? 'page' : undefined}
			data-testid={tab.testId}
			class={[
				'group relative inline-flex shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset',
				active ? 'text-text' : 'text-muted hover:text-text'
			]}
		>
			<Icon size={14} class={['transition-colors', active ? 'text-accent' : 'text-muted']} aria-hidden="true" />
			<span>{tab.label}</span>
			<span
				class={[
					'pointer-events-none absolute inset-x-2 bottom-0 h-[2px] origin-center rounded-full bg-text transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
					active ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
				]}
				aria-hidden="true"
			></span>
		</a>
	{/each}
</nav>
