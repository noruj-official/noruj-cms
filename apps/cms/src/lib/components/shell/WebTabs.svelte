<script lang="ts">
	import {
		ClipboardList,
		FileStack,
		Globe,
		Image as ImageIcon,
		LayoutTemplate,
		Plug,
		Settings
	} from '@lucide/svelte';
	import { page } from '$app/state';

	let { webProjectId = null }: { webProjectId?: string | null } = $props();

	const tabs = $derived([
		{ href: '/web/builder', label: 'Studio', icon: LayoutTemplate, testId: 'web-tab-builder' },
		...(webProjectId
			? [
					{
						href: `/p/${webProjectId}`,
						label: 'Pages',
						icon: FileStack,
						testId: 'web-tab-pages'
					}
				]
			: []),
		{ href: '/web/content', label: 'Posts', icon: Globe, testId: 'web-tab-content' },
		{ href: '/web/media', label: 'Media', icon: ImageIcon, testId: 'web-tab-media' },
		{ href: '/web/forms', label: 'Forms', icon: ClipboardList, testId: 'web-tab-forms' },
		{ href: '/web/integrations', label: 'Integrations', icon: Plug, testId: 'web-tab-integrations' },
		{ href: '/web/settings', label: 'Settings', icon: Settings, testId: 'web-tab-settings' }
	]);

	const path = $derived(page.url.pathname);

	function isTabActive(href: string, currentPath: string): boolean {
		if (
			href === '/web/content' &&
			(currentPath === '/web/categories' ||
				currentPath.startsWith('/web/categories/') ||
				currentPath === '/web/collections' ||
				currentPath.startsWith('/web/collections/'))
		) {
			return true;
		}
		return currentPath === href || currentPath.startsWith(`${href}/`);
	}
</script>

<nav
	aria-label="Website sections"
	class="flex h-full min-w-0 items-stretch gap-0.5 overflow-x-auto"
	data-testid="web-tabs"
>
	{#each tabs as tab (tab.href)}
		{const active = $derived(isTabActive(tab.href, path))}
		{const Icon = $derived(tab.icon)}
		<a
			href={tab.href}
			aria-current={active ? 'page' : undefined}
			data-testid={tab.testId}
			class={[
				'group relative inline-flex shrink-0 items-center gap-1.5 px-2 text-xs sm:px-3 sm:text-[13px] font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset',
				active ? 'text-text' : 'text-muted hover:text-text'
			]}
		>
			<Icon
				size={14}
				class={['hidden transition-colors sm:block', active ? 'text-accent' : 'text-muted group-hover:text-text']}
				aria-hidden="true"
			/>
			<span>{tab.label}</span>
			<span
				class={[
					'pointer-events-none absolute inset-x-1.5 bottom-0 h-[2px] origin-center rounded-full bg-accent transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
					active ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
				]}
				aria-hidden="true"
			></span>
		</a>
	{/each}
</nav>
