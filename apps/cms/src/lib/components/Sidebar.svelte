<script lang="ts">
	import {
		ChevronRight,
		ChevronsDownUp,
		ChevronsUpDown,
		Globe,
		Home,
		Keyboard,
		LogOut,
		Moon,
		Plus,
		Search,
		Settings,
		Sun,
		Trash2
	} from '@lucide/svelte';
	import { DropdownMenu, Tooltip } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { page } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import BrandMark from './BrandMark.svelte';
	import FavoritesSection from './shell/FavoritesSection.svelte';
	import NotificationsMenu from './shell/NotificationsMenu.svelte';
	import RecentSection from './shell/RecentSection.svelte';
	import { isMacPlatform, keyLabel } from './shell/shortcuts.js';
	import { focusRing, rowActive, sectionLabel } from './shell/styles.js';
	import TreeItem from './TreeItem.svelte';
	import { setTree, TreeController } from './tree/controller.svelte.js';
	import MovePicker from './tree/MovePicker.svelte';
	import PageMenu from './tree/PageMenu.svelte';

	let {
		user,
		appName,
		variant = 'pane',
		collapsed = false,
		onMenuOpenChange
	}: {
		user: { name: string; email: string };
		appName: string;
		variant?: 'pane' | 'drawer';
		collapsed?: boolean;
		onMenuOpenChange?: (open: boolean) => void;
	} = $props();

	let notificationsOpen = $state(false);
	let accountMenuOpen = $state(false);

	$effect(() => {
		onMenuOpenChange?.(notificationsOpen || accountMenuOpen);
	});

	const isRail = $derived(variant === 'pane' && collapsed);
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
			localStorage.setItem('flow.theme.mode', next);
			document.cookie = `flow_theme_mode=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
			const meta = document.querySelector('meta[name="theme-color"]');
			if (meta) meta.setAttribute('content', next === 'dark' ? '#111112' : '#faf9f5');
		} catch {
			/* ignore storage errors */
		}
		isDark = next === 'dark';
	}

	const currentId = $derived(page.params.id ?? null);
	const webProject = $derived(workspace.pages.find((p) => p.system_key === 'web') ?? null);
	const roots = $derived(workspace.childrenOf(null).filter((p) => p.system_key !== 'web'));
	const hasParents = $derived(workspace.parentIds.length > 0);
	const anyExpanded = $derived(workspace.parentIds.some((id) => workspace.openState(id) === true));
	const path = $derived(page.url.pathname);
	const isHome = $derived(path === '/');
	const inWeb = $derived(path.startsWith('/web') || (webProject !== null && currentId === webProject.id));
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

	// Frappe-inspired rail row: clean 13.5px typography, subtle active surface, 40px icon slot anchored on the same X axis.
	const railRow = `group flex h-9 w-full min-w-0 cursor-pointer items-center rounded-lg text-[13.5px] font-normal text-muted transition-colors duration-150 hover:bg-surface-alt/80 hover:text-text ${focusRing}`;
	const railIcon = 'grid h-9 w-10 shrink-0 place-items-center';
	const railLabel = (hidden: boolean) => [
		'min-w-0 flex-1 overflow-hidden whitespace-nowrap pr-2.5 text-left transition-[opacity,max-width] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
		hidden ? 'pointer-events-none max-w-0 opacity-0 pr-0' : 'max-w-[196px] opacity-100'
	];
	const accountItem =
		'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-text outline-none transition-colors duration-120 data-[highlighted]:bg-surface-alt';
	const railUtil = `grid h-8 w-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-text ${focusRing}`;
</script>

<aside
	class={[
		'flex h-full w-full min-w-0 flex-col bg-transparent text-text',
		variant === 'drawer' && 'border-r border-border bg-surface'
	]}
	aria-label="Sidebar"
	data-variant={variant}
	data-collapsed={isRail ? 'true' : 'false'}
>
	<!-- Brand header: brand mark stays anchored in the 60px rail slot; wordmark glides smoothly on hover -->
	<div class="flex h-14 shrink-0 items-center px-2.5">
		<a
			href="/"
			class="flex min-w-0 flex-1 items-center rounded-lg transition-opacity hover:opacity-85 {focusRing}"
			data-testid="app-name"
			aria-label={appName}
		>
			<span class="grid h-10 w-10 shrink-0 place-items-center">
				<BrandMark size={26} class="rounded-[7px] shadow-xs" />
			</span>
			<span
				class={[
					'overflow-hidden whitespace-nowrap text-[15.5px] font-semibold tracking-tight text-text transition-[opacity,max-width] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
					isRail ? 'pointer-events-none max-w-0 opacity-0' : 'max-w-[172px] pr-2 opacity-100'
				]}
			>
				{appName}
			</span>
		</a>
	</div>

	<!-- Primary accent New project CTA (always pinned in the rail, smoothly widens with label when expanded) -->
	<div class="flex shrink-0 items-center px-2.5 pb-2.5">
		<button
			type="button"
			disabled={workspace.creating}
			class="flex h-10 min-w-10 flex-1 cursor-pointer items-center overflow-hidden rounded-xl bg-accent text-white shadow-xs transition-[opacity,transform,background-color] duration-150 hover:opacity-92 active:scale-[0.98] disabled:cursor-wait disabled:opacity-65 {focusRing}"
			title="New project ({alt}+Shift+N)"
			aria-label="New project"
			onclick={() => workspace.create('project')}
			data-testid="new-database"
		>
			<span class="grid h-10 w-10 shrink-0 place-items-center">
				<Plus size={18} strokeWidth={2.25} aria-hidden="true" />
			</span>
			<span
				class={[
					'overflow-hidden whitespace-nowrap pr-3 text-[13px] font-semibold transition-[opacity,max-width] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
					isRail ? 'pointer-events-none max-w-0 opacity-0 pr-0' : 'max-w-[160px] opacity-100'
				]}
			>
				New project
			</span>
		</button>
	</div>

	<!-- Primary pinned navigation rail (icons stay locked on the same vertical axis) -->
	<Tooltip.Provider delayDuration={150} disableHoverableContent>
		<div class="shrink-0 space-y-0.5 px-2.5 pb-2">
			<Tooltip.Root disabled={!isRail}>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<a
							{...props}
							href="/"
							aria-label="Home"
							aria-current={isHome ? 'page' : undefined}
							class={[railRow, isHome && rowActive]}
						>
							<span class={railIcon}>
								<Home size={17} strokeWidth={1.85} aria-hidden="true" />
							</span>
							<span class={railLabel(isRail)}>Home</span>
						</a>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Portal>
					<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">Home</Tooltip.Content>
				</Tooltip.Portal>
			</Tooltip.Root>

			<Tooltip.Root disabled={!isRail}>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<button
							{...props}
							type="button"
							aria-label="Search"
							class={railRow}
							onclick={() => (workspace.searchOpen = true)}
							data-testid="search-open"
						>
							<span class={railIcon}>
								<Search size={17} strokeWidth={1.85} aria-hidden="true" />
							</span>
							<span class={[...railLabel(isRail), 'flex items-center justify-between gap-2']}>
								<span>Search</span>
								<kbd class="rounded-md border border-border bg-surface-alt/90 px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted">{mod}K</kbd>
							</span>
						</button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Portal>
					<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">Search ({mod}K)</Tooltip.Content>
				</Tooltip.Portal>
			</Tooltip.Root>

			<Tooltip.Root disabled={!isRail}>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<a
							{...props}
							href="/web"
							aria-label="Website"
							aria-current={inWeb ? 'page' : undefined}
							class={[railRow, inWeb && rowActive]}
							data-testid="site-routes-link"
						>
							<span class={railIcon}>
								<Globe size={17} strokeWidth={1.85} class={inWeb ? 'text-accent' : ''} aria-hidden="true" />
							</span>
							<span class={railLabel(isRail)}>Website</span>
						</a>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Portal>
					<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">Website</Tooltip.Content>
				</Tooltip.Portal>
			</Tooltip.Root>

			<Tooltip.Root disabled={!isRail}>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<a
							{...props}
							href="/trash"
							aria-label="Trash"
							aria-current={path === '/trash' ? 'page' : undefined}
							class={[railRow, path === '/trash' && rowActive]}
							data-testid="trash-link"
						>
							<span class={railIcon}>
								<Trash2 size={17} strokeWidth={1.85} aria-hidden="true" />
							</span>
							<span class={railLabel(isRail)}>Trash</span>
						</a>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Portal>
					<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">Trash</Tooltip.Content>
				</Tooltip.Portal>
			</Tooltip.Root>
		</div>
	</Tooltip.Provider>

	<div class="mx-3 border-t border-border/80"></div>

	<!-- Scrollable workspace tree (smoothly fades out while sidebar glides down to rail width) -->
	<nav
		class={[
			'flex min-h-0 flex-1 flex-col overflow-y-auto px-2.5 pt-2 pb-2 transition-opacity duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
			isRail ? 'pointer-events-none opacity-0' : 'opacity-100'
		]}
		aria-label="Pages"
		aria-hidden={isRail}
		inert={isRail}
	>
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
					<ChevronsDownUp size={13} aria-hidden="true" />
				{:else}
					<ChevronsUpDown size={13} aria-hidden="true" />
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

	<!-- Bottom sticky utility bar: gracefully transitions between stacked rail icons and sleek horizontal footer -->
	<div class="shrink-0 border-t border-border/80 px-2.5 py-2.5">
		<Tooltip.Provider delayDuration={150} disableHoverableContent>
			<div class={['flex gap-1', isRail ? 'flex-col items-center' : 'items-center justify-between']}>

				<Tooltip.Root disabled={!isRail}>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
								class={isRail ? railUtil : `grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text ${focusRing}`}
								data-testid="sidebar-theme-toggle"
								onclick={toggleTheme}
							>
								{#if isDark}
									<Sun size={16} aria-hidden="true" />
								{:else}
									<Moon size={16} aria-hidden="true" />
								{/if}
							</button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Portal>
						<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">{isDark ? 'Light mode' : 'Dark mode'}</Tooltip.Content>
					</Tooltip.Portal>
				</Tooltip.Root>

				<NotificationsMenu {isRail} {railUtil} onOpenChange={(o) => (notificationsOpen = o)} />

				<Tooltip.Root disabled={!isRail}>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								aria-label="Keyboard shortcuts"
								aria-haspopup="dialog"
								aria-keyshortcuts="?"
								class={isRail ? railUtil : `grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text ${focusRing}`}
								data-testid="shortcuts-open"
								onclick={() => (workspace.shortcutsOpen = true)}
							>
								<Keyboard size={16} aria-hidden="true" />
							</button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Portal>
						<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">Shortcuts (?)</Tooltip.Content>
					</Tooltip.Portal>
				</Tooltip.Root>

				<Tooltip.Root disabled={!isRail}>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<a
								{...props}
								href="/settings"
								aria-label="Settings"
								aria-current={path.startsWith('/settings') ? 'page' : undefined}
								class={[
									isRail ? railUtil : `grid h-8 w-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text ${focusRing}`,
									path.startsWith('/settings') && rowActive
								]}
								data-testid="settings-link"
							>
								<Settings size={16} aria-hidden="true" />
							</a>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Portal>
						<Tooltip.Content side="right" sideOffset={12} class="z-95 rounded-lg bg-text px-2.5 py-1 text-xs font-medium text-bg shadow-lg">Settings</Tooltip.Content>
					</Tooltip.Portal>
				</Tooltip.Root>

				<DropdownMenu.Root bind:open={accountMenuOpen}>
					<DropdownMenu.Trigger
						class={[
							'flex cursor-pointer items-center rounded-xl transition-colors duration-150 hover:bg-surface-alt data-[state=open]:bg-surface-alt',
							focusRing,
							isRail ? 'h-9 w-10 justify-center' : 'min-w-0 flex-1 gap-2 px-1.5 py-1 text-left'
						]}
						aria-label="Account menu"
					>
						<span class="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent ring-1 ring-accent/25" aria-hidden="true">
							{initials}
						</span>
						{#if !isRail}
							<span class="min-w-0 flex-1 overflow-hidden">
								<span class="block truncate text-[12px] font-medium leading-tight text-text">{user.name || user.email}</span>
							</span>
							<ChevronRight size={13} class="shrink-0 text-muted/70" aria-hidden="true" />
						{/if}
					</DropdownMenu.Trigger>
					<DropdownMenu.Portal>
						<DropdownMenu.Content forceMount side={isRail ? 'right' : 'top'} align={isRail ? 'end' : 'start'} sideOffset={10} collisionPadding={10}>
							{#snippet child({ wrapperProps, props, open })}
								{#if open}
									<div {...wrapperProps}>
										<div
											{...props}
											transition:fly={{ y: isRail ? 0 : 6, x: isRail ? -6 : 0, duration: 160, easing: cubicOut }}
											class="studio-popover z-80 w-64 rounded-2xl border border-border p-1.5 text-text outline-none"
										>
											<div class="flex items-center gap-2.5 px-2.5 py-2">
												<span class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent ring-1 ring-accent/30" aria-hidden="true">
													{initials}
												</span>
												<div class="min-w-0 flex-1">
													<p class="truncate text-[13px] font-semibold leading-tight text-text">{user.name || 'Workspace owner'}</p>
													<p class="truncate text-[11px] leading-tight text-muted">{user.email}</p>
												</div>
											</div>
											<DropdownMenu.Separator class="my-1 border-t border-border" />
											<DropdownMenu.Item class={accountItem}>
												{#snippet child({ props: itemProps })}
													<a {...itemProps} href="/settings">
														<Settings size={14} class="shrink-0 text-muted" aria-hidden="true" />
														<span>Settings & Theme</span>
													</a>
												{/snippet}
											</DropdownMenu.Item>
											<DropdownMenu.Item class={accountItem}>
												{#snippet child({ props: itemProps })}
													<a {...itemProps} href="/web">
														<Globe size={14} class="shrink-0 text-muted" aria-hidden="true" />
														<span>Web & Domains</span>
													</a>
												{/snippet}
											</DropdownMenu.Item>
											<DropdownMenu.Item class={accountItem} onSelect={() => (workspace.shortcutsOpen = true)}>
												<Keyboard size={14} class="shrink-0 text-muted" aria-hidden="true" />
												<span>Keyboard shortcuts</span>
											</DropdownMenu.Item>
											<DropdownMenu.Item class={accountItem} onSelect={toggleTheme}>
												{#if isDark}
													<Sun size={14} class="shrink-0 text-muted" aria-hidden="true" />
													<span>Light mode</span>
												{:else}
													<Moon size={14} class="shrink-0 text-muted" aria-hidden="true" />
													<span>Dark mode</span>
												{/if}
											</DropdownMenu.Item>
											<DropdownMenu.Separator class="my-1 border-t border-border" />
											<DropdownMenu.Item class="{accountItem} text-red-600 dark:text-red-400" onSelect={signOut}>
												<LogOut size={14} class="shrink-0" aria-hidden="true" />
												<span>Sign out</span>
											</DropdownMenu.Item>
										</div>
									</div>
								{/if}
							{/snippet}
						</DropdownMenu.Content>
					</DropdownMenu.Portal>
				</DropdownMenu.Root>
			</div>
		</Tooltip.Provider>
	</div>
</aside>
