<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource/instrument-serif/400.css';
	import '@fontsource/instrument-serif/400-italic.css';
	import '@fontsource/jetbrains-mono/400.css';
	import '@fontsource/jetbrains-mono/500.css';
	import './layout.css';
	import { Database, Home, Menu, PanelLeftOpen, Plus, Search } from '@lucide/svelte';
	import { Tooltip } from 'bits-ui';
	import favicon from '#lib/assets/favicon.svg';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import TooltipTip from '#lib/components/ui/Tooltip.svelte';
	import AgentBridge from '#lib/components/ui/AgentBridge.svelte';
	import { setLayout, ShellLayout } from '#lib/components/shell/layout.svelte.js';
	import ShortcutsDialog from '#lib/components/shell/ShortcutsDialog.svelte';
	import SidebarResizer from '#lib/components/shell/SidebarResizer.svelte';
	import { isMacPlatform, isTypingTarget, keyLabel, matchShortcut } from '#lib/components/shell/shortcuts.js';
	import { focusRing, iconButton, rowHover } from '#lib/components/shell/styles.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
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
				if (meta) meta.setAttribute('content', mode === 'dark' ? '#0e0f11' : '#faf9f5');
			}
			const accent = localStorage.getItem('flow.theme.accent');
			if (accent && ['blue', 'emerald', 'violet', 'amber', 'rose'].includes(accent)) {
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
	async function createPage(kind: 'doc' | 'database') {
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
				if (!e.repeat) void createPage(action === 'new-page' ? 'doc' : 'database');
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
	<link rel="icon" href={favicon} />
	<title>{data.appName}</title>
</svelte:head>

<svelte:window {onkeydown} />

{#if data.user}
	<Tooltip.Provider delayDuration={250}>
		<div class={['flex h-screen bg-bg text-text', { 'cursor-col-resize select-none': layout.dragging }]}>
			{#if layout.collapsed}
				<!-- Collapsed desktop sidebar: a slim rail with crisp Lucide icons and tooltips. -->
				<div class="hidden w-11 shrink-0 flex-col items-center gap-1.5 border-r border-border bg-surface-alt/45 py-3 md:flex" data-testid="sidebar-rail">
					<TooltipTip text="Expand sidebar ({mod}+\)" side="right">
						<button type="button" class={iconButton} aria-label="Expand sidebar" title="Expand sidebar ({mod}+\)" aria-keyshortcuts="Control+\ Meta+\" data-testid="sidebar-expand" onclick={() => layout.setCollapsed(false)}>
							<PanelLeftOpen size={15} aria-hidden="true" />
						</button>
					</TooltipTip>
					<TooltipTip text="Search ({mod}+K)" side="right">
						<button type="button" class={iconButton} aria-label="Search" title="Search ({mod}+K)" data-testid="rail-search" onclick={() => (workspace.searchOpen = true)}>
							<Search size={15} aria-hidden="true" />
						</button>
					</TooltipTip>
					<TooltipTip text="New page" side="right">
						<button type="button" class={iconButton} aria-label="New page" title="New page" data-testid="rail-new-page" onclick={() => void createPage('doc')}>
							<Plus size={16} aria-hidden="true" />
						</button>
					</TooltipTip>
					<div class="mt-auto">
						<TooltipTip text="Home" side="right">
							<a href="/" class="grid h-6 w-6 place-items-center rounded-md text-muted {rowHover} {focusRing}" aria-label="Home" title="Home" data-testid="rail-home">
								<Home size={15} aria-hidden="true" />
							</a>
						</TooltipTip>
					</div>
				</div>
			{:else}
				<div class="relative hidden shrink-0 md:block" style="width: {layout.width}px; max-width: 50vw" data-testid="sidebar-pane">
					<Sidebar user={data.user} appName={data.appName} />
					<SidebarResizer />
				</div>
			{/if}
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
						<span class="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
							<Database size={13} aria-hidden="true" />
						</span>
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
				{@render children()}
			</main>
		</div>
		<SearchDialog />
		<ShortcutsDialog />
		<AgentBridge />
	</Tooltip.Provider>
{:else}
	{@render children()}
{/if}
