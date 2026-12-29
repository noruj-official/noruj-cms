<script lang="ts">
	import Menu from "@lucide/svelte/icons/menu";
	import Search from "@lucide/svelte/icons/search";
	import X from "@lucide/svelte/icons/x";
	import Sun from "@lucide/svelte/icons/sun";
	import Moon from "@lucide/svelte/icons/moon";
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import { Tooltip } from "bits-ui";
	import BrandMark from "#ui/components/BrandMark.svelte";
	import PageBlocks from "#ui/components/PageBlocks.svelte";
	import Sheet from "#ui/components/Sheet.svelte";
	import SiteHeaderBar from "#ui/components/SiteHeaderBar.svelte";
	import SiteFooterBar from "#ui/components/SiteFooterBar.svelte";
	import type { CustomSiteDataContext } from "#ui/custom-blocks.js";
	import { designTokensToStyle, themeColorForMode } from "#ui/theme.js";
	import UiTooltip from "#lib/components/UiTooltip.svelte";
	import { afterNavigate, onNavigate } from "$app/navigation";
	import "@fontsource/instrument-serif/400.css";
	import "@fontsource/instrument-serif/400-italic.css";
	import "@fontsource-variable/inter";
	import "@fontsource/jetbrains-mono/400.css";
	import "@fontsource/jetbrains-mono/500.css";
	import "../lib/styles/app.css";
	import { page } from "$app/state";

	let { data, children } = $props();
	let open = $state(false);
	const navLinks = $derived(data.navLinks);
	const siteTheme = $derived(data.theme);
	const brand = $derived(data.siteContent.brand);
	const social = $derived(data.siteContent.social);
	const header = $derived(data.siteContent.header);
	const footer = $derived(data.siteContent.footer);

	const hasLogoImage = $derived(
		Boolean(brand.logoUrl) && (brand.logoMode === "image" || brand.logoMode === "both"),
	);
	const showMonogram = $derived(
		brand.logoMode === "monogram" || !brand.logoUrl,
	);
	const showBrandText = $derived(
		brand.logoMode !== "image" || !brand.logoUrl,
	);
	const logoAltText = $derived(brand.logoAlt || brand.name);

	const currentYear = new Date().getFullYear();
	const footerTagline = $derived(footer.tagline?.trim() || brand.tagline || "");
	const footerCopyright = $derived(
		footer.copyright
			? footer.copyright.replaceAll("{year}", String(currentYear))
			: `© ${currentYear} ${brand.name}`,
	);
	const faviconType = $derived.by(() => {
		const url = brand.faviconUrl.toLowerCase();
		if (url.endsWith(".svg")) return "image/svg+xml";
		if (url.endsWith(".png")) return "image/png";
		if (url.endsWith(".webp")) return "image/webp";
		if (url.endsWith(".ico")) return "image/x-icon";
		return undefined;
	});

	const socialItems = $derived.by(() => {
		const items: Array<{ label: string; href: string; external: boolean }> = [];
		const youtubeHref = data.youtubeUrl || social.youtube;
		if (youtubeHref) items.push({ label: "YouTube", href: youtubeHref, external: true });
		if (social.linkedin) items.push({ label: "LinkedIn", href: social.linkedin, external: true });
		if (social.github) items.push({ label: "GitHub", href: social.github, external: true });
		if (social.x) items.push({ label: "X", href: social.x, external: true });
		if (social.email) items.push({ label: "Email", href: `mailto:${social.email}`, external: false });
		if (social.website) items.push({ label: "Website", href: social.website, external: true });
		if (social.rssEnabled) items.push({ label: "RSS", href: "/rss.xml", external: false });
		return items;
	});

	const footerLinks = $derived(footer.links);

	const hasCustomHeader = $derived(
		Boolean(data.customHeader && data.customHeader.blocks.some((b) => !b.hidden)),
	);
	const hasCustomFooter = $derived(
		Boolean(data.customFooter && data.customFooter.blocks.some((b) => !b.hidden)),
	);
	const chromeSiteData = $derived<CustomSiteDataContext>({
		brand: {
			name: brand.name,
			tagline: brand.tagline,
			logoUrl: brand.logoUrl,
			logoDarkUrl: brand.logoDarkUrl,
			logoAlt: brand.logoAlt,
			logoMode: brand.logoMode,
			logoVariant: brand.logoVariant,
			logoTone: brand.logoTone,
		},
		navLinks,
		socialItems,
		currentPath: page.url.pathname,
		youtubeUrl: data.youtubeUrl || social.youtube,
		onToggleTheme: toggleTheme,
	});

	function isExternalHref(href: string): boolean {
		return /^https?:\/\//i.test(href);
	}

	$effect(() => {
		const root = document.documentElement;
		root.dataset.accent = siteTheme.accent;
		root.dataset.template = siteTheme.template;
		const tokenStyle = designTokensToStyle(siteTheme.designTokens);
		for (const key of ["--accent", "--bg", "--surface", "--text", "--radius", "--font-sans", "--max-w"]) {
			root.style.removeProperty(key);
		}
		if (tokenStyle) {
			for (const decl of tokenStyle.split(";")) {
				const idx = decl.indexOf(":");
				if (idx > 0) {
					root.style.setProperty(decl.slice(0, idx), decl.slice(idx + 1));
				}
			}
		}
		try {
			localStorage.setItem("noruj-cms-accent", siteTheme.accent);
			localStorage.setItem("noruj-cms-template", siteTheme.template);
			const saved = localStorage.getItem("noruj-cms-theme");
			if (!saved) {
				if (siteTheme.defaultMode === "dark") {
					root.dataset.theme = "dark";
					root.dataset.themeMode = "dark";
				} else if (siteTheme.defaultMode === "light") {
					root.dataset.theme = "light";
					root.dataset.themeMode = "light";
				} else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
					root.dataset.theme = "dark";
					root.dataset.themeMode = "dark";
				} else {
					delete root.dataset.theme;
					delete root.dataset.themeMode;
				}
			}
		} catch {}
	});

	afterNavigate(() => {
		open = false;
	});

	onNavigate((navigation) => {
		if (!document.startViewTransition) return;
		if (navigation.from?.url.pathname === navigation.to?.url.pathname) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	function toggleTheme() {
		const root = document.documentElement;
		const isDark = root.dataset.themeMode === "dark" || root.dataset.theme === "dark";
		const next = isDark ? "light" : "dark";
		root.dataset.theme = next;
		root.dataset.themeMode = next;
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute("content", themeColorForMode(next));
		try {
			localStorage.setItem("noruj-cms-theme", next);
		} catch {}
	}

	function isActive(href: string) {
		return (
			page.url.pathname === href ||
			(href !== "/" && page.url.pathname.startsWith(href))
		);
	}
</script>

<svelte:head>
	{#if brand.faviconUrl}
		<link rel="icon" href={brand.faviconUrl} type={faviconType} />
		<link rel="apple-touch-icon" href={brand.faviconUrl} />
	{:else}
		<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
		<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	{/if}
	{#if social.rssEnabled}
		<link rel="alternate" type="application/rss+xml" title={`${brand.name} RSS Feed`} href="/rss.xml" />
	{/if}
</svelte:head>

<Tooltip.Provider delayDuration={250}>
	<a href="#main-content" class="skip-link">Skip to content</a>

	{#if header.announcementEnabled && header.announcementText}
		<div class="border-b border-border bg-surface-alt/90 text-center text-[0.82rem] font-medium text-text">
			<div class="container flex min-h-9 items-center justify-center gap-1.5 py-1.5">
				{#if header.announcementHref}
					<a
						href={header.announcementHref}
						class="inline-flex items-center gap-1 underline-offset-4 hover:underline"
						target={isExternalHref(header.announcementHref) ? "_blank" : undefined}
						rel={isExternalHref(header.announcementHref) ? "noopener noreferrer" : undefined}
					>
						<span>{header.announcementText}</span>
						{#if isExternalHref(header.announcementHref)}
							<ArrowUpRight size={13} aria-hidden="true" />
						{/if}
					</a>
				{:else}
					<span>{header.announcementText}</span>
				{/if}
			</div>
		</div>
	{/if}

	{#if hasCustomHeader && data.customHeader}
		<header class="site-header site-header-custom">
			<PageBlocks blocks={data.customHeader.blocks} siteData={chromeSiteData} />
		</header>
	{:else if header.variant && header.variant !== "classic"}
		<header class={["w-full", header.sticky && "sticky top-0 z-40"]}>
			<SiteHeaderBar
				variant={header.variant}
				brandName={brand.name}
				logoUrl={brand.logoUrl}
				logoDarkUrl={brand.logoDarkUrl}
				logoAlt={logoAltText}
				logoMode={brand.logoMode}
				logoVariant={brand.logoVariant}
				logoTone={brand.logoTone}
				navItems={navLinks}
				currentPath={page.url.pathname}
				secondaryLabel={header.secondaryLabel}
				secondaryHref={header.secondaryHref}
				primaryLabel={header.ctaLabel}
				primaryHref={header.ctaHref}
				showThemeToggle={header.showThemeToggle}
				showSearch={header.showSearch}
				sticky={false}
				showBackdrop={true}
				showBorder={header.showBorder}
				onToggleTheme={toggleTheme}
			/>
		</header>
	{:else}
	<header class="site-header">
		<div class="container header-inner">
			<a href="/" class="brand" aria-label={brand.name}>
				{#if hasLogoImage}
					<img
						src={brand.logoUrl}
						alt={logoAltText}
						class={[
							"h-9 w-auto max-w-[160px] object-contain",
							brand.logoDarkUrl && "brand-logo-light",
						]}
					/>
					{#if brand.logoDarkUrl}
						<img
							src={brand.logoDarkUrl}
							alt={logoAltText}
							class="brand-logo-dark h-9 w-auto max-w-[160px] object-contain"
						/>
					{/if}
				{:else if showMonogram}
					<BrandMark size={38} variant={brand.logoVariant} tone={brand.logoTone} />
				{/if}
				{#if showBrandText}
					<span>{brand.name}</span>
				{/if}
			</a>

			<nav id="navigation" class="nav-links" aria-label="Main navigation">
				{#each navLinks as item (item.href)}
					<a
						href={item.href}
						class="nav-link"
						aria-current={isActive(item.href) ? "page" : undefined}
					>
						{item.label}
					</a>
				{/each}
			</nav>

			<div class="actions">
				{#if header.ctaLabel && header.ctaHref}
					<a
						href={header.ctaHref}
						class="btn btn-primary hidden sm:inline-flex"
						target={isExternalHref(header.ctaHref) ? "_blank" : undefined}
						rel={isExternalHref(header.ctaHref) ? "noopener noreferrer" : undefined}
					>
						{header.ctaLabel}
					</a>
				{/if}

				{#if header.showSearch}
					<UiTooltip text="Search" side="bottom">
						<a href="/search" class="icon" aria-label="Search">
							<Search size={19} />
						</a>
					</UiTooltip>
				{/if}

				<UiTooltip text="Switch theme" side="bottom">
					<button
						class="icon theme"
						type="button"
						onclick={toggleTheme}
						aria-label="Switch light or dark theme"
					>
						<Moon size={20} /><Sun size={20} />
					</button>
				</UiTooltip>

				<button
					type="button"
					class="icon menu-toggle"
					aria-label="Toggle navigation"
					onclick={() => (open = true)}
				>
					<Menu size={22} />
				</button>
				<Sheet bind:open side="right" widthClass="w-[min(84vw,320px)]" ariaLabel="Mobile navigation">
					<div class="flex h-full flex-col gap-5 p-5">
						<div class="flex items-center justify-between border-b border-border pb-3">
							<a href="/" class="brand text-[1.35rem]" onclick={() => (open = false)} aria-label={brand.name}>
								{#if hasLogoImage}
									<img
										src={brand.logoUrl}
										alt={logoAltText}
										class={[
											"h-7 w-auto max-w-[130px] object-contain",
											brand.logoDarkUrl && "brand-logo-light",
										]}
									/>
									{#if brand.logoDarkUrl}
										<img
											src={brand.logoDarkUrl}
											alt={logoAltText}
											class="brand-logo-dark h-7 w-auto max-w-[130px] object-contain"
										/>
									{/if}
								{:else if showMonogram}
									<BrandMark size={30} variant={brand.logoVariant} tone={brand.logoTone} />
								{/if}
								{#if showBrandText}
									<span>{brand.name}</span>
								{/if}
							</a>
							<button type="button" class="icon" aria-label="Close navigation" onclick={() => (open = false)}>
								<X size={20} />
							</button>
						</div>
						<nav class="flex flex-col gap-1.5" aria-label="Mobile navigation">
							{#each navLinks as item (item.href)}
								<a
									href={item.href}
									class="flex items-center justify-between rounded-xl px-3.5 py-2.5 font-medium text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-text aria-[current=page]:bg-surface-alt aria-[current=page]:font-semibold aria-[current=page]:text-text"
									aria-current={isActive(item.href) ? "page" : undefined}
									onclick={() => (open = false)}
								>
									{item.label}
								</a>
							{/each}
						</nav>
						{#if header.ctaLabel && header.ctaHref}
							<div class="mt-auto border-t border-border pt-4">
								<a
									href={header.ctaHref}
									class="btn btn-primary w-full"
									target={isExternalHref(header.ctaHref) ? "_blank" : undefined}
									rel={isExternalHref(header.ctaHref) ? "noopener noreferrer" : undefined}
									onclick={() => (open = false)}
								>
									{header.ctaLabel}
								</a>
							</div>
						{/if}
					</div>
				</Sheet>
			</div>
		</div>
	</header>
	{/if}

	<main id="main-content" class="container">
		{#if data.previewPage}
			<p role="status" class="my-3 border-y border-[var(--border)] py-2 text-sm">
				Preview · {data.previewPage.title} · Temporary link
			</p>
		{/if}
		{@render children()}
	</main>

	{#if hasCustomFooter && data.customFooter}
		<footer class="site-footer site-footer-custom">
			<PageBlocks blocks={data.customFooter.blocks} siteData={chromeSiteData} />
		</footer>
	{:else if footer.variant && footer.variant !== "classic"}
		<footer class="w-full">
			<SiteFooterBar
				variant={footer.variant}
				brandName={brand.name}
				logoUrl={brand.logoUrl}
				logoDarkUrl={brand.logoDarkUrl}
				logoAlt={logoAltText}
				logoMode={brand.logoMode}
				logoVariant={brand.logoVariant}
				logoTone={brand.logoTone}
				tagline={footerTagline}
				copyright={footer.copyright}
				rightNote={footer.rightNote}
				showSocial={footer.showSocial}
				showTopBorder={footer.showTopBorder}
				socialItems={socialItems}
				flatLinks={footerLinks.length > 0 ? footerLinks : navLinks}
			/>
		</footer>
	{:else}
	<footer class="site-footer">
		<div class="container footer-inner">
			<span>{footerCopyright}{footerTagline ? ` · ${footerTagline}` : ""}</span>
			{#if socialItems.length > 0 || footerLinks.length > 0}
				<div class="social-links">
					{#each socialItems as item (item.label)}
						<a
							href={item.href}
							target={item.external ? "_blank" : undefined}
							rel={item.external ? "noopener noreferrer" : undefined}
						>
							{item.label}
						</a>
					{/each}
					{#each footerLinks as item (`${item.label}:${item.href}`)}
						<a
							href={item.href}
							target={isExternalHref(item.href) ? "_blank" : undefined}
							rel={isExternalHref(item.href) ? "noopener noreferrer" : undefined}
						>
							{item.label}
						</a>
					{/each}
				</div>
			{/if}
		</div>
	</footer>
	{/if}
	{#if data.siteContent.seo.agentBridgeEnabled}
		{#await import("#lib/components/AgentBridge.svelte") then { default: AgentBridge }}
			<AgentBridge />
		{/await}
	{/if}
</Tooltip.Provider>

<style>
	.brand-logo-dark {
		display: none;
	}
	:global([data-theme="dark"]) .brand-logo-light {
		display: none;
	}
	:global([data-theme="dark"]) .brand-logo-dark {
		display: block;
	}
</style>
