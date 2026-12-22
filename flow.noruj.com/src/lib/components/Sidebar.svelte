<script lang="ts">
	import {
		ChevronsDownUp,
		ChevronsUpDown,
		Database,
		FilePlus2,
		Globe,
		Image as ImageIcon,
		Inbox,
		Keyboard,
		Layers,
		LayoutTemplate,
		PanelLeftClose,
		Search,
		Settings,
		Tag,
		Trash2
	} from '@lucide/svelte';
	import { page } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
	import { workspace } from '#lib/workspace.svelte.js';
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

	// The modifier shown on the Search button: ⌘ on a Mac. (Decided after hydration, so the server-rendered text matches.)
	let mod = $state('Ctrl');
	let alt = $state('Alt');
	onMount(() => {
		const mac = isMacPlatform();
		mod = keyLabel('Mod', mac);
		alt = keyLabel('Alt', mac);
	});

	const currentId = $derived(page.params.id ?? null);
	const roots = $derived(workspace.childrenOf(null));
	const hasParents = $derived(workspace.parentIds.length > 0);

	// Opening a page (search, a link, the browser's back button) reveals it: its ancestors expand, even if they were
	// collapsed before. Only a change of page or the first load triggers this, so collapsing an ancestor by hand while
	// staying on the page sticks.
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

	const footerLink = `flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] text-muted ${rowHover} ${focusRing}`;
	const path = $derived(page.url.pathname);
</script>

<aside class="flex h-full w-full min-w-0 flex-col border-r border-border bg-surface-alt/45 text-text" aria-label="Sidebar" data-variant={variant}>
	<div class="flex items-center justify-between gap-2 px-3 py-3">
		<a href="/" class="inline-flex min-w-0 items-center gap-2 rounded-md text-[15px] font-semibold tracking-tight text-text {focusRing}" data-testid="app-name">
			<span class="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
				<Database size={13} aria-hidden="true" />
			</span>
			<span class="truncate">{appName}</span>
		</a>
		{#if variant === 'pane'}
			<button type="button" class={iconButton} aria-label="Collapse sidebar" title="Collapse sidebar ({mod}+\)" aria-keyshortcuts="Control+\ Meta+\" data-testid="sidebar-collapse" onclick={() => layout.setCollapsed(true)}>
				<PanelLeftClose size={15} aria-hidden="true" />
			</button>
		{/if}
	</div>

	<div class="flex gap-1.5 px-3 pb-2">
		<button
			type="button"
			class="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity duration-150 hover:opacity-90 {focusRing}"
			title="New page ({alt}+N)"
			onclick={() => workspace.create('doc')}
			data-testid="new-page"
		>
			<FilePlus2 size={13} aria-hidden="true" />Page
		</button>
		<button
			type="button"
			class="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text shadow-xs transition-colors duration-150 hover:bg-surface-alt {focusRing}"
			title="New project database ({alt}+Shift+N)"
			onclick={() => workspace.create('database')}
			data-testid="new-database"
		>
			<Database size={13} class="text-muted" aria-hidden="true" />Project
		</button>
	</div>

	<div class="px-3 pb-2.5">
		<button
			type="button"
			class="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-left text-xs text-muted shadow-xs transition-colors duration-150 hover:bg-surface-alt hover:text-text {focusRing}"
			onclick={() => (workspace.searchOpen = true)}
			data-testid="search-open"
		>
			<Search size={13} class="shrink-0" aria-hidden="true" />
			<span class="flex-1">Search…</span>
			<kbd class="rounded border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-muted">{mod}K</kbd>
		</button>
	</div>

	<nav class="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2" aria-label="Pages">
		<FavoritesSection {currentId} />
		<RecentSection {currentId} />

		<div class="flex items-center justify-between pt-3 pr-1 pb-1 pl-2">
			<h2 class={sectionLabel}>Pages</h2>
			<div class="flex gap-0.5">
				<button type="button" class={iconButton} aria-label="Collapse all pages" title="Collapse all" disabled={!hasParents} data-testid="tree-collapse-all" onclick={() => workspace.collapseAll()}>
					<ChevronsDownUp size={13} aria-hidden="true" />
				</button>
				<button type="button" class={iconButton} aria-label="Expand all pages" title="Expand all" disabled={!hasParents} data-testid="tree-expand-all" onclick={() => workspace.expandAll()}>
					<ChevronsUpDown size={13} aria-hidden="true" />
				</button>
			</div>
		</div>
		{#if roots.length}
			<!-- The tree itself handles the keyboard through the focused row (roving tabindex), so it is not a tab stop. -->
			<!-- svelte-ignore a11y_interactive_supports_focus -->
			<div
				role="tree"
				aria-label="Page tree"
				class="space-y-0.5"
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
			<p class="px-2 py-1.5 text-xs text-muted">No pages yet.</p>
		{/if}

		<!-- Blank space under the last page: dropping a dragged page here puts it last at the top level. -->
		<div
			class={['min-h-10 grow', ctl.dropEnd && 'shadow-[inset_0_2px_0_0_var(--accent)]']}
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

	<div class="border-t border-border bg-surface/50 p-2">
		<p class="mb-1 px-2 {sectionLabel}">noruj.com CMS</p>
		<div class="mb-2 grid grid-cols-2 gap-0.5">
			<a href="/site" class={[footerLink, 'col-span-2', path.startsWith('/site') && rowActive]} aria-current={path.startsWith('/site') ? 'page' : undefined} data-testid="site-routes-link"><Layers size={14} aria-hidden="true" />Site &amp; Routes</a>
			<a href="/lab" class={[footerLink, path.startsWith('/lab') && rowActive]} aria-current={path.startsWith('/lab') ? 'page' : undefined} data-testid="lab-link"><Globe size={14} aria-hidden="true" />Content</a>
			<a href="/categories" class={[footerLink, path.startsWith('/categories') && rowActive]} aria-current={path.startsWith('/categories') ? 'page' : undefined} data-testid="categories-link"><Tag size={14} aria-hidden="true" />Categories</a>
			<a href="/media" class={[footerLink, path.startsWith('/media') && rowActive]} aria-current={path.startsWith('/media') ? 'page' : undefined} data-testid="media-link"><ImageIcon size={14} aria-hidden="true" />Media</a>
			<a href="/inbox" class={[footerLink, path.startsWith('/inbox') && rowActive]} aria-current={path.startsWith('/inbox') ? 'page' : undefined} data-testid="inbox-link"><Inbox size={14} aria-hidden="true" />Inbox</a>
		</div>
		<div class="grid grid-cols-2 gap-0.5 border-t border-border/60 pt-1.5">
			<a href="/templates" class={[footerLink, path.startsWith('/templates') && rowActive]} aria-current={path.startsWith('/templates') ? 'page' : undefined} data-testid="templates-link"><LayoutTemplate size={14} aria-hidden="true" />Templates</a>
			<a href="/trash" class={[footerLink, path === '/trash' && rowActive]} aria-current={path === '/trash' ? 'page' : undefined} data-testid="trash-link"><Trash2 size={14} aria-hidden="true" />Trash</a>
			<a href="/settings" class={[footerLink, path.startsWith('/settings') && rowActive]} aria-current={path.startsWith('/settings') ? 'page' : undefined} data-testid="settings-link"><Settings size={14} aria-hidden="true" />Settings</a>
			<button type="button" class="{footerLink} cursor-pointer text-left" aria-haspopup="dialog" aria-keyshortcuts="?" title="Keyboard shortcuts (?)" data-testid="shortcuts-open" onclick={() => (workspace.shortcutsOpen = true)}><Keyboard size={14} aria-hidden="true" />Shortcuts</button>
		</div>
		<div class="mt-1.5 flex items-center justify-between gap-2 border-t border-border/60 px-2 pt-2 pb-0.5">
			<span class="min-w-0 truncate text-xs text-muted" title={user.email}>{user.email}</span>
			<button type="button" class="shrink-0 cursor-pointer rounded text-xs font-medium text-muted hover:text-text hover:underline {focusRing}" onclick={signOut} data-testid="sign-out">Sign out</button>
		</div>
	</div>
</aside>
