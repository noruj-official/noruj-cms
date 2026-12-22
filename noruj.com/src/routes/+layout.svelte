<script lang="ts">
	import Menu from "@lucide/svelte/icons/menu";
	import X from "@lucide/svelte/icons/x";
	import Sun from "@lucide/svelte/icons/sun";
	import Moon from "@lucide/svelte/icons/moon";
	import { Dialog, Tooltip } from "bits-ui";
	import AgentBridge from "#lib/components/AgentBridge.svelte";
	import UiTooltip from "#lib/components/UiTooltip.svelte";
	import { afterNavigate, onNavigate } from "$app/navigation";
	import { cubicOut } from "svelte/easing";
	import { fade, fly } from "svelte/transition";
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
		try {
			const saved = localStorage.getItem("noruj-theme");
			if (!saved) {
				if (siteTheme.defaultMode === "dark") {
					root.dataset.theme = "dark";
				} else if (siteTheme.defaultMode === "light") {
					root.dataset.theme = "light";
				} else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
					root.dataset.theme = "dark";
				} else {
					delete root.dataset.theme;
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
		const next = root.dataset.theme === "dark" ? "light" : "dark";
		root.dataset.theme = next;
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute("content", next === "dark" ? "#111112" : "#faf9f5");
		try {
			localStorage.setItem("noruj-theme", next);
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
				<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true" class="shrink-0">
					<rect width="48" height="48" rx="12" fill="var(--accent-bright)" />
					<path fill="#181916" d="M7 36 13 12h7l9 13 3-13h9l-6 24h-7L19 23l-3 13z" />
				</svg>Noruj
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

				<Dialog.Root bind:open>
					<Dialog.Trigger
						type="button"
						class="icon menu-toggle"
						aria-label="Toggle navigation"
					>
						<Menu size={22} />
					</Dialog.Trigger>
					<Dialog.Portal>
						<Dialog.Overlay forceMount>
							{#snippet child({ props, open: isOpen })}
								{#if isOpen}
									<div
										{...props}
										transition:fade={{ duration: 180 }}
										class="fixed inset-0 z-80 bg-[color-mix(in_srgb,var(--bg)_45%,#000_55%)] backdrop-blur-[6px]"
									></div>
								{/if}
							{/snippet}
						</Dialog.Overlay>
						<Dialog.Content forceMount>
							{#snippet child({ props, open: isOpen })}
								{#if isOpen}
									<div
										{...props}
										transition:fly={{ x: 320, duration: 240, easing: cubicOut }}
										class="fixed inset-y-0 right-0 z-85 flex w-[min(84vw,320px)] flex-col gap-5 border-l border-border bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] p-5 shadow-lg backdrop-blur-xl"
									>
										<div class="flex items-center justify-between border-b border-border pb-3">
											<a href="/" class="brand text-[1.35rem]" onclick={() => (open = false)}>
												<svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" class="shrink-0">
													<rect width="48" height="48" rx="12" fill="var(--accent-bright)" />
													<path fill="#181916" d="M7 36 13 12h7l9 13 3-13h9l-6 24h-7L19 23l-3 13z" />
												</svg>Noruj
											</a>
											<Dialog.Close class="icon" aria-label="Close navigation">
												<X size={20} />
											</Dialog.Close>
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
								{/if}
							{/snippet}
						</Dialog.Content>
					</Dialog.Portal>
				</Dialog.Root>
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
				<a href={SOCIAL.youtube} target="_blank" rel="noopener noreferrer">YouTube</a>
				<a href={SOCIAL.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>
				<a href={SOCIAL.github} target="_blank" rel="noopener noreferrer">GitHub</a>
				<a href="/about#contact">Contact</a>
			</div>
		</div>
	</footer>
	<AgentBridge />
</Tooltip.Provider>
