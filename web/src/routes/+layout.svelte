<script lang="ts">
	import Menu from "@lucide/svelte/icons/menu";
	import X from "@lucide/svelte/icons/x";
	import Sun from "@lucide/svelte/icons/sun";
	import Moon from "@lucide/svelte/icons/moon";
	import { Tooltip } from "bits-ui";
	import BrandMark from "#ui/components/BrandMark.svelte";
	import Sheet from "#ui/components/Sheet.svelte";
	import { themeColorForMode } from "#ui/theme.js";
	import AgentBridge from "#lib/components/AgentBridge.svelte";
	import UiTooltip from "#lib/components/UiTooltip.svelte";
	import { afterNavigate, onNavigate } from "$app/navigation";
	import "@fontsource/instrument-serif/400.css";
	import "@fontsource/instrument-serif/400-italic.css";
	import "@fontsource-variable/inter";
	import "@fontsource/jetbrains-mono/400.css";
	import "@fontsource/jetbrains-mono/500.css";
	import "../lib/styles/app.css";
	import { page } from "$app/state";
	import { SITE, SOCIAL } from "#lib/shared/site";

	let { data, children } = $props();
	let open = $state(false);
	const navLinks = $derived(data.navLinks);
	const siteTheme = $derived(data.theme);

	$effect(() => {
		const root = document.documentElement;
		root.dataset.accent = siteTheme.accent;
		root.dataset.template = siteTheme.template;
		try {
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

<Tooltip.Provider delayDuration={250}>
	<a href="#main-content" class="skip-link">Skip to content</a>
	<header class="site-header">
		<div class="container header-inner">
			<a href="/" class="brand">
				<BrandMark size={38} variant="n" tone="accent" />{SITE.name}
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
							<a href="/" class="brand text-[1.35rem]" onclick={() => (open = false)}>
								<BrandMark size={30} variant="n" tone="accent" />{SITE.name}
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
					</div>
				</Sheet>
			</div>
		</div>
	</header>

	<main id="main-content" class="container">
		{@render children()}
	</main>

	<footer class="site-footer">
		<div class="container footer-inner">
			<span>© {new Date().getFullYear()} {SITE.name} · {SITE.tagline}</span>
			<div class="social-links">
				<a href={data.youtubeUrl || SOCIAL.youtube} target="_blank" rel="noopener noreferrer">YouTube</a>
				<a href={SOCIAL.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>
				<a href={SOCIAL.github} target="_blank" rel="noopener noreferrer">GitHub</a>
				<a href="/about#contact">Contact</a>
			</div>
		</div>
	</footer>
	<AgentBridge />
</Tooltip.Provider>
