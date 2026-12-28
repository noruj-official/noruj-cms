<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { ArrowLeftRight, Check, FileText, Loader2, Monitor, Moon, Palette, RotateCcw, Save, Sun } from '@lucide/svelte';
	import { Tabs } from 'bits-ui';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import { ACCENT_OPTIONS, THEME_MODES, type ThemeAccent, type ThemeMode } from '#lib/theme.js';
	import { DEFAULT_SITE_THEME, type SiteTheme } from '#ui/theme.js';
	import RedirectsEditor from '../RedirectsEditor.svelte';
	import SiteContentEditor from '../SiteContentEditor.svelte';
	import StudioHealthPanel from '#lib/components/web/StudioHealthPanel.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type SettingsTab = 'content' | 'theme' | 'redirects';

	let activeTab = $state<SettingsTab>(untrack(() => data.initialTab as SettingsTab));
	let content = $state(untrack(() => data.siteContent));
	let siteTheme = $state<SiteTheme>(untrack(() => ({ ...(data.siteTheme ?? DEFAULT_SITE_THEME) })));
	let lastSavedTheme = $state(untrack(() => JSON.stringify({ ...(data.siteTheme ?? DEFAULT_SITE_THEME) })));
	let themeSaving = $state(false);
	let themeStatus = $state('');
	let themeError = $state('');
	let redirects = $state(untrack(() => data.redirects));
	let contentEditor = $state<SiteContentEditor>();
	let redirectEditor = $state<RedirectsEditor>();

	const themeDirty = $derived(JSON.stringify(siteTheme) !== lastSavedTheme);

	async function saveSiteTheme() {
		if (themeSaving) return;
		themeSaving = true;
		themeError = '';
		themeStatus = '';
		try {
			const res = await api<{ theme: SiteTheme }>('/api/site/theme', {
				method: 'PUT',
				json: {
					accent: siteTheme.accent,
					defaultMode: siteTheme.defaultMode,
					template: siteTheme.template
				}
			});
			siteTheme = { ...res.theme };
			lastSavedTheme = JSON.stringify(siteTheme);
			themeStatus = 'Website appearance saved.';
		} catch (e) {
			themeError = e instanceof Error ? e.message : 'Could not save website appearance.';
		} finally {
			themeSaving = false;
		}
	}

	function resetSiteTheme() {
		siteTheme = JSON.parse(lastSavedTheme) as SiteTheme;
		themeError = '';
		themeStatus = '';
	}

	function hasUnsaved(): boolean {
		return Boolean(themeDirty || contentEditor?.hasChanges() || redirectEditor?.hasChanges());
	}

	function isSaving(): boolean {
		return Boolean(themeSaving || contentEditor?.isSaving() || redirectEditor?.isSaving());
	}

	beforeNavigate(({ cancel }) => {
		if (hasUnsaved() && !isSaving()) {
			if (!confirm('You have unsaved changes in Site Settings. Leave without saving?')) {
				cancel();
			}
		}
	});

	function handleBeforeUnload(e: BeforeUnloadEvent) {
		if (hasUnsaved() && !isSaving()) {
			e.preventDefault();
		}
	}

	const TABS: { id: SettingsTab; label: string; icon: typeof FileText }[] = [
		{ id: 'content', label: 'Brand & SEO', icon: FileText },
		{ id: 'theme', label: 'Appearance', icon: Palette },
		{ id: 'redirects', label: 'Redirects', icon: ArrowLeftRight }
	];
</script>

<svelte:head><title>Site Settings · Website</title></svelte:head>
<svelte:window onbeforeunload={handleBeforeUnload} />

<div class="pb-10">
	<div class="mb-5 flex flex-wrap items-end justify-between gap-3">
		<div>
			<p class="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">
				{data.siteHost}
			</p>
			<h1 class="mt-0.5 text-xl font-semibold tracking-tight text-text">
				Site Settings
			</h1>
			<p class="mt-1 max-w-2xl text-xs text-muted">
				Manage global brand logo, social links, default SEO metadata, and URL redirects.
			</p>
		</div>
	</div>

	<Tabs.Root bind:value={activeTab} class="space-y-5">
		<Tabs.List
			aria-label="Site settings sections"
			class="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface-alt p-1"
		>
			{#each TABS as tab (tab.id)}
				{const Icon = $derived(tab.icon)}
				<Tabs.Trigger
					value={tab.id}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none data-[state=active]:bg-surface data-[state=active]:text-text data-[state=active]:shadow-xs"
					data-testid="settings-tab-{tab.id}"
				>
					<Icon size={13} aria-hidden="true" />
					<span>{tab.label}</span>
				</Tabs.Trigger>
			{/each}
		</Tabs.List>

		<Tabs.Content value="content">
			<SiteContentEditor
				bind:this={contentEditor}
				initialContent={content}
				siteHost={data.siteHost}
				siteUrl={data.siteUrl}
				youtubeHandle={data.youtubeHandle}
				onManageYouTube={() => void goto('/web/integrations')}
				onSaved={(value) => (content = value)}
			/>
		</Tabs.Content>

		<Tabs.Content value="theme">
			<section class="rounded-xl border border-border bg-surface p-5" aria-labelledby="site-theme-heading">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="flex items-center gap-2.5">
						<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
							<Palette size={14} aria-hidden="true" />
						</span>
						<div>
							<div class="flex flex-wrap items-center gap-2">
								<h2 id="site-theme-heading" class="text-[13px] font-medium text-text">Website Appearance</h2>
								{#if themeDirty}
									<span class="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
										Unsaved changes
									</span>
								{/if}
							</div>
							<p class="text-xs text-muted">
								Default mode and accent color for <span class="font-mono text-text">{data.siteHost}</span>.
							</p>
						</div>
					</div>
					<div class="flex items-center gap-2">
						{#if themeDirty}
							<button
								type="button"
								disabled={themeSaving}
								onclick={resetSiteTheme}
								class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text disabled:opacity-50"
							>
								<RotateCcw size={13} aria-hidden="true" />
								Reset
							</button>
						{/if}
						<button
							type="button"
							disabled={themeSaving || !themeDirty}
							onclick={() => void saveSiteTheme()}
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
							data-testid="save-site-theme-btn"
						>
							{#if themeSaving}
								<Loader2 size={13} class="animate-spin" aria-hidden="true" />
								Saving…
							{:else}
								<Save size={13} aria-hidden="true" />
								Save appearance
							{/if}
						</button>
					</div>
				</div>

				<div class="mt-5 flex flex-wrap items-start gap-8">
					<div>
						<p class="text-xs font-semibold tracking-wide text-muted uppercase">Mode</p>
						<div class="mt-2 inline-flex rounded-xl border border-border bg-surface-alt/60 p-1">
							{#each THEME_MODES as mode (mode)}
								<button
									type="button"
									disabled={themeSaving}
									class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 {siteTheme.defaultMode === mode
										? 'bg-accent text-white shadow-xs'
										: 'text-muted hover:text-text'}"
									aria-pressed={siteTheme.defaultMode === mode}
									onclick={() => {
										siteTheme = { ...siteTheme, defaultMode: mode };
										themeStatus = '';
										themeError = '';
									}}
									data-testid="site-theme-mode-{mode}"
								>
									{#if mode === 'light'}
										<Sun size={14} aria-hidden="true" />
									{:else if mode === 'dark'}
										<Moon size={14} aria-hidden="true" />
									{:else}
										<Monitor size={14} aria-hidden="true" />
									{/if}
									{mode}
								</button>
							{/each}
						</div>
					</div>
					<div class="flex-1">
						<p class="text-xs font-semibold tracking-wide text-muted uppercase">Accent</p>
						<div class="mt-2.5 flex flex-wrap items-center gap-2.5">
							{#each ACCENT_OPTIONS as opt (opt.id)}
								<button
									type="button"
									disabled={themeSaving}
									class="grid h-8 w-8 cursor-pointer place-items-center rounded-full shadow-xs transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-60 {siteTheme.accent === opt.id ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : 'ring-1 ring-black/10'}"
									style:background-color={opt.bright}
									title={opt.label}
									aria-label="Accent {opt.label}"
									aria-pressed={siteTheme.accent === opt.id}
									onclick={() => {
										siteTheme = { ...siteTheme, accent: opt.id };
										themeStatus = '';
										themeError = '';
									}}
									data-testid="site-theme-accent-{opt.id}"
								>
									{#if siteTheme.accent === opt.id}
										<Check size={14} class="text-white" aria-hidden="true" />
									{/if}
								</button>
							{/each}
						</div>
					</div>
				</div>

				{#if themeError}
					<p role="alert" class="mt-4 rounded-xl bg-red-600/10 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-400">
						{themeError}
					</p>
				{/if}
				{#if themeStatus}
					<p role="status" class="mt-4 flex items-center gap-1.5 rounded-xl bg-emerald-600/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
						<Check size={14} aria-hidden="true" />
						{themeStatus}
					</p>
				{/if}
			</section>
		</Tabs.Content>

		<Tabs.Content value="redirects">
			<RedirectsEditor
				bind:this={redirectEditor}
				initialRedirects={redirects}
				siteHost={data.siteHost}
				onSaved={(value) => (redirects = value)}
			/>
		</Tabs.Content>
	</Tabs.Root>

	<StudioHealthPanel />
</div>
