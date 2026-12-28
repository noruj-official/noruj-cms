<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource/instrument-serif/400.css';
	import '@fontsource/instrument-serif/400-italic.css';
	import '@fontsource/jetbrains-mono/400.css';
	import '@fontsource/jetbrains-mono/500.css';
	import './layout.css';
	import { Menu, Search } from '@lucide/svelte';
	import { Tooltip } from 'bits-ui';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import AgentBridge from '#lib/components/ui/AgentBridge.svelte';
	import { setLayout, ShellLayout } from '#lib/components/shell/layout.svelte.js';
	import { SIDEBAR_RAIL } from '#lib/components/shell/layout-state.js';
	import ShortcutsDialog from '#lib/components/shell/ShortcutsDialog.svelte';
	import WebHeader from '#lib/components/shell/WebHeader.svelte';
	import { isTypingTarget, matchShortcut } from '#lib/components/shell/shortcuts.js';
	import { focusRing } from '#lib/components/shell/styles.js';
	import { isThemeAccent } from '#lib/theme.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// The sidebar's saved width / collapsed state: the server rendered with the cookie copy, the browser's storage wins.
	const layout = new ShellLayout(untrack(() => data.shell));
	setLayout(layout);

	onMount(() => {
		// Lets tests (and anyone scripting the UI) know when click handlers are attached.
		document.documentElement.dataset.hydrated = '1';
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
	let sidebarHovered = $state(false);
	let sidebarFocused = $state(false);
	let sidebarMenuOpen = $state(false);
	let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;

	const SIDEBAR_EXPANDED_WIDTH = 252;
	const sidebarExpanded = $derived(sidebarHovered || sidebarFocused || sidebarMenuOpen);
	const webProjectId = $derived(
		workspace.pages.find((p) => p.system_key === 'web')?.id ??
			data.workspace?.pages.find((p) => p.system_key === 'web')?.id ??
			null
	);
	const isInWebsiteSection = $derived(
		page.url.pathname.startsWith('/web') ||
			(webProjectId !== null && page.url.pathname === `/p/${webProjectId}`)
	);

	function onSidebarEnter() {
		if (hoverCloseTimer) {
			clearTimeout(hoverCloseTimer);
			hoverCloseTimer = null;
		}
		sidebarHovered = true;
	}

	function onSidebarLeave() {
		if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
		hoverCloseTimer = setTimeout(() => {
			sidebarHovered = false;
			hoverCloseTimer = null;
		}, 120);
	}

	function onSidebarFocusIn() {
		sidebarFocused = true;
	}

	function onSidebarFocusOut(e: FocusEvent) {
		const current = e.currentTarget as HTMLElement | null;
		const related = e.relatedTarget as Node | null;
		if (!current || !related || !current.contains(related)) {
			sidebarFocused = false;
		}
	}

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
			case 'new-page': {
				e.preventDefault();
				if (e.repeat) break;
				const activeId = page.params.id;
				const activePage = activeId ? workspace.pages.find((p) => p.id === activeId) : undefined;
				const parentProject = activePage
					? activePage.kind === 'project'
						? activePage
						: workspace.pages.find((p) => p.id === activePage.parent_id && p.kind === 'project')
					: undefined;
				if (parentProject && parentProject.system_key !== 'web' && !parentProject.locked) {
					void workspace.create('doc', parentProject.id);
				} else {
					void createPage('project');
				}
				break;
			}
			case 'new-database':
				e.preventDefault();
				if (!e.repeat) void createPage('project');
				break;
			case 'toggle-sidebar':
				e.preventDefault();
				if (isDesktop()) sidebarHovered = !sidebarHovered;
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
	let reducedMotion = $state(false);

	onMount(() => {
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		reducedMotion = mq.matches;
		const onChange = (e: MediaQueryListEvent) => (reducedMotion = e.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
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
		<div class="fixed inset-0 flex overflow-hidden overscroll-none bg-surface-alt/65 text-text md:gap-2 md:p-2 dark:bg-[#08080a]">
			<!-- Hover-to-expand desktop sidebar rail (smoothly expands and adjusts the main content beside it) -->
			<div
				class={[
					'relative hidden shrink-0 overflow-hidden transition-[width,box-shadow] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:block md:rounded-2xl md:border md:border-border md:bg-surface dark:md:bg-[#121214]',
					sidebarExpanded
						? 'shadow-[0_10px_30px_rgba(0,0,0,0.06)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.4)]'
						: 'shadow-[0_1px_3px_rgba(0,0,0,0.03)]'
				]}
				style="width: {sidebarExpanded ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_RAIL}px"
				data-testid="sidebar-pane"
				data-collapsed={sidebarExpanded ? 'false' : 'true'}
				role="presentation"
				onmouseenter={onSidebarEnter}
				onmouseleave={onSidebarLeave}
				onfocusin={onSidebarFocusIn}
				onfocusout={onSidebarFocusOut}
			>
				<Sidebar
					user={data.user}
					appName={data.appName}
					collapsed={!sidebarExpanded}
					onMenuOpenChange={(o) => (sidebarMenuOpen = o)}
				/>
			</div>
			<Sheet bind:open={menuOpen} side="left" widthClass="w-72 max-w-[85vw]" ariaLabel="Navigation">
				<Sidebar user={data.user} appName={data.appName} variant="drawer" />
			</Sheet>
			<main class="min-w-0 flex-1 overflow-y-auto overscroll-y-contain bg-bg md:rounded-2xl md:border md:border-border md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:md:bg-[#111112] dark:md:shadow-[0_2px_10px_rgba(0,0,0,0.35)]">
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
				<div class="flex min-h-full flex-col">
					{#if isInWebsiteSection}
						<WebHeader {webProjectId} siteUrl={data.siteUrl} />
					{/if}
					<div class="grid min-h-0 flex-1">
						{#key page.url.pathname}
							<div
								class="[grid-area:1/1] min-w-0"
								in:scale={{ start: reducedMotion ? 1 : 0.992, opacity: 0, delay: reducedMotion ? 0 : 30, duration: reducedMotion ? 0 : 220, easing: cubicOut }}
								out:fade={{ duration: reducedMotion ? 0 : 120, easing: cubicOut }}
							>
								{@render children()}
							</div>
						{/key}
					</div>
				</div>
			</main>
		</div>
		<SearchDialog />
		<ShortcutsDialog />
		<AgentBridge />
		<ConfirmDialog
			open={Boolean(workspace.pendingCreate)}
			title={workspace.pendingCreate?.kind === 'project' ? 'Create another untitled project?' : 'Create another untitled page?'}
			message={workspace.pendingCreate?.kind === 'project'
				? 'You already have an untitled project. Do you want to create a new one anyway?'
				: 'You already have an untitled page. Do you want to create a new one anyway?'}
			confirmLabel="Create anyway"
			cancelLabel="Cancel"
			busy={workspace.creating}
			testid="confirm-create-untitled"
			onconfirm={() => void workspace.confirmCreate()}
			oncancel={() => workspace.cancelCreate()}
		/>
		<ConfirmDialog
			open={Boolean(workspace.pendingTrash)}
			title="Move “{workspace.pendingTrash?.title ?? 'Untitled'}” to Trash?"
			message="This {workspace.pendingTrash?.kind === 'project' ? 'project' : 'page'} will be moved to Trash. You can restore it anytime from Trash."
			confirmLabel="Move to Trash"
			cancelLabel="Cancel"
			danger={true}
			busy={workspace.trashing}
			testid="confirm-trash-page"
			onconfirm={() => void workspace.confirmTrash()}
			oncancel={() => workspace.cancelTrash()}
		/>
	</Tooltip.Provider>
{:else}
	{@render children()}
{/if}
