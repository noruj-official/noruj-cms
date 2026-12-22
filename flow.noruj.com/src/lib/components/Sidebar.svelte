<script lang="ts">
	import {
		ChevronsDownUp,
		ChevronsUpDown,
		Database,
		FilePlus2,
		Globe,
		Keyboard,
		LayoutTemplate,
		LogOut,
		Moon,
		PanelLeftClose,
		Search,
		Settings,
		Sun,
		Trash2
	} from '@lucide/svelte';
	import { Tooltip } from 'bits-ui';
	import { page } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import BrandMark from './BrandMark.svelte';
	import FavoritesSection from './shell/FavoritesSection.svelte';
	import { getLayout } from './shell/layout.svelte.js';
	import RecentSection from './shell/RecentSection.svelte';
	import { isMacPlatform, keyLabel } from './shell/shortcuts.js';
	import { focusRing, iconButton, rowActive, rowHover, sectionLabel } from './shell/styles.js';
	import TreeItem from './TreeItem.svelte';
	import { setTree, TreeController } from './tree/controller.svelte.js';
	import MovePicker from './tree/MovePicker.svelte';
	import PageMenu from './tree/PageMenu.svelte';

	// `pane`: the desktop sidebar (resizable, collapsible). `drawer`: the phone overlay (fixed width, closed by its backdrop).
	let { user, appName, variant = 'pane' }: { user: { name: string; email: string }; appName: string; variant?: 'pane' | 'drawer' } = $props();

	const layout = getLayout();
	const ctl = new TreeController();
	setTree(ctl);
	onDestroy(() => ctl.dispose());

	let mod = $state('Ctrl');
	let alt = $state('Alt');
	let isDark = $state(false);

	onMount(() => {
		const mac = isMacPlatform();
		mod = keyLabel('Mod', mac);
		alt = keyLabel('Alt', mac);
		const mode = document.documentElement.dataset.themeMode;
		isDark = mode === 'dark' || (!mode && window.matchMedia('(prefers-color-scheme: dark)').matches);
	});

	function toggleTheme() {
		const next = isDark ? 'light' : 'dark';
		document.documentElement.dataset.themeMode = next;
		try {
			localStorage.setItem('flow-theme-mode', next);
		} catch {
			/* ignore storage errors */
		}
		isDark = next === 'dark';
	}

	const currentId = $derived(page.params.id ?? null);
	const roots = $derived(workspace.childrenOf(null));
	const hasParents = $derived(workspace.parentIds.length > 0);
	const anyExpanded = $derived(workspace.parentIds.some((id) => workspace.openState(id) === true));
	const path = $derived(page.url.pathname);
	const inPublishing = $derived(
		path.startsWith('/site') ||
		path.startsWith('/lab') ||
		path.startsWith('/categories') ||
		path.startsWith('/media') ||
		path.startsWith('/inbox')
	);
	const initials = $derived((user.name || user.email || 'U').trim().charAt(0).toUpperCase());

	$effect(() => {
		if (!currentId || !workspace.loaded) return;
		untrack(() => {
			for (const a of ctl.ancestors) if (workspace.openState(a) !== true) workspace.setOpen(a, true);
		});
	});

	async function signOut() {
		await authClient.signOut();
		window.location.href = '/login';
	}

	const cmsLink = `group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-muted ${rowHover} ${focusRing}`;
	const utilBtn = `inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-text ${focusRing}`;
</script>

<aside class="flex h-full w-full min-w-0 flex-col border-r border-border bg-bg text-text" aria-label="Sidebar" data-variant={variant}>
	<!-- Brand header -->
	<div class="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5">
		<a
			href="/"
			class="inline-flex min-w-0 items-center gap-2.5 rounded-lg text-[15px] font-semibold tracking-tight text-text transition-opacity hover:opacity-85 {focusRing}"
			data-testid="app-name"
		>
			<BrandMark size={26} class="rounded-lg shadow-xs" />
			<span class="truncate">{appName}</span>
		</a>
		{#if variant === 'pane'}
			<button
				type="button"
				class={iconButton}
				aria-label="Collapse sidebar"
				title="Collapse sidebar ({mod}+\)"
				aria-keyshortcuts="Control+\ Meta+\"
				data-testid="sidebar-collapse"
				onclick={() => layout.setCollapsed(true)}
			>
				<PanelLeftClose size={16} aria-hidden="true" />
			</button>
		{/if}
	</div>

	<!-- Primary create actions -->
	<div class="flex gap-1.5 px-3 pb-2">
		<button
			type="button"
			class="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent px-2.5 py-2 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:opacity-90 active:scale-[0.98] {focusRing}"
			title="New page ({alt}+N)"
			onclick={() => workspace.create('doc')}
			data-testid="new-page"
		>
			<FilePlus2 size={14} aria-hidden="true" />Page
		</button>
		<button
			type="button"
			class="group inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-semibold text-text shadow-xs transition-all duration-150 hover:border-accent/40 hover:bg-surface-alt active:scale-[0.98] {focusRing}"
			title="New project ({alt}+Shift+N)"
			onclick={() => workspace.create('project')}
			data-testid="new-database"
		>
			<Database size={14} class="text-muted transition-colors group-hover:text-accent" aria-hidden="true" />Project
		</button>
	</div>

	<!-- Search trigger -->
	<div class="px-3 pb-3">
		<button
			type="button"
			class="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-border/80 bg-surface px-2.5 py-1.5 text-left text-xs text-muted shadow-xs transition-colors duration-150 hover:border-accent/35 hover:bg-surface-alt hover:text-text {focusRing}"
			onclick={() => (workspace.searchOpen = true)}
			data-testid="search-open"
		>
			<Search size={13} class="shrink-0" aria-hidden="true" />
			<span class="flex-1">Search…</span>
			<kbd class="rounded border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-muted">{mod}K</kbd>
		</button>
	</div>

	<!-- Scrollable tree navigation -->
	<nav class="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2" aria-label="Pages">
		<FavoritesSection {currentId} />
		<RecentSection {currentId} />

		<div class="flex items-center justify-between pt-2 pr-1 pb-1 pl-1.5">
			<h2 class={sectionLabel}>Workspace</h2>
			<button
				type="button"
				class="grid h-6 w-6 cursor-pointer place-items-center rounded-md text-muted transition-all duration-150 hover:bg-surface-alt hover:text-text active:scale-90 disabled:pointer-events-none disabled:opacity-35 {focusRing}"
				aria-label={anyExpanded ? 'Collapse all pages' : 'Expand all pages'}
				aria-pressed={anyExpanded}
				title={anyExpanded ? 'Collapse all' : 'Expand all'}
				disabled={!hasParents}
				data-testid="tree-toggle-all"
				onclick={() => (anyExpanded ? workspace.collapseAll() : workspace.expandAll())}
			>
				{#if anyExpanded}
					<ChevronsDownUp size={13} class="transition-transform duration-150" aria-hidden="true" />
				{:else}
					<ChevronsUpDown size={13} class="transition-transform duration-150" aria-hidden="true" />
				{/if}
			</button>
		</div>
		{#if roots.length}
			<!-- svelte-ignore a11y_interactive_supports_focus -->
			<div
				role="tree"
				aria-label="Page tree"
				class="space-y-px"
				bind:this={ctl.root}
				onkeydown={ctl.onKeydown}
				onfocusin={ctl.onFocusIn}
				onfocusout={ctl.onFocusOut}
				ondragleave={(e) => ctl.dragLeave(e)}
				data-testid="tree"
			>
				{#each roots as item, i (item.id)}
					<TreeItem {item} {currentId} setSize={roots.length} posInSet={i + 1} />
				{/each}
			</div>
		{:else if workspace.loaded}
			<p class="px-2 py-1.5 text-xs text-muted">No pages or projects yet.</p>
		{/if}

		<!-- Drop zone below the last item -->
		<div
			class={['min-h-4 grow', ctl.dropEnd && 'shadow-[inset_0_2px_0_0_var(--accent)]']}
			role="presentation"
			ondragover={(e) => ctl.endDragOver(e)}
			ondrop={(e) => ctl.endDrop(e)}
			data-testid="tree-drop-end"
		></div>

		{#if ctl.notice}
			<p role="alert" class="mt-1 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-300" data-testid="tree-notice">{ctl.notice.text}</p>
		{/if}
	</nav>

	<PageMenu />
	<MovePicker />

	<!-- Bottom publishing & workspace footer -->
	<div class="border-t border-border bg-surface/65 p-2 backdrop-blur-xs">
		<a
			href="/site"
			class={[cmsLink, inPublishing && rowActive]}
			aria-current={inPublishing ? 'page' : undefined}
			data-testid="site-routes-link"
		>
			<span class={['grid h-5 w-5 shrink-0 place-items-center rounded-md', inPublishing ? 'bg-accent/15 text-accent' : 'bg-surface-alt text-muted']}>
				<Globe size={12} aria-hidden="true" />
			</span>
			<span class="truncate">Publishing</span>
		</a>

		<!-- Utility icon strip with tooltips -->
		<Tooltip.Provider delayDuration={200}>
			<div class="mt-2 flex items-center gap-0.5 border-t border-border/70 pt-2">
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<a {...props} href="/templates" aria-label="Templates" aria-current={path.startsWith('/templates') ? 'page' : undefined} class={[utilBtn, path.startsWith('/templates') && rowActive]} data-testid="templates-link">
								<LayoutTemplate size={15} aria-hidden="true" />
							</a>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content sideOffset={6} class="z-90 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text shadow-md">Templates</Tooltip.Content>
				</Tooltip.Root>

				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<a {...props} href="/trash" aria-label="Trash" aria-current={path === '/trash' ? 'page' : undefined} class={[utilBtn, path === '/trash' && rowActive]} data-testid="trash-link">
								<Trash2 size={15} aria-hidden="true" />
							</a>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content sideOffset={6} class="z-90 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text shadow-md">Trash</Tooltip.Content>
				</Tooltip.Root>

				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<a {...props} href="/settings" aria-label="Settings" aria-current={path.startsWith('/settings') ? 'page' : undefined} class={[utilBtn, path.startsWith('/settings') && rowActive]} data-testid="settings-link">
								<Settings size={15} aria-hidden="true" />
							</a>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content sideOffset={6} class="z-90 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text shadow-md">Settings</Tooltip.Content>
				</Tooltip.Root>

				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button {...props} type="button" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-keyshortcuts="?" class={utilBtn} data-testid="shortcuts-open" onclick={() => (workspace.shortcutsOpen = true)}>
								<Keyboard size={15} aria-hidden="true" />
							</button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content sideOffset={6} class="z-90 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text shadow-md">Shortcuts (?)</Tooltip.Content>
				</Tooltip.Root>

				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button {...props} type="button" aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} class={utilBtn} data-testid="sidebar-theme-toggle" onclick={toggleTheme}>
								{#if isDark}
									<Sun size={15} aria-hidden="true" />
								{:else}
									<Moon size={15} aria-hidden="true" />
								{/if}
							</button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content sideOffset={6} class="z-90 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text shadow-md">{isDark ? 'Light mode' : 'Dark mode'}</Tooltip.Content>
				</Tooltip.Root>
			</div>
		</Tooltip.Provider>

		<!-- User card -->
		<div class="mt-2 flex items-center gap-2 rounded-xl border border-border/80 bg-surface-alt/55 px-2 py-1.5">
			<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-semibold text-accent" aria-hidden="true">
				{initials}
			</span>
			<div class="min-w-0 flex-1">
				{#if user.name}
					<p class="truncate text-xs font-medium text-text">{user.name}</p>
				{/if}
				<p class="truncate text-[11px] text-muted" title={user.email}>{user.email}</p>
			</div>
			<button
				type="button"
				class="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-red-600 dark:hover:text-red-400 {focusRing}"
				aria-label="Sign out"
				title="Sign out"
				onclick={signOut}
				data-testid="sign-out"
			>
				<LogOut size={14} aria-hidden="true" />
			</button>
		</div>
	</div>
</aside>
