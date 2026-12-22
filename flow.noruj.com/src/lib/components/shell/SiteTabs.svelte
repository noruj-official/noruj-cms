<script lang="ts">
	import { Globe, Image as ImageIcon, Inbox, Layers, Tag } from '@lucide/svelte';
	import { page } from '$app/state';
	import { DEFAULT_TAXONOMY_LABELS } from '#lib/noruj-lab.js';

	const categoriesLabel = $derived(
		(page.data.categoryLabels?.plural as string | undefined) ?? DEFAULT_TAXONOMY_LABELS.plural
	);

	const TABS = $derived([
		{ href: '/site', label: 'Routes', icon: Layers, testId: 'site-tab-routes' },
		{ href: '/lab', label: 'Content', icon: Globe, testId: 'site-tab-content' },
		{ href: '/categories', label: categoriesLabel, icon: Tag, testId: 'site-tab-categories' },
		{ href: '/media', label: 'Media', icon: ImageIcon, testId: 'site-tab-media' },
		{ href: '/inbox', label: 'Inbox', icon: Inbox, testId: 'site-tab-inbox' }
	]);

	const path = $derived(page.url.pathname);
</script>

<nav aria-label="Publishing sections" class="mb-6 flex flex-wrap items-center gap-1 border-b border-border">
	{#each TABS as tab (tab.href)}
		{const active = $derived(path.startsWith(tab.href))}
		{const Icon = $derived(tab.icon)}
		<a
			href={tab.href}
			aria-current={active ? 'page' : undefined}
			data-testid={tab.testId}
			class={[
				'relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
				active
					? 'font-medium text-text after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent'
					: 'text-muted hover:text-text'
			]}
		>
			<Icon size={14} class={active ? 'text-accent' : 'text-muted'} aria-hidden="true" />
			<span>{tab.label}</span>
		</a>
	{/each}
</nav>
