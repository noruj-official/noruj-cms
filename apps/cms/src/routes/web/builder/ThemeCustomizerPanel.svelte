<script lang="ts">
	import { ArrowUpRight, Check, Loader2 } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import {
		ACCENT_OPTIONS,
		getAccentOption,
		SITE_WIDTH_OPTIONS,
		THEME_MODES,
		type SiteDesignTokens,
		type SiteTheme,
		type SiteWidthPreset,
		type ThemeAccent,
		type ThemeMode
	} from '#ui/theme.js';
	import {
		DEFAULT_SITE_TEMPLATE,
		SITE_TEMPLATES,
		TEMPLATE_GENRES,
		type SiteTemplateId,
		type TemplateGenre
	} from '#ui/templates.js';

	interface Props {
		theme: SiteTheme;
		previewDark: boolean;
		onChange: (next: SiteTheme) => void;
		onSaved?: (message: string) => void;
		onError?: (message: string) => void;
		onOpenSettings?: () => void;
	}

	let { theme, previewDark, onChange, onSaved, onError, onOpenSettings }: Props = $props();

	let saving = $state(false);
	let savedFlash = $state(false);
	let selectedGenre = $state<'All' | TemplateGenre>('All');

	const genreOptions: readonly ('All' | TemplateGenre)[] = ['All', ...TEMPLATE_GENRES];

	const filteredTemplates = $derived(
		selectedGenre === 'All'
			? SITE_TEMPLATES
			: SITE_TEMPLATES.filter((t) => t.genre === selectedGenre)
	);

	const modeOptions = THEME_MODES.map((m) => ({
		value: m,
		label: m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'
	}));

	const radiusOptions = [
		{ value: 'none', label: '0' },
		{ value: 'sm', label: 'SM' },
		{ value: 'md', label: 'MD' },
		{ value: 'lg', label: 'LG' },
		{ value: 'xl', label: 'XL' }
	];

	const fontOptions = [
		{ value: 'default', label: 'Default' },
		{ value: 'sans', label: 'Sans' },
		{ value: 'serif', label: 'Serif' },
		{ value: 'mono', label: 'Mono' }
	];

	const widthOptions = SITE_WIDTH_OPTIONS.map((o) => ({
		value: o.value,
		label: o.label
	}));

	const activeWidthMeta = $derived(
		SITE_WIDTH_OPTIONS.find((o) => o.value === (theme.designTokens?.maxWidth ?? 'standard')) ??
			SITE_WIDTH_OPTIONS[1]
	);

	async function persistTheme(next: SiteTheme) {
		onChange(next);
		saving = true;
		savedFlash = false;
		try {
			const res = await api<{ theme: SiteTheme }>('/api/site/theme', {
				method: 'PUT',
				json: {
					template: next.template ?? DEFAULT_SITE_TEMPLATE,
					accent: next.accent,
					defaultMode: next.defaultMode,
					designTokens: next.designTokens ?? {}
				}
			});
			onChange(res.theme);
			savedFlash = true;
			onSaved?.('Site theme saved.');
			setTimeout(() => {
				savedFlash = false;
			}, 1800);
		} catch (e) {
			const msg = e instanceof Error ? e.message : 'Failed to save theme.';
			onError?.(msg);
		} finally {
			saving = false;
		}
	}

	function selectTemplate(id: SiteTemplateId) {
		void persistTheme({ ...theme, template: id });
	}

	function selectAccent(accent: ThemeAccent) {
		void persistTheme({ ...theme, accent });
	}

	function selectMode(val: string) {
		const mode = val as ThemeMode;
		if (mode === 'system' || mode === 'light' || mode === 'dark') {
			void persistTheme({ ...theme, defaultMode: mode });
		}
	}

	function updateTokens(patch: Partial<SiteDesignTokens>) {
		const nextTokens: SiteDesignTokens = { ...(theme.designTokens ?? {}), ...patch };
		for (const key of Object.keys(nextTokens) as (keyof SiteDesignTokens)[]) {
			if (nextTokens[key] === undefined || nextTokens[key] === '') {
				delete nextTokens[key];
			}
		}
		void persistTheme({ ...theme, designTokens: nextTokens });
	}

	function handleHexInput(key: 'accentColor' | 'bgColor' | 'surfaceColor' | 'textColor', raw: string) {
		const val = raw.trim();
		if (val === '') {
			updateTokens({ [key]: undefined });
			return;
		}
		if (/^#[0-9a-fA-F]{3,8}$/.test(val)) {
			updateTokens({ [key]: val.toLowerCase() });
		}
	}
</script>

<div class="flex flex-col gap-5 p-4">
	<div class="flex items-center justify-between gap-2">
		<div>
			<h3 class="text-xs font-semibold text-text">Site Theme</h3>
			<p class="text-[11px] text-muted">Changes preview live and save immediately.</p>
		</div>
		{#if saving}
			<Loader2 size={14} class="animate-spin text-muted" aria-hidden="true" />
		{:else if savedFlash}
			<span class="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
				<Check size={10} aria-hidden="true" />
				Saved
			</span>
		{/if}
	</div>

	<!-- Templates -->
	<div class="space-y-2.5">
		<div class="flex items-center justify-between gap-2">
			<span class="block font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
				Template ({filteredTemplates.length}/{SITE_TEMPLATES.length})
			</span>
		</div>

		<!-- Genre Filter Pills -->
		<div class="flex flex-wrap gap-1" role="group" aria-label="Filter templates by genre" data-testid="builder-theme-genre-filters">
			{#each genreOptions as genre (genre)}
				{const isSelected = $derived(selectedGenre === genre)}
				<button
					type="button"
					onclick={() => (selectedGenre = genre)}
					aria-pressed={isSelected}
					data-testid="builder-theme-genre-{genre.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"
					class={[
						'cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors',
						isSelected
							? 'border-text bg-text text-bg'
							: 'border-border bg-surface text-muted hover:border-border-strong hover:text-text'
					]}
				>
					{genre}
				</button>
			{/each}
		</div>

		<div class="grid grid-cols-1 gap-1.5">
			{#each filteredTemplates as tpl (tpl.id)}
				{const active = $derived((theme.template ?? DEFAULT_SITE_TEMPLATE) === tpl.id)}
				{const bg = $derived(previewDark ? tpl.preview.darkBg : tpl.preview.lightBg)}
				{const surf = $derived(previewDark ? tpl.preview.darkSurface : tpl.preview.lightSurface)}
				{const tplAccent = $derived(getAccentOption(tpl.defaultAccent))}
				<button
					type="button"
					onclick={() => selectTemplate(tpl.id)}
					data-testid="builder-theme-template-{tpl.id}"
					class={[
						'flex w-full cursor-pointer items-center gap-2.5 rounded-xl border p-2 text-left transition-all',
						active
							? 'border-accent bg-accent-soft/40 ring-1 ring-accent/25'
							: 'border-border bg-surface hover:border-border-strong'
					]}
				>
					<span
						class="relative grid h-8 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-black/10 dark:border-white/10"
						style:background-color={bg}
					>
						<span
							class="flex h-4 w-6 items-center justify-center rounded-sm border border-black/10 dark:border-white/10"
							style:background-color={surf}
							style:border-radius={tpl.preview.radius}
						>
							<span
								class="size-1.5 rounded-full"
								style:background-color={previewDark ? tplAccent.dark : tplAccent.bright}
							></span>
						</span>
					</span>
					<span class="min-w-0 flex-1">
						<span class="block truncate text-xs font-semibold text-text">{tpl.name}</span>
						<span class="flex items-center gap-1.5 text-[10px] text-muted">
							<span class="truncate">{tpl.genre}</span>
							<span class="inline-flex shrink-0 items-center gap-0.5" aria-hidden="true">
								<span
									class="size-2 rounded-full border border-black/15 dark:border-white/15"
									style:background-color={bg}
								></span>
								<span
									class="size-2 rounded-full border border-black/15 dark:border-white/15"
									style:background-color={surf}
								></span>
								<span
									class="size-2 rounded-full border border-black/15 dark:border-white/15"
									style:background-color={previewDark ? tplAccent.dark : tplAccent.bright}
								></span>
							</span>
						</span>
					</span>
					{#if active}
						<Check size={13} class="shrink-0 text-accent" aria-hidden="true" />
					{/if}
				</button>
			{/each}
		</div>
	</div>

	<!-- Accents -->
	<div class="space-y-2">
		<span class="block font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
			Accent Color
		</span>
		<div class="grid grid-cols-2 gap-1.5">
			{#each ACCENT_OPTIONS as accent (accent.id)}
				{const active = $derived(theme.accent === accent.id)}
				<button
					type="button"
					onclick={() => selectAccent(accent.id)}
					data-testid="builder-theme-accent-{accent.id}"
					class={[
						'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
						active
							? 'border-text bg-text text-bg'
							: 'border-border bg-surface text-text hover:border-border-strong'
					]}
				>
					<span
						class="size-3 shrink-0 rounded-full ring-1 ring-black/10"
						style:background-color={previewDark ? accent.dark : accent.bright}
					></span>
					<span class="truncate">{accent.label}</span>
				</button>
			{/each}
		</div>
	</div>

	<!-- Default Visitor Mode -->
	<div class="space-y-2">
		<span class="block font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
			Default Visitor Mode
		</span>
		<ToggleGroup
			value={theme.defaultMode}
			options={modeOptions}
			ariaLabel="Default visitor color mode"
			onValueChange={selectMode}
			class="w-full"
		/>
	</div>

	<!-- Custom Design Tokens (CSP-safe) -->
	<div class="space-y-3 border-t border-border pt-4">
		<div class="flex items-center justify-between gap-2">
			<span class="block font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
				Custom Tokens
			</span>
			{#if theme.designTokens && Object.keys(theme.designTokens).length > 0}
				<button
					type="button"
					onclick={() => persistTheme({ ...theme, designTokens: {} })}
					class="cursor-pointer text-[10px] font-medium text-muted underline-offset-2 hover:text-text hover:underline"
				>
					Reset
				</button>
			{/if}
		</div>

		<div class="space-y-1.5">
			<label for="token-accent-hex" class="block text-[11px] font-medium text-muted">
				Accent override (hex)
			</label>
			<div class="flex items-center gap-2">
				<input
					id="token-accent-hex"
					type="text"
					placeholder="#ea580c"
					value={theme.designTokens?.accentColor ?? ''}
					onchange={(e) => handleHexInput('accentColor', e.currentTarget.value)}
					class="h-8 w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none"
				/>
			</div>
		</div>

		<div class="space-y-1.5">
			<span class="block text-[11px] font-medium text-muted">Corner Radius</span>
			<ToggleGroup
				value={theme.designTokens?.radius ?? 'md'}
				options={radiusOptions}
				ariaLabel="Corner radius preset"
				onValueChange={(val) => updateTokens({ radius: val as SiteDesignTokens['radius'] })}
				class="w-full"
			/>
		</div>

		<div class="space-y-1.5">
			<span class="block text-[11px] font-medium text-muted">Font Preset</span>
			<ToggleGroup
				value={theme.designTokens?.fontPreset ?? 'default'}
				options={fontOptions}
				ariaLabel="Font preset"
				onValueChange={(val) => updateTokens({ fontPreset: val as SiteDesignTokens['fontPreset'] })}
				class="w-full"
			/>
		</div>

		<div class="space-y-1.5">
			<div class="flex items-center justify-between gap-2">
				<span class="block text-[11px] font-medium text-muted">Site Width</span>
				<span class="font-mono text-[10px] text-muted">{activeWidthMeta.width}</span>
			</div>
			<ToggleGroup
				value={theme.designTokens?.maxWidth ?? 'standard'}
				options={widthOptions}
				ariaLabel="Website container width"
				onValueChange={(val) => updateTokens({ maxWidth: val as SiteWidthPreset })}
				class="w-full"
			/>
			<p class="text-[10.5px] text-muted">{activeWidthMeta.hint}. Applies globally to header, pages, blocks, and footer.</p>
		</div>
	</div>

	<!-- Brand/Header/Footer link -->
	<div class="border-t border-border pt-4">
		{#if onOpenSettings}
			<button
				type="button"
				onclick={onOpenSettings}
				class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/60 px-3 py-2.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
			>
				<span>Brand, Header &amp; Footer</span>
				<ArrowUpRight size={13} class="text-muted" aria-hidden="true" />
			</button>
		{:else}
			<a
				href="/web/settings"
				class="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/60 px-3 py-2.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
			>
				<span>Site Settings</span>
				<ArrowUpRight size={13} class="text-muted" aria-hidden="true" />
			</a>
		{/if}
	</div>
</div>
