<script lang="ts">
	import { ArrowLeft, Check, Loader2, Monitor, Moon, Sparkles, Sun } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import { DEFAULT_SITE_CONTENT } from '#lib/site-content.js';
	import {
		ACCENT_OPTIONS,
		DEFAULT_SITE_THEME,
		getAccentOption,
		type SiteTheme,
		type ThemeAccent,
		type ThemeMode
	} from '#ui/theme.js';
	import {
		DEFAULT_SITE_TEMPLATE,
		SITE_TEMPLATES,
		TEMPLATE_GENRES,
		type SiteTemplate,
		type SiteTemplateId,
		type TemplateGenre
	} from '#ui/templates.js';
	import Switch from '#lib/components/ui/Switch.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const initial = untrack(() => data.siteTheme ?? DEFAULT_SITE_THEME);
	let selectedTemplate = $state<SiteTemplateId>(initial.template ?? DEFAULT_SITE_TEMPLATE);
	let selectedAccent = $state<ThemeAccent>(initial.accent);
	let selectedMode = $state<ThemeMode>(initial.defaultMode);
	let adoptPreset = $state(true);
	let activeGenre = $state<'All' | TemplateGenre>('All');
	let previewDark = $state(initial.defaultMode === 'dark');
	let saving = $state(false);
	let savedMsg = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	const filteredTemplates = $derived(
		activeGenre === 'All'
			? SITE_TEMPLATES
			: SITE_TEMPLATES.filter((t) => t.genre === activeGenre)
	);

	const activeTemplateObj = $derived(
		SITE_TEMPLATES.find((t) => t.id === selectedTemplate) ?? SITE_TEMPLATES[0]
	);

	const brand = $derived(data.siteContent?.brand ?? DEFAULT_SITE_CONTENT.brand);
	const brandName = $derived(
		brand.shortName?.trim() || brand.name?.trim() || DEFAULT_SITE_CONTENT.brand.name
	);
	const brandTagline = $derived(
		brand.tagline?.trim() || DEFAULT_SITE_CONTENT.brand.tagline
	);
	const hasLogoAsset = $derived(Boolean(brand.logoUrl?.trim() || brand.logoDarkUrl?.trim()));
	const showLogoImage = $derived(brand.logoMode !== 'monogram' && hasLogoAsset);
	const showBrandName = $derived(brand.logoMode !== 'image' || !showLogoImage);
	const previewLogoUrl = $derived(
		!showLogoImage
			? ''
			: previewDark
				? brand.logoDarkUrl?.trim() || brand.logoUrl?.trim() || ''
				: brand.logoUrl?.trim() || brand.logoDarkUrl?.trim() || ''
	);

	function chooseTemplate(tpl: SiteTemplate) {
		selectedTemplate = tpl.id;
		savedMsg = null;
		errorMsg = null;
		if (adoptPreset) {
			selectedAccent = tpl.defaultAccent;
			selectedMode = tpl.defaultMode;
			previewDark = tpl.defaultMode === 'dark';
		}
	}

	async function publishDesign() {
		if (saving) return;
		saving = true;
		savedMsg = null;
		errorMsg = null;
		try {
			const res = await api<{ theme: SiteTheme }>('/api/site/theme', {
				method: 'PUT',
				json: {
					template: selectedTemplate,
					accent: selectedAccent,
					defaultMode: selectedMode
				}
			});
			selectedTemplate = res.theme.template ?? DEFAULT_SITE_TEMPLATE;
			selectedAccent = res.theme.accent;
			selectedMode = res.theme.defaultMode;
			savedMsg = `Published “${activeTemplateObj.name}” design system to your live site.`;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to publish design template.';
		} finally {
			saving = false;
		}
	}

	const MODES: { id: ThemeMode; label: string; icon: typeof Monitor }[] = [
		{ id: 'system', label: 'System', icon: Monitor },
		{ id: 'light', label: 'Light', icon: Sun },
		{ id: 'dark', label: 'Dark', icon: Moon }
	];
</script>

<svelte:head><title>Design Templates · Publishing</title></svelte:head>

<div class="mx-auto max-w-5xl px-6 pt-1 pb-14">
	<!-- Header -->
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div>
			<p class="font-mono text-[11px] font-semibold tracking-[0.08em] text-accent uppercase">Publishing · Design System</p>
			<h1 class="mt-1 font-serif text-[2.25rem] leading-tight tracking-tight text-text">Site Design Templates</h1>
			<p class="mt-1 max-w-xl text-sm text-muted">
				Pick a complete UI/UX template to reshape your public website’s layout, geometry, typography, surfaces, and accent system in one click.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2.5">
			<a
				href="/site"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
			>
				<ArrowLeft size={15} aria-hidden="true" />
				Edit Brand &amp; Content
			</a>

			<button
				type="button"
				disabled={saving}
				onclick={() => void publishDesign()}
				class="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:opacity-92 active:scale-[0.98] disabled:opacity-60"
				data-testid="publish-design-btn"
			>
				{#if saving}
					<Loader2 size={15} class="animate-spin" aria-hidden="true" />
					Publishing…
				{:else}
					<Sparkles size={15} aria-hidden="true" />
					Publish design
				{/if}
			</button>
		</div>
	</div>

	{#if savedMsg}
		<p role="status" class="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
			<Check size={16} aria-hidden="true" />
			{savedMsg}
		</p>
	{/if}
	{#if errorMsg}
		<p role="alert" class="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-700 dark:text-red-300">
			{errorMsg}
		</p>
	{/if}

	<!-- Toolbar: genre filter pills + preview controls -->
	<div class="mt-6 flex flex-wrap items-center justify-between gap-3">
		<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter templates by genre">
			<button
				type="button"
				onclick={() => (activeGenre = 'All')}
				class={[
					'cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
					activeGenre === 'All'
						? 'border-text bg-text text-bg'
						: 'border-border bg-surface text-muted hover:border-border-strong hover:text-text'
				]}
			>
				All ({SITE_TEMPLATES.length})
			</button>
			{#each TEMPLATE_GENRES as genre (genre)}
				<button
					type="button"
					onclick={() => (activeGenre = genre)}
					class={[
						'cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
						activeGenre === genre
							? 'border-text bg-text text-bg'
							: 'border-border bg-surface text-muted hover:border-border-strong hover:text-text'
					]}
				>
					{genre}
				</button>
			{/each}
		</div>

		<div class="flex items-center gap-4">
			<label class="flex cursor-pointer items-center gap-2 text-xs text-muted">
				<Switch bind:checked={adoptPreset} ariaLabel="Adopt template accent and mode" />
				<span>Auto-apply accent &amp; mode</span>
			</label>
			<button
				type="button"
				onclick={() => (previewDark = !previewDark)}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-surface-alt"
			>
				{#if previewDark}
					<Sun size={13} aria-hidden="true" />
					Light preview
				{:else}
					<Moon size={13} aria-hidden="true" />
					Dark preview
				{/if}
			</button>
		</div>
	</div>

	<!-- Template Gallery Grid -->
	<div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#each filteredTemplates as tpl (tpl.id)}
			{const isSelected = $derived(selectedTemplate === tpl.id)}
			{const accentObj = $derived(getAccentOption(tpl.defaultAccent))}
			{const bg = $derived(previewDark ? tpl.preview.darkBg : tpl.preview.lightBg)}
			{const surf = $derived(previewDark ? tpl.preview.darkSurface : tpl.preview.lightSurface)}
			{const fg = $derived(previewDark ? '#f3f2ee' : '#161615')}
			{const accentColor = $derived(previewDark ? accentObj.dark : accentObj.light)}
			{const borderColor = $derived(previewDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.09)')}
			<button
				type="button"
				onclick={() => chooseTemplate(tpl)}
				data-testid="template-card-{tpl.id}"
				class={[
					'group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-surface text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md',
					isSelected ? 'border-accent ring-2 ring-accent/25' : 'border-border hover:border-border-strong'
				]}
			>
				<!-- Live Mini-Preview Canvas -->
				<div
					class={['relative h-40 w-full overflow-hidden border-b border-border p-3', tpl.preview.hasDots && 'studio-dot-grid']}
					style:background-color={bg}
				>
					<!-- Mini floating / full navbar -->
					<div
						class="flex items-center justify-between gap-2 px-2.5 py-1.5"
						style:background-color={surf}
						style:border="1px solid {borderColor}"
						style:border-radius={tpl.preview.floating ? '999px' : tpl.preview.radius}
					>
						<span class="flex min-w-0 items-center gap-1.5">
							<BrandMark
								size={15}
								variant={brand.logoVariant}
								tone={brand.logoTone}
								logoUrl={previewLogoUrl}
								alt={brand.logoAlt || brandName}
								class="max-w-[56px]"
								--accent={accentColor}
								--accent-bright={accentColor}
							/>
							{#if showBrandName}
								<span class="truncate text-[10px] font-semibold tracking-tight" style:color={fg}>
									{brandName}
								</span>
							{/if}
						</span>
						<span class="flex shrink-0 items-center gap-1">
							<span class="h-1.5 w-4 rounded-full" style:background-color={fg} style:opacity="0.3"></span>
							<span class="h-1.5 w-4 rounded-full" style:background-color={fg} style:opacity="0.3"></span>
						</span>
					</div>

					<!-- Mini hero headline -->
					<div class="mt-3.5 px-1">
						<span
							class={[
								'block truncate text-[13px] leading-tight font-semibold',
								tpl.preview.headingStyle === 'serif' && 'font-serif text-[16px] font-normal italic',
								tpl.preview.headingStyle === 'mono' && 'font-mono text-[11px]'
							]}
							style:color={fg}
						>
							{brandTagline}
						</span>
						<div class="mt-1.5 flex gap-1.5">
							<span class="h-2 w-10 rounded-full" style:background-color={accentColor}></span>
							<span class="h-2 w-7 rounded-full" style:background-color={fg} style:opacity="0.18"></span>
						</div>
					</div>

					<!-- Mini content cards -->
					<div class="mt-3 grid grid-cols-2 gap-2">
						<div
							class="p-2"
							style:background-color={surf}
							style:border="1px solid {borderColor}"
							style:border-radius={tpl.preview.radius}
						>
							<div class="h-5 w-full rounded-sm" style:background-color={accentColor} style:opacity="0.18"></div>
							<div class="mt-1.5 h-1.5 w-4/5 rounded-full" style:background-color={fg} style:opacity="0.65"></div>
						</div>
						<div
							class="p-2"
							style:background-color={surf}
							style:border="1px solid {borderColor}"
							style:border-radius={tpl.preview.radius}
						>
							<div class="h-5 w-full rounded-sm" style:background-color={fg} style:opacity="0.09"></div>
							<div class="mt-1.5 h-1.5 w-3/4 rounded-full" style:background-color={fg} style:opacity="0.55"></div>
						</div>
					</div>

					{#if isSelected}
						<span class="absolute top-2.5 right-2.5 grid h-6 w-6 place-items-center rounded-full bg-accent text-white shadow-sm">
							<Check size={13} strokeWidth={2.5} aria-hidden="true" />
						</span>
					{/if}
				</div>

				<!-- Card metadata -->
				<div class="flex flex-1 flex-col p-4">
					<div class="flex items-center justify-between gap-2">
						<h2 class="text-sm font-semibold text-text">{tpl.name}</h2>
						<span class="rounded-full border border-border bg-surface-alt px-2 py-0.5 text-[10px] font-medium text-muted">
							{tpl.genre}
						</span>
					</div>
					<p class="mt-1.5 flex-1 text-xs leading-relaxed text-muted">{tpl.description}</p>
					<div class="mt-3 flex flex-wrap items-center gap-1.5">
						{#each tpl.tags as tag (tag)}
							<span class="rounded-md bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-muted">{tag}</span>
						{/each}
					</div>
				</div>
			</button>
		{/each}
	</div>

	<!-- Fine-tune Accent & Default Mode -->
	<section class="mt-8 rounded-2xl border border-border bg-surface p-6">
		<div class="flex flex-wrap items-center justify-between gap-4">
			<div>
				<h2 class="text-sm font-semibold text-text">Customize Accent &amp; Visitor Mode</h2>
				<p class="mt-0.5 text-xs text-muted">Override the selected template’s default color palette or light/dark appearance.</p>
			</div>
			<div class="inline-flex items-center rounded-xl border border-border bg-surface-alt p-1">
				{#each MODES as mode (mode.id)}
					{const Icon = $derived(mode.icon)}
					<button
						type="button"
						onclick={() => (selectedMode = mode.id)}
						class={[
							'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
							selectedMode === mode.id
								? 'bg-surface text-text shadow-xs'
								: 'text-muted hover:text-text'
						]}
					>
						<Icon size={13} aria-hidden="true" />
						{mode.label}
					</button>
				{/each}
			</div>
		</div>

		<div class="mt-4 flex flex-wrap gap-2">
			{#each ACCENT_OPTIONS as accent (accent.id)}
				{const active = $derived(selectedAccent === accent.id)}
				<button
					type="button"
					onclick={() => (selectedAccent = accent.id)}
					class={[
						'inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
						active
							? 'border-text bg-text text-bg'
							: 'border-border bg-surface text-text hover:border-border-strong'
					]}
				>
					<span class="h-3 w-3 rounded-full ring-1 ring-black/10" style:background-color={accent.bright}></span>
					{accent.label}
				</button>
			{/each}
		</div>
	</section>
</div>
