<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource/instrument-serif/400.css';
	import '@fontsource/instrument-serif/400-italic.css';
	import '@fontsource/jetbrains-mono/400.css';
	import '@fontsource/jetbrains-mono/500.css';
	import './layout.css';
	import { Menu, PanelLeftOpen, Search } from '@lucide/svelte';
	import { Tooltip } from 'bits-ui';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import TooltipTip from '#lib/components/ui/Tooltip.svelte';
	import AgentBridge from '#lib/components/ui/AgentBridge.svelte';
	import { setLayout, ShellLayout } from '#lib/components/shell/layout.svelte.js';
	import ShortcutsDialog from '#lib/components/shell/ShortcutsDialog.svelte';
	import SidebarResizer from '#lib/components/shell/SidebarResizer.svelte';
	import SiteTabs, { siteTabIndex } from '#lib/components/shell/SiteTabs.svelte';
	import { isMacPlatform, isTypingTarget, keyLabel, matchShortcut } from '#lib/components/shell/shortcuts.js';
	import { focusRing } from '#lib/components/shell/styles.js';
	import { isThemeAccent } from '#lib/theme.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// The sidebar's saved width / collapsed state: the server rendered with the cookie copy, the browser's storage wins.
	const layout = new ShellLayout(untrack(() => data.shell));
	setLayout(layout);

	let mod = $state('Ctrl');
	onMount(() => {
		// Lets tests (and anyone scripting the UI) know when click handlers are attached.
		document.documentElement.dataset.hydrated = '1';
		mod = keyLabel('Mod', isMacPlatform());
		try {
			const mode = localStorage.getItem('flow.theme.mode');
			if (mode === 'light' || mode === 'dark') {
				document.documentElement.dataset.themeMode = mode;
				document.cookie = `flow_theme_mode=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
				const meta = document.querySelector('meta[name="theme-color"]');
				if (meta) meta.setAttribute('content', mode === 'dark' ? '#111112' : '#faf9f5');
			}
			const accent = localStorage.getItem('flow.theme.accent');
			if (isThemeAccent(accent)) {
				document.documentElement.dataset.accent = accent;
				document.cookie = `flow_theme_accent=${accent}; Path=/; Max-Age=31536000; SameSite=Lax`;
			}
		} catch {
			/* localStorage unavailable */
		}
		if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
			navigator.serviceWorker.register('/sw.js').catch(() => {});
		}
	});

	// Adopt the saved sidebar prefs once a signed-in shell exists (also after a client-side login, which keeps this layout mounted).
	let prefsLoaded = false;
	$effect(() => {
		if (!data.user || prefsLoaded) return;
		prefsLoaded = true;
		untrack(() => layout.loadStored());
	});

	let menuOpen = $state(false);

	/** Below the `md` breakpoint the sidebar is the phone drawer (the same switch as the `md:` classes below). */
	const isDesktop = () => window.matchMedia('(min-width: 768px)').matches;
	let creating = false;
	async function createPage(kind: 'doc' | 'project') {
		if (creating) return; // a held-down key must not create a pile of pages
		creating = true;
		try {
			await workspace.create(kind);
		} catch {
			/* the sidebar shows nothing for a failed create either; the user can press the key again */
		} finally {
			creating = false;
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (!data.user) return;
		// Ctrl/Cmd+K toggles search from anywhere (including inside the editor); Esc is handled by the dialog itself.
		if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			workspace.searchOpen = !workspace.searchOpen;
			return;
		}
		if (e.defaultPrevented || e.isComposing) return; // a widget (the page tree: F2) already used this key
		const action = matchShortcut(e, isTypingTarget(e.target));
		if (!action) return;
		if (document.querySelector('[aria-modal="true"]')) return; // a dialog is open: its own keys only
		switch (action) {
			case 'new-page':
			case 'new-database':
				e.preventDefault();
				if (!e.repeat) void createPage(action === 'new-page' ? 'doc' : 'project');
				break;
			case 'toggle-sidebar':
				e.preventDefault();
				if (isDesktop()) layout.toggle();
				else menuOpen = !menuOpen;
				break;
			case 'rename': {
				const title = document.querySelector<HTMLInputElement>('[data-testid="title"]');
				if (!title?.checkVisibility()) break; // nothing to rename here (home, settings, ...)
				e.preventDefault();
				title.focus();
				title.select();
				break;
			}
			case 'shortcuts':
				e.preventDefault();
				workspace.shortcutsOpen = true;
				break;
		}
	}
	const ROUTE_ORDER = ['/', '/p', '/site', '/lab', '/categories', '/media', '/inbox', '/templates', '/trash', '/settings'];
	function routeRank(pathname: string): number {
		if (pathname === '/') return 0;
		const idx = ROUTE_ORDER.findIndex((prefix) => prefix !== '/' && (pathname === prefix || pathname.startsWith(`${prefix}/`)));
		return idx >= 0 ? idx : 1;
	}

	let slideDir = $state<1 | -1>(1);
	let reducedMotion = $state(false);
	const inSiteTabs = $derived(siteTabIndex(page.url.pathname) >= 0);

	onMount(() => {
		reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	});

	beforeNavigate(({ from, to }) => {
		if (!from || !to || from.url.pathname === to.url.pathname) return;
		const fromSite = siteTabIndex(from.url.pathname);
		const toSite = siteTabIndex(to.url.pathname);
		if (fromSite >= 0 && toSite >= 0 && fromSite !== toSite) {
			slideDir = toSite > fromSite ? 1 : -1;
			return;
		}
		const fromRank = routeRank(from.url.pathname);
		const toRank = routeRank(to.url.pathname);
		if (fromRank !== toRank) {
			slideDir = toRank > fromRank ? 1 : -1;
		} else {
			slideDir = 1;
		}
	});
	afterNavigate(() => (menuOpen = false));

	let lastHydratedWorkspace: typeof data.workspace = null;
	$effect(() => {
		const ws = data.workspace;
		if (!data.user) {
			lastHydratedWorkspace = null;
			return;
		}
		if (ws && ws !== lastHydratedWorkspace) {
			lastHydratedWorkspace = ws;
			untrack(() => workspace.hydrate(ws));
		} else if (!ws && !workspace.loaded) {
			void workspace.refresh();
		}
	});

	// "Recent" is what the person OPENED: tell the server once per page they land on. The delay makes quick flicks through
	// pages (keyboard navigation, a redirect) count only for the page they stop on.
	const VISIT_DELAY_MS = 500;
	$effect(() => {
		const id = page.route.id === '/p/[id]' ? page.params.id : null;
		if (!data.user || !id || page.status >= 400 || page.error) return;
		const t = setTimeout(() => void workspace.recordVisit(id), VISIT_DELAY_MS);
		return () => clearTimeout(t);
	});

	// Starring from the page header changes the favorite flag locally; re-read the server's order once the PATCH has landed.
	$effect(() => {
		void workspace.favoriteKey;
		if (!data.user || !workspace.loaded) return;
		const t = setTimeout(() => void workspace.syncFavorites(), 400);
		return () => clearTimeout(t);
	});
</script>

<svelte:head>
	<title>{data.appName}</title>
</svelte:head>

<svelte:window {onkeydown} />

{#if data.user}
	<Tooltip.Provider delayDuration={250}>
		<div class={['flex h-screen bg-bg text-text', { 'cursor-col-resize select-none': layout.dragging }]}>
			<!-- Single persistent desktop sidebar container: smoothly opens and collapses between 0px and target width -->
			<div
				class={[
					'relative hidden shrink-0 overflow-hidden md:block',
					!layout.dragging && 'transition-[width,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]',
					layout.collapsed ? 'pointer-events-none opacity-0' : 'opacity-100'
				]}
				style="width: {layout.collapsed ? 0 : layout.width}px; max-width: 50vw"
				aria-hidden={layout.collapsed}
				data-testid="sidebar-pane"
			>
				<div class="h-full" style="width: {layout.width}px">
					<Sidebar user={data.user} appName={data.appName} />
				</div>
				{#if !layout.collapsed}
					<SidebarResizer />
				{/if}
			</div>

			<!-- Subtle floating expand button when the desktop sidebar is collapsed -->
			<div
				class={[
					'fixed top-2.5 left-2.5 z-20 hidden transition-all duration-200 ease-out md:block',
					layout.collapsed ? 'pointer-events-auto scale-100 opacity-100' : 'pointer-events-none scale-90 opacity-0'
				]}
				data-testid="sidebar-rail"
				aria-hidden={!layout.collapsed}
			>
				<TooltipTip text="Expand sidebar ({mod}+\)" side="right">
					<button
						type="button"
						class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-border bg-surface/90 text-muted shadow-xs backdrop-blur transition-colors hover:border-accent/40 hover:bg-surface-alt hover:text-text active:scale-95 {focusRing}"
						aria-label="Expand sidebar"
						title="Expand sidebar ({mod}+\)"
						aria-keyshortcuts="Control+\ Meta+\"
						tabindex={layout.collapsed ? 0 : -1}
						data-testid="sidebar-expand"
						onclick={() => layout.setCollapsed(false)}
					>
						<PanelLeftOpen size={15} aria-hidden="true" />
					</button>
				</TooltipTip>
			</div>
			<Sheet bind:open={menuOpen} side="left" widthClass="w-72 max-w-[85vw]" ariaLabel="Navigation">
				<Sidebar user={data.user} appName={data.appName} variant="drawer" />
			</Sheet>
			<main class="min-w-0 flex-1 overflow-y-auto">
				<div class="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-bg/90 px-3 py-2 backdrop-blur md:hidden">
					<button
						type="button"
						class="inline-flex items-center justify-center rounded-lg p-1.5 text-text transition-colors duration-150 hover:bg-surface-alt {focusRing}"
						aria-label="Open menu"
						onclick={() => (menuOpen = true)}
					>
						<Menu size={19} aria-hidden="true" />
					</button>
					<a href="/" class="inline-flex min-w-0 flex-1 items-center gap-2 rounded-md text-sm font-semibold tracking-tight text-text {focusRing}">
						<BrandMark size={24} class="rounded-[6px] shadow-xs" />
						<span class="truncate">{data.appName}</span>
					</a>
					<button
						type="button"
						class="inline-flex items-center justify-center rounded-lg p-1.5 text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-text {focusRing}"
						aria-label="Search"
						onclick={() => (workspace.searchOpen = true)}
					>
						<Search size={18} aria-hidden="true" />
					</button>
				</div>
				{#if inSiteTabs}
					<div class="mx-auto max-w-5xl px-6 pt-8">
						<SiteTabs />
					</div>
				{/if}
				<div class="grid overflow-x-clip">
					{#key page.url.pathname}
						<div
							class="[grid-area:1/1] min-w-0"
							in:fly={{ x: reducedMotion ? 0 : slideDir * (inSiteTabs ? 68 : 42), duration: reducedMotion ? 0 : 320, easing: cubicOut }}
							out:fly={{ x: reducedMotion ? 0 : -slideDir * (inSiteTabs ? 68 : 42), duration: reducedMotion ? 0 : 200, easing: cubicOut }}
						>
							{@render children()}
						</div>
					{/key}
				</div>
			</main>
		</div>
		<SearchDialog />
		<ShortcutsDialog />
		<AgentBridge />
	</Tooltip.Provider>
{:else}
	{@render children()}
{/if}
