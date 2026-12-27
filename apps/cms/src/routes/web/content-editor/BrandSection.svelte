<script lang="ts">
	import type { SiteContent } from '#lib/site-content.js';
	import Select from '#ui/components/Select.svelte';
	import BrandAssetUploader from '../BrandAssetUploader.svelte';
	import { inputClass, labelClass } from './styles.js';

	const LOGO_MODE_OPTIONS = [
		{ value: 'monogram', label: 'Monogram only' },
		{ value: 'image', label: 'Logo image only' },
		{ value: 'both', label: 'Logo image + name' }
	] as const;

	const LOGO_VARIANT_OPTIONS = [
		{ value: 'n', label: 'N monogram' },
		{ value: 'f', label: 'F monogram' }
	] as const;

	const LOGO_TONE_OPTIONS = [
		{ value: 'accent', label: 'Accent color' },
		{ value: 'dark', label: 'Neutral dark' }
	] as const;

	let { brand = $bindable() }: { brand: SiteContent['brand'] } = $props();

	const monogramLetter = $derived(brand.logoVariant.toUpperCase());
	const displayBrandName = $derived(brand.shortName || brand.name || 'Site');
	const previewLightLogo = $derived(brand.logoUrl);
	const previewDarkLogo = $derived(brand.logoDarkUrl || brand.logoUrl);
</script>

<!-- Live brand preview strip (light + dark) -->
<div class="grid gap-3 sm:grid-cols-2">
	<div class="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-zinc-900">
		<p class="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
			Light header preview
		</p>
		<div class="flex items-center gap-2.5">
			{#if (brand.logoMode === 'image' || brand.logoMode === 'both') && previewLightLogo}
				<img src={previewLightLogo} alt={brand.logoAlt || brand.name} class="h-7 max-w-[140px] object-contain" />
			{:else}
				<span
					class={[
						'grid h-7 w-7 shrink-0 place-items-center rounded-md font-serif text-base leading-none font-bold text-white',
						brand.logoTone === 'accent' ? 'bg-accent' : 'bg-zinc-900'
					]}
				>
					{monogramLetter}
				</span>
			{/if}
			{#if brand.logoMode !== 'image'}
				<span class="truncate text-sm font-semibold tracking-tight text-zinc-900">
					{displayBrandName}
				</span>
			{/if}
		</div>
	</div>

	<div class="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-zinc-100">
		<p class="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-400">
			Dark header preview
		</p>
		<div class="flex items-center gap-2.5">
			{#if (brand.logoMode === 'image' || brand.logoMode === 'both') && previewDarkLogo}
				<img src={previewDarkLogo} alt={brand.logoAlt || brand.name} class="h-7 max-w-[140px] object-contain" />
			{:else}
				<span
					class={[
						'grid h-7 w-7 shrink-0 place-items-center rounded-md font-serif text-base leading-none font-bold text-white',
						brand.logoTone === 'accent' ? 'bg-accent' : 'bg-zinc-700'
					]}
				>
					{monogramLetter}
				</span>
			{/if}
			{#if brand.logoMode !== 'image'}
				<span class="truncate text-sm font-semibold tracking-tight text-zinc-100">
					{displayBrandName}
				</span>
			{/if}
		</div>
	</div>
</div>

<div class="grid gap-4 sm:grid-cols-2">
	<div class="space-y-1">
		<label for="brand-name" class={labelClass}>App / Site Name</label>
		<input id="brand-name" type="text" maxlength="80" bind:value={brand.name} placeholder="Noruj CMS" class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="brand-short-name" class={labelClass}>Short Name (navbar)</label>
		<input id="brand-short-name" type="text" maxlength="40" bind:value={brand.shortName} placeholder="Noruj" class={inputClass} />
	</div>
	<div class="space-y-1 sm:col-span-2">
		<label for="brand-tagline" class={labelClass}>Tagline</label>
		<input id="brand-tagline" type="text" maxlength="160" bind:value={brand.tagline} placeholder="Build. Track. Publish." class={inputClass} />
	</div>
</div>

<div class="grid gap-4 sm:grid-cols-3">
	<div class="space-y-1">
		<label for="brand-logo-mode" class={labelClass}>Logo Mode</label>
		<Select id="brand-logo-mode" bind:value={brand.logoMode} options={LOGO_MODE_OPTIONS} ariaLabel="Logo mode" />
	</div>
	<div class="space-y-1">
		<label for="brand-logo-variant" class={labelClass}>Monogram Variant</label>
		<Select id="brand-logo-variant" bind:value={brand.logoVariant} options={LOGO_VARIANT_OPTIONS} ariaLabel="Monogram variant" />
	</div>
	<div class="space-y-1">
		<label for="brand-logo-tone" class={labelClass}>Monogram Tone</label>
		<Select id="brand-logo-tone" bind:value={brand.logoTone} options={LOGO_TONE_OPTIONS} ariaLabel="Monogram tone" />
	</div>
</div>

<div class="space-y-1">
	<label for="brand-logo-alt" class={labelClass}>Logo Alt Text</label>
	<input id="brand-logo-alt" type="text" maxlength="120" bind:value={brand.logoAlt} placeholder="Accessible description for your logo image" class={inputClass} />
</div>

<div class="grid gap-3 md:grid-cols-2">
	<BrandAssetUploader
		id="brand-logo-url"
		kind="logo"
		label="Logo Image (Light mode)"
		hint="Shown on light backgrounds and used as fallback on dark."
		bind:value={brand.logoUrl}
		previewBg="light"
		aspect="logo"
	/>
	<BrandAssetUploader
		id="brand-logo-dark-url"
		kind="logo-dark"
		label="Logo Image (Dark mode)"
		hint="Optional light-colored logo for dark backgrounds."
		bind:value={brand.logoDarkUrl}
		previewBg="dark"
		aspect="logo"
	/>
	<BrandAssetUploader
		id="brand-favicon-url"
		kind="favicon"
		label="Favicon"
		hint="Browser tab icon (defaults to /favicon.svg)."
		bind:value={brand.faviconUrl}
		previewBg="neutral"
		aspect="favicon"
		placeholder="/favicon.svg"
	/>
	<BrandAssetUploader
		id="brand-og-url"
		kind="og"
		label="Default OG / Social Share Image"
		hint="Recommended 1200×630 for social cards."
		bind:value={brand.ogImageUrl}
		previewBg="neutral"
		aspect="og"
	/>
</div>
