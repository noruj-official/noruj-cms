<script lang="ts">
	import { Menu, Moon, Search, Sun, X } from '@lucide/svelte';
	import BrandMark from './BrandMark.svelte';
	import Sheet from './Sheet.svelte';
	import type { HeaderVariant } from '../site-content.js';
	import type { BrandLogoMode, BrandLogoTone, BrandLogoVariant } from '../site-content.js';
	import { sanitizeBlockUrl } from '../blocks.js';

	export interface HeaderBarNavItem {
		label: string;
		href: string;
	}

	interface Props {
		variant?: HeaderVariant;
		brandName?: string;
		logoUrl?: string;
		logoDarkUrl?: string;
		logoAlt?: string;
		logoMode?: BrandLogoMode;
		logoVariant?: BrandLogoVariant;
		logoTone?: BrandLogoTone;
		navItems?: HeaderBarNavItem[];
		currentPath?: string;
		secondaryLabel?: string;
		secondaryHref?: string;
		primaryLabel?: string;
		primaryHref?: string;
		showThemeToggle?: boolean;
		showSearch?: boolean;
		sticky?: boolean;
		showBackdrop?: boolean;
		showBorder?: boolean;
		previewMode?: boolean;
		onToggleTheme?: () => void;
	}

	let {
		variant = 'classic',
		brandName = 'Your Brand',
		logoUrl = '',
		logoDarkUrl = '',
		logoAlt = '',
		logoMode = 'monogram',
		logoVariant = 'n',
		logoTone = 'accent',
		navItems = [],
		currentPath = '/',
		secondaryLabel = '',
		secondaryHref = '',
		primaryLabel = '',
		primaryHref = '',
		showThemeToggle = true,
		showSearch = false,
		sticky = false,
		showBackdrop = true,
		showBorder = true,
		previewMode = false,
		onToggleTheme
	}: Props = $props();

	let mobileOpen = $state(false);
	let themePreview = $state<'light' | 'dark'>('light');

	const hasLogoImage = $derived(
		Boolean(logoUrl) && (logoMode === 'image' || logoMode === 'both')
	);
	const showBrandText = $derived(logoMode !== 'image' || !logoUrl);
	const safeLogoUrl = $derived(sanitizeBlockUrl(logoUrl));
	const safeLogoDarkUrl = $derived(sanitizeBlockUrl(logoDarkUrl));
	const safeSecondaryHref = $derived(sanitizeBlockUrl(secondaryHref, { allowMailto: true }) || '#');
	const safePrimaryHref = $derived(sanitizeBlockUrl(primaryHref, { allowMailto: true }) || '#');

	function isExternalHref(href: string): boolean {
		return /^https?:\/\//i.test(href);
	}

	function isActive(href: string): boolean {
		if (!href || href.startsWith('#')) return false;
		return currentPath === href || (href !== '/' && currentPath.startsWith(href));
	}

	function handleThemeToggle(target?: 'light' | 'dark') {
		if (target) {
			themePreview = target;
		} else {
			themePreview = themePreview === 'dark' ? 'light' : 'dark';
		}
		if (onToggleTheme) {
			onToggleTheme();
			return;
		}
		if (typeof document !== 'undefined') {
			const root = document.documentElement;
			const currentDark = root.dataset.themeMode === 'dark' || root.dataset.theme === 'dark';
			const next = target ?? (currentDark ? 'light' : 'dark');
			root.dataset.theme = next;
			root.dataset.themeMode = next;
			try {
				localStorage.setItem('noruj-cms-theme', next);
			} catch {}
		}
	}
</script>

{#snippet brandContent()}
	<a
		href={previewMode ? undefined : '/'}
		onclick={(e) => {
			if (previewMode) e.preventDefault();
		}}
		aria-label={brandName}
		class="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[var(--text)] no-underline"
	>
		{#if hasLogoImage && safeLogoUrl}
			<img
				src={safeLogoUrl}
				alt={logoAlt || brandName}
				class={[
					'h-7 w-auto max-w-[140px] object-contain',
					safeLogoDarkUrl && 'shb-logo-light'
				]}
			/>
			{#if safeLogoDarkUrl}
				<img
					src={safeLogoDarkUrl}
					alt={logoAlt || brandName}
					class="shb-logo-dark h-7 w-auto max-w-[140px] object-contain"
				/>
			{/if}
		{:else}
			<span class={[variant === 'minimal-split' && 'grid size-8 place-items-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] shadow-xs']}>
				<BrandMark size={variant === 'minimal-split' ? 22 : 30} variant={logoVariant} tone={logoTone} />
			</span>
		{/if}
		{#if showBrandText}
			<span
				class={[
					variant === 'overlay-fluted'
						? 'font-sans text-xs font-semibold tracking-[0.14em] uppercase'
						: variant === 'floating-island'
							? 'font-sans text-[15px] font-bold tracking-[-0.03em]'
							: variant === 'rounded-bar'
								? 'font-sans text-[19px] font-medium tracking-[-0.025em]'
								: variant === 'minimal-split'
									? 'font-sans text-[18px] font-semibold tracking-[-0.025em]'
									: 'font-sans text-[19px] font-semibold tracking-[-0.025em]'
				]}
			>
				{brandName}
			</span>
		{/if}
	</a>
{/snippet}

{#snippet mobileDrawer(extraItems?: HeaderBarNavItem[])}
	<Sheet bind:open={mobileOpen} side="right" widthClass="w-[min(84vw,320px)]" ariaLabel="Mobile navigation">
		<div class="flex h-full flex-col gap-5 bg-[var(--surface)] p-5 text-[var(--text)]">
			<div class="flex items-center justify-between border-b border-[var(--border)] pb-3">
				{@render brandContent()}
				<button
					type="button"
					class="grid size-9 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					aria-label="Close navigation"
					onclick={() => (mobileOpen = false)}
				>
					<X size={18} />
				</button>
			</div>
			<nav class="flex flex-col gap-1" aria-label="Mobile navigation">
				{#each extraItems ?? navItems as item (`${item.label}:${item.href}`)}
					<a
						href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
							mobileOpen = false;
						}}
						aria-current={isActive(item.href) ? 'page' : undefined}
						class="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--text)] aria-[current=page]:bg-[var(--surface-alt)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--text)]"
					>
						{item.label}
					</a>
				{/each}
			</nav>
			{#if secondaryLabel || primaryLabel || showThemeToggle}
				<div class="mt-auto flex flex-col gap-2 border-t border-[var(--border)] pt-4">
					{#if secondaryLabel}
						<a
							href={previewMode ? undefined : safeSecondaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
								mobileOpen = false;
							}}
							class="inline-flex w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text)]"
						>
							{secondaryLabel}
						</a>
					{/if}
					{#if primaryLabel}
						<a
							href={previewMode ? undefined : safePrimaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
								mobileOpen = false;
							}}
							target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
							rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
							class="inline-flex w-full items-center justify-center rounded-xl bg-[var(--text)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)]"
						>
							{primaryLabel}
						</a>
					{/if}
					{#if showThemeToggle}
						<button
							type="button"
							onclick={() => handleThemeToggle()}
							class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
						>
							<Sun size={14} aria-hidden="true" />
							<span>Switch theme</span>
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</Sheet>
{/snippet}

{#if variant === 'glass-pill'}
	<!-- Glass Pill: translucent nav capsule + segmented theme toggle -->
	<div
		class={[
			'shb-root w-full transition-colors',
			sticky && !previewMode && 'sticky top-0 z-40',
			showBackdrop ? 'bg-[var(--bg)]/60 px-4 py-3.5 backdrop-blur-md sm:px-8 sm:py-4' : 'px-4 py-3 sm:px-6'
		]}
	>
		<div class="mx-auto flex w-full max-w-[var(--max-w,1220px)] items-center justify-between gap-4">
			<div class="shrink-0">
				{@render brandContent()}
			</div>

			<div
				class={[
					'hidden items-center gap-1 rounded-[16px] bg-[var(--surface)]/65 p-1.5 shadow-[0_8px_28px_-14px_rgba(0,0,0,0.16)] backdrop-blur-md md:flex',
					showBorder && 'border border-[var(--border)]'
				]}
			>
				<nav class="flex items-center gap-0.5 px-1.5" aria-label="Primary navigation">
					{#each navItems as item (`${item.label}:${item.href}`)}
						<a
							href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							aria-current={isActive(item.href) ? 'page' : undefined}
							class="rounded-[10px] px-3 py-1.5 text-[13px] font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--text)] aria-[current=page]:bg-[var(--surface-alt)] aria-[current=page]:text-[var(--text)]"
						>
							{item.label}
						</a>
					{/each}
				</nav>

				{#if secondaryLabel || primaryLabel || showSearch}
					<div class="mx-1 h-4 w-px bg-[var(--border)]" aria-hidden="true"></div>
				{/if}

				<div class="flex items-center gap-1.5 pl-1">
					{#if showSearch}
						<a
							href={previewMode ? undefined : '/search'}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							aria-label="Search"
							class="grid size-8 place-items-center rounded-[10px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
						>
							<Search size={15} />
						</a>
					{/if}
					{#if secondaryLabel}
						<a
							href={previewMode ? undefined : safeSecondaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							class="rounded-[10px] px-3 py-1.5 text-[13px] font-medium whitespace-nowrap text-[var(--text)] transition-colors hover:bg-[var(--surface-alt)]"
						>
							{secondaryLabel}
						</a>
					{/if}
					{#if primaryLabel}
						<a
							href={previewMode ? undefined : safePrimaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
							rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
							class="rounded-[12px] bg-[var(--text)] px-4 py-1.5 text-[13px] font-semibold whitespace-nowrap text-[var(--bg)] shadow-xs transition-opacity hover:opacity-90"
						>
							{primaryLabel}
						</a>
					{/if}
				</div>
			</div>

			<div class="flex shrink-0 items-center gap-2">
				{#if showThemeToggle}
					<div
						role="group"
						aria-label="Color theme"
						class="hidden items-center gap-0.5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)]/65 p-1 backdrop-blur-md md:flex"
					>
						<button
							type="button"
							aria-label="Light theme"
							onclick={() => handleThemeToggle('light')}
							class={[
								'grid size-8 cursor-pointer place-items-center rounded-[10px] transition-all',
								themePreview === 'light'
									? 'bg-[var(--bg)] text-[var(--text)] shadow-xs ring-1 ring-[var(--border)]'
									: 'text-[var(--text-muted)] hover:text-[var(--text)]'
							]}
						>
							<Sun size={15} />
						</button>
						<button
							type="button"
							aria-label="Dark theme"
							onclick={() => handleThemeToggle('dark')}
							class={[
								'grid size-8 cursor-pointer place-items-center rounded-[10px] transition-all',
								themePreview === 'dark'
									? 'bg-[var(--bg)] text-[var(--text)] shadow-xs ring-1 ring-[var(--border)]'
									: 'text-[var(--text-muted)] hover:text-[var(--text)]'
							]}
						>
							<Moon size={15} />
						</button>
					</div>
				{/if}
				<button
					type="button"
					aria-label="Open navigation menu"
					onclick={() => (mobileOpen = true)}
					class="grid size-9 cursor-pointer place-items-center rounded-[12px] border border-[var(--border)] bg-[var(--surface)]/65 text-[var(--text)] backdrop-blur-md md:hidden"
				>
					<Menu size={18} />
				</button>
			</div>
		</div>
	</div>
	{@render mobileDrawer()}

{:else if variant === 'rounded-bar'}
	<!-- Rounded Bar: elevated bar with rounded bottom corners, right-aligned links, pill CTA -->
	<div
		class={[
			'shb-root w-full',
			sticky && !previewMode && 'sticky top-0 z-40',
			showBackdrop && 'px-2 pb-2 sm:px-4 sm:pb-2.5'
		]}
	>
		<div
			class={[
				'mx-auto flex w-full max-w-[var(--max-w,1220px)] items-center justify-between gap-4 border-[var(--border)] bg-[var(--surface)] px-5 py-3 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.18)] sm:px-8 sm:py-3.5',
				showBackdrop ? ['rounded-b-[28px]', showBorder && 'border border-t-0'] : showBorder && 'border-b'
			]}
		>
			<div class="shrink-0">
				{@render brandContent()}
			</div>

			<div class="hidden items-center gap-6 md:flex">
				<nav class="flex items-center gap-5 lg:gap-6" aria-label="Primary navigation">
					{#each navItems as item (`${item.label}:${item.href}`)}
						<a
							href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							aria-current={isActive(item.href) ? 'page' : undefined}
							class="text-[13px] font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:text-[var(--text)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--text)]"
						>
							{item.label}
						</a>
					{/each}
				</nav>

				<div class="flex items-center gap-2.5">
					{#if showSearch}
						<a
							href={previewMode ? undefined : '/search'}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							aria-label="Search"
							class="grid size-9 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
						>
							<Search size={16} />
						</a>
					{/if}
					{#if showThemeToggle}
						<button
							type="button"
							aria-label="Switch theme"
							onclick={() => handleThemeToggle()}
							class="grid size-9 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
						>
							<span class="shb-icon-moon"><Moon size={16} /></span>
							<span class="shb-icon-sun"><Sun size={16} /></span>
						</button>
					{/if}
					{#if secondaryLabel}
						<a
							href={previewMode ? undefined : safeSecondaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							class="text-[13px] font-medium whitespace-nowrap text-[var(--text-muted)] hover:text-[var(--text)]"
						>
							{secondaryLabel}
						</a>
					{/if}
					{#if primaryLabel}
						<a
							href={previewMode ? undefined : safePrimaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
							rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
							class="inline-flex items-center justify-center rounded-full bg-[var(--text)] px-6 py-2.5 text-[13px] font-semibold whitespace-nowrap text-[var(--bg)] shadow-xs transition-opacity hover:opacity-90"
						>
							{primaryLabel}
						</a>
					{/if}
				</div>
			</div>

			<button
				type="button"
				aria-label="Open navigation menu"
				onclick={() => (mobileOpen = true)}
				class="grid size-9 cursor-pointer place-items-center rounded-full text-[var(--text)] hover:bg-[var(--surface-alt)] md:hidden"
			>
				<Menu size={20} />
			</button>
		</div>
	</div>
	{@render mobileDrawer()}

{:else if variant === 'overlay-fluted'}
	<!-- Overlay Bar: minimalist transparent/frosted frame with right-aligned links and pill CTA -->
	<div
		class={[
			'shb-root w-full',
			sticky && !previewMode && 'sticky top-0 z-40',
			showBackdrop && 'px-2 pt-2 sm:px-4 sm:pt-3'
		]}
	>
		<div
			class={[
				'mx-auto flex w-full max-w-[var(--max-w,1220px)] items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5',
				showBackdrop
					? ['rounded-t-[20px] bg-[var(--surface-alt)]/55 backdrop-blur-md', showBorder && 'border border-b-0 border-[var(--border)]']
					: 'bg-transparent'
			]}
		>
			<div class="shrink-0">
				{@render brandContent()}
			</div>

			<div class="hidden items-center gap-6 md:flex">
				<nav class="flex items-center gap-5 lg:gap-6" aria-label="Primary navigation">
					{#each navItems as item (`${item.label}:${item.href}`)}
						<a
							href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							aria-current={isActive(item.href) ? 'page' : undefined}
							class="text-[13px] font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:text-[var(--text)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--text)]"
						>
							{item.label}
						</a>
					{/each}
				</nav>

				<div class="flex items-center gap-2.5">
					{#if showSearch}
						<a
							href={previewMode ? undefined : '/search'}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							aria-label="Search"
							class="grid size-8 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
						>
							<Search size={15} />
						</a>
					{/if}
					{#if showThemeToggle}
						<button
							type="button"
							aria-label="Switch theme"
							onclick={() => handleThemeToggle()}
							class="grid size-8 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
						>
							<span class="shb-icon-moon"><Moon size={15} /></span>
							<span class="shb-icon-sun"><Sun size={15} /></span>
						</button>
					{/if}
					{#if secondaryLabel}
						<a
							href={previewMode ? undefined : safeSecondaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							class="text-[13px] font-medium whitespace-nowrap text-[var(--text-muted)] hover:text-[var(--text)]"
						>
							{secondaryLabel}
						</a>
					{/if}
					{#if primaryLabel}
						<a
							href={previewMode ? undefined : safePrimaryHref}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
							rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
							class="inline-flex items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2 text-[13px] font-semibold whitespace-nowrap text-[var(--text)] shadow-xs transition-colors hover:bg-[var(--surface-alt)]"
						>
							{primaryLabel}
						</a>
					{/if}
				</div>
			</div>

			<button
				type="button"
				aria-label="Open navigation menu"
				onclick={() => (mobileOpen = true)}
				class="grid size-9 cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)]/70 text-[var(--text)] md:hidden"
			>
				<Menu size={19} />
			</button>
		</div>
	</div>
	{@render mobileDrawer()}

{:else if variant === 'floating-island'}
	<!-- Floating Island: compact centered capsule with dual outlined and solid CTAs -->
	<div
		class={[
			'shb-root w-full px-4',
			sticky && !previewMode && 'sticky top-0 z-40',
			showBackdrop ? 'py-4 sm:py-5' : 'py-3'
		]}
	>
		<div
			class={[
				'mx-auto flex w-full max-w-[min(var(--max-w,1220px),960px)] items-center justify-between gap-4 rounded-[20px] bg-[var(--surface)] px-4 py-2 shadow-[0_12px_32px_-14px_rgba(0,0,0,0.14)] sm:px-5',
				showBorder && 'border border-[var(--border)]'
			]}
		>
			<div class="shrink-0 pl-1">
				{@render brandContent()}
			</div>

			<nav class="hidden items-center gap-4 lg:gap-5 md:flex" aria-label="Primary navigation">
				{#each navItems as item (`${item.label}:${item.href}`)}
					<a
						href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						aria-current={isActive(item.href) ? 'page' : undefined}
						class="text-[13px] font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:text-[var(--text)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--text)]"
					>
						{item.label}
					</a>
				{/each}
			</nav>

			<div class="hidden shrink-0 items-center gap-2 md:flex">
				{#if showSearch}
					<a
						href={previewMode ? undefined : '/search'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						aria-label="Search"
						class="grid size-8 place-items-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					>
						<Search size={15} />
					</a>
				{/if}
				{#if showThemeToggle}
					<button
						type="button"
						aria-label="Switch theme"
						onclick={() => handleThemeToggle()}
						class="grid size-8 cursor-pointer place-items-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					>
						<span class="shb-icon-moon"><Moon size={15} /></span>
						<span class="shb-icon-sun"><Sun size={15} /></span>
					</button>
				{/if}
				{#if secondaryLabel}
					<a
						href={previewMode ? undefined : safeSecondaryHref}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						class="inline-flex items-center justify-center rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-[13px] font-medium whitespace-nowrap text-[var(--text)] transition-colors hover:bg-[var(--surface-alt)]"
					>
						{secondaryLabel}
					</a>
				{/if}
				{#if primaryLabel}
					<a
						href={previewMode ? undefined : safePrimaryHref}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
						rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
						class="inline-flex items-center justify-center rounded-[12px] bg-[var(--text)] px-4 py-1.5 text-[13px] font-medium whitespace-nowrap text-[var(--bg)] shadow-xs transition-opacity hover:opacity-90"
					>
						{primaryLabel}
					</a>
				{/if}
			</div>

			<button
				type="button"
				aria-label="Open navigation menu"
				onclick={() => (mobileOpen = true)}
				class="grid size-8 cursor-pointer place-items-center rounded-[10px] text-[var(--text)] hover:bg-[var(--surface-alt)] md:hidden"
			>
				<Menu size={18} />
			</button>
		</div>
	</div>
	{@render mobileDrawer()}

{:else if variant === 'minimal-split'}
	<!-- Minimal Split: spacious 3-zone bar with centered muted links and solid CTA -->
	<div
		class={[
			'shb-root w-full',
			sticky && !previewMode && 'sticky top-0 z-40',
			showBackdrop && 'px-2 pt-2 sm:px-4 sm:pt-3'
		]}
	>
		<div
			class={[
				'mx-auto flex w-full max-w-[var(--max-w,1220px)] items-center justify-between gap-4 border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 sm:px-8 sm:py-4',
				showBackdrop
					? ['rounded-t-[20px] shadow-[0_-2px_20px_-10px_rgba(0,0,0,0.08)]', showBorder && 'border border-b-0']
					: showBorder && 'border-b'
			]}
		>
			<div class="shrink-0">
				{@render brandContent()}
			</div>

			<nav class="hidden items-center gap-6 lg:gap-7 md:flex" aria-label="Primary navigation">
				{#each navItems as item (`${item.label}:${item.href}`)}
					<a
						href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						aria-current={isActive(item.href) ? 'page' : undefined}
						class="text-[13.5px] font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:text-[var(--text)] aria-[current=page]:text-[var(--text)]"
					>
						{item.label}
					</a>
				{/each}
			</nav>

			<div class="hidden shrink-0 items-center gap-4 md:flex">
				{#if showSearch}
					<a
						href={previewMode ? undefined : '/search'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						aria-label="Search"
						class="grid size-8 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					>
						<Search size={15} />
					</a>
				{/if}
				{#if showThemeToggle}
					<button
						type="button"
						aria-label="Switch theme"
						onclick={() => handleThemeToggle()}
						class="grid size-8 cursor-pointer place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					>
						<span class="shb-icon-moon"><Moon size={15} /></span>
						<span class="shb-icon-sun"><Sun size={15} /></span>
					</button>
				{/if}
				{#if secondaryLabel}
					<a
						href={previewMode ? undefined : safeSecondaryHref}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						class="text-[13.5px] font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
					>
						{secondaryLabel}
					</a>
				{/if}
				{#if primaryLabel}
					<a
						href={previewMode ? undefined : safePrimaryHref}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
						rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
						class="inline-flex items-center justify-center rounded-[10px] bg-[var(--text)] px-5 py-2 text-[13.5px] font-medium whitespace-nowrap text-[var(--bg)] shadow-xs transition-opacity hover:opacity-90"
					>
						{primaryLabel}
					</a>
				{/if}
			</div>

			<button
				type="button"
				aria-label="Open navigation menu"
				onclick={() => (mobileOpen = true)}
				class="grid size-9 cursor-pointer place-items-center rounded-lg text-[var(--text)] hover:bg-[var(--surface-alt)] md:hidden"
			>
				<Menu size={19} />
			</button>
		</div>
	</div>
	{@render mobileDrawer()}

{:else}
	<!-- Classic default header -->
	<div
		class={[
			'shb-root w-full bg-[var(--bg)]/85 backdrop-blur-md',
			showBorder && 'border-b border-[var(--border)]/85',
			sticky && !previewMode && 'sticky top-0 z-40'
		]}
	>
		<div class="mx-auto flex h-16 w-full max-w-[var(--max-w,1220px)] items-center justify-between gap-4 px-5">
			<div class="shrink-0">
				{@render brandContent()}
			</div>

			<nav class="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
				{#each navItems as item (`${item.label}:${item.href}`)}
					<a
						href={previewMode ? undefined : sanitizeBlockUrl(item.href, { allowMailto: true }) || '#'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						aria-current={isActive(item.href) ? 'page' : undefined}
						class="rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--text)] aria-[current=page]:bg-[var(--surface-alt)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--text)]"
					>
						{item.label}
					</a>
				{/each}
			</nav>

			<div class="flex shrink-0 items-center gap-1.5">
				{#if secondaryLabel}
					<a
						href={previewMode ? undefined : safeSecondaryHref}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						class="hidden rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)] sm:inline-flex"
					>
						{secondaryLabel}
					</a>
				{/if}
				{#if primaryLabel}
					<a
						href={previewMode ? undefined : safePrimaryHref}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						target={isExternalHref(safePrimaryHref) ? '_blank' : undefined}
						rel={isExternalHref(safePrimaryHref) ? 'noopener noreferrer' : undefined}
						class="hidden rounded-lg bg-[var(--text)] px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-[var(--bg)] hover:opacity-90 sm:inline-flex"
					>
						{primaryLabel}
					</a>
				{/if}
				{#if showSearch}
					<a
						href={previewMode ? undefined : '/search'}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						aria-label="Search"
						class="grid size-9 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					>
						<Search size={18} />
					</a>
				{/if}
				{#if showThemeToggle}
					<button
						type="button"
						aria-label="Switch theme"
						onclick={() => handleThemeToggle()}
						class="grid size-9 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
					>
						<span class="shb-icon-moon"><Moon size={18} /></span>
						<span class="shb-icon-sun"><Sun size={18} /></span>
					</button>
				{/if}
				<button
					type="button"
					aria-label="Open navigation menu"
					onclick={() => (mobileOpen = true)}
					class="grid size-9 cursor-pointer place-items-center rounded-full text-[var(--text)] hover:bg-[var(--surface-alt)] md:hidden"
				>
					<Menu size={20} />
				</button>
			</div>
		</div>
	</div>
	{@render mobileDrawer()}
{/if}

<style>
	.shb-logo-dark,
	.shb-icon-sun {
		display: none;
	}
	:global([data-theme="dark"]) .shb-logo-light,
	:global([data-theme="dark"]) .shb-icon-moon {
		display: none;
	}
	:global([data-theme="dark"]) .shb-logo-dark,
	:global([data-theme="dark"]) .shb-icon-sun {
		display: block;
	}
</style>
