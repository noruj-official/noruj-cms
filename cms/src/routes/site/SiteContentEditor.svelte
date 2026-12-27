<script lang="ts">
	import {
		ArrowDown,
		ArrowUp,
		Check,
		Globe,
		Home,
		Image,
		Loader2,
		PanelTop,
		Plus,
		RotateCcw,
		Save,
		Trash2,
		User,
		Video
	} from '@lucide/svelte';
	import { Tabs } from 'bits-ui';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import {
		sanitizeSiteContent,
		type SiteContent,
		type SiteContentHighlight,
		type SiteContentLink,
		type SiteContentVideoEra
	} from '#lib/site-content.js';
	import BrandAssetUploader from './BrandAssetUploader.svelte';

	type TabId = 'brand' | 'chrome' | 'home' | 'about' | 'videos-lab' | 'social-seo';

	const TAB_ITEMS: { id: TabId; label: string; icon: typeof Image }[] = [
		{ id: 'brand', label: 'Brand & Logo', icon: Image },
		{ id: 'chrome', label: 'Header & Footer', icon: PanelTop },
		{ id: 'home', label: 'Home Page', icon: Home },
		{ id: 'about', label: 'About Page', icon: User },
		{ id: 'videos-lab', label: 'Videos & Lab', icon: Video },
		{ id: 'social-seo', label: 'Social & SEO', icon: Globe }
	];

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

	let {
		initialContent,
		siteHost,
		siteUrl,
		youtubeHandle = ''
	}: {
		initialContent: SiteContent;
		siteHost: string;
		siteUrl: string;
		youtubeHandle?: string;
	} = $props();

	function cloneContent(c: SiteContent): SiteContent {
		return sanitizeSiteContent(JSON.parse(JSON.stringify(c)));
	}

	let draft = $state<SiteContent>(cloneContent(untrack(() => initialContent)));
	let lastSavedJson = $state(JSON.stringify(cloneContent(untrack(() => initialContent))));
	let activeTab = $state<TabId>('brand');
	let saving = $state(false);
	let saveStatus = $state('');
	let saveError = $state('');

	const isDirty = $derived(JSON.stringify(draft) !== lastSavedJson);

	// Monogram preview display text
	const monogramLetter = $derived(draft.brand.logoVariant.toUpperCase());
	const displayBrandName = $derived(draft.brand.shortName || draft.brand.name || 'Site');
	const previewLightLogo = $derived(draft.brand.logoUrl);
	const previewDarkLogo = $derived(draft.brand.logoDarkUrl || draft.brand.logoUrl);

	async function saveContent() {
		if (saving) return;
		saving = true;
		saveStatus = '';
		saveError = '';
		try {
			const res = await api<{ content: SiteContent }>('/api/site/content', {
				method: 'PUT',
				json: draft
			});
			const next = cloneContent(res.content);
			draft = next;
			lastSavedJson = JSON.stringify(next);
			saveStatus = 'Saved site content & branding.';
		} catch (err) {
			saveError = err instanceof Error ? err.message : 'Could not save site content';
		} finally {
			saving = false;
		}
	}

	function resetChanges() {
		draft = cloneContent(JSON.parse(lastSavedJson) as SiteContent);
		saveStatus = '';
		saveError = '';
	}

	// Footer link helpers
	function addFooterLink() {
		if (draft.footer.links.length >= 16) return;
		draft.footer.links = [...draft.footer.links, { label: '', href: '/' }];
	}
	function removeFooterLink(index: number) {
		draft.footer.links = draft.footer.links.filter((_, i) => i !== index);
	}
	function moveFooterLink(index: number, delta: -1 | 1) {
		const target = index + delta;
		if (target < 0 || target >= draft.footer.links.length) return;
		const next = [...draft.footer.links];
		const tmp: SiteContentLink = next[index];
		next[index] = next[target];
		next[target] = tmp;
		draft.footer.links = next;
	}

	// About paragraphs helpers
	function addParagraph() {
		if (draft.about.paragraphs.length >= 12) return;
		draft.about.paragraphs = [...draft.about.paragraphs, ''];
	}
	function removeParagraph(index: number) {
		draft.about.paragraphs = draft.about.paragraphs.filter((_, i) => i !== index);
	}

	// About highlights helpers
	function addHighlight() {
		if (draft.about.highlights.length >= 12) return;
		const item: SiteContentHighlight = { title: '', detail: '' };
		draft.about.highlights = [...draft.about.highlights, item];
	}
	function removeHighlight(index: number) {
		draft.about.highlights = draft.about.highlights.filter((_, i) => i !== index);
	}

	// Video eras helpers
	function addVideoEra() {
		if (draft.videos.eras.length >= 12) return;
		const era: SiteContentVideoEra = { from: '', title: '', note: '' };
		draft.videos.eras = [...draft.videos.eras, era];
	}
	function removeVideoEra(index: number) {
		draft.videos.eras = draft.videos.eras.filter((_, i) => i !== index);
	}

	const inputClass =
		'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:border-accent focus:outline-none';
	const monoInputClass =
		'w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none';
	const labelClass = 'block text-xs font-medium text-muted';
</script>

<section
	id="site-content"
	aria-labelledby="site-content-title"
	class="mt-8 rounded-2xl border border-border bg-surface shadow-xs"
>
	<!-- Section header -->
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-border px-5 py-4">
		<div>
			<div class="flex flex-wrap items-center gap-2">
				<h2 id="site-content-title" class="text-base font-semibold tracking-tight text-text">
					Site Content &amp; Branding
				</h2>
				{#if isDirty}
					<span class="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
						Unsaved changes
					</span>
				{/if}
			</div>
			<p class="mt-0.5 max-w-2xl text-xs text-muted">
				Customize branding, logos, header &amp; footer chrome, page copy, social links, and SEO metadata served to
				<span class="font-mono text-text">{siteHost}</span>.
			</p>
		</div>

		<div class="flex items-center gap-2">
			{#if isDirty}
				<button
					type="button"
					disabled={saving}
					onclick={resetChanges}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text disabled:opacity-50"
				>
					<RotateCcw size={13} aria-hidden="true" />
					Reset
				</button>
			{/if}
			<button
				type="button"
				disabled={saving}
				onclick={() => void saveContent()}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
				data-testid="save-site-content-btn"
			>
				{#if saving}
					<Loader2 size={14} class="animate-spin" aria-hidden="true" />
					Saving…
				{:else}
					<Save size={14} aria-hidden="true" />
					Save site content
				{/if}
			</button>
		</div>
	</div>

	{#if saveError}
		<p role="alert" class="mx-5 mt-4 rounded-xl bg-red-600/10 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-400">
			{saveError}
		</p>
	{/if}
	{#if saveStatus}
		<p role="status" class="mx-5 mt-4 flex items-center gap-1.5 rounded-xl bg-emerald-600/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
			<Check size={14} aria-hidden="true" />
			{saveStatus}
		</p>
	{/if}

	<Tabs.Root bind:value={activeTab} class="w-full">
		<div class="overflow-x-auto border-b border-border px-5 pt-3">
			<Tabs.List class="flex min-w-max items-center gap-1" aria-label="Site content sections">
				{#each TAB_ITEMS as item (item.id)}
					{const Icon = $derived(item.icon)}
					<Tabs.Trigger
						value={item.id}
						class="inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none data-[state=active]:border-accent data-[state=active]:text-text"
						data-testid="content-tab-{item.id}"
					>
						<Icon size={13} aria-hidden="true" />
						{item.label}
					</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</div>

		<!-- TAB 1: Brand & Logo -->
		<Tabs.Content value="brand" class="space-y-5 p-5">
			<!-- Live brand preview strip (light + dark) -->
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-zinc-900">
					<p class="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
						Light header preview
					</p>
					<div class="flex items-center gap-2.5">
						{#if (draft.brand.logoMode === 'image' || draft.brand.logoMode === 'both') && previewLightLogo}
							<img src={previewLightLogo} alt={draft.brand.logoAlt || draft.brand.name} class="h-7 max-w-[140px] object-contain" />
						{:else}
							<span
								class={[
									'grid h-7 w-7 shrink-0 place-items-center rounded-md font-serif text-base leading-none font-bold text-white',
									draft.brand.logoTone === 'accent' ? 'bg-accent' : 'bg-zinc-900'
								]}
							>
								{monogramLetter}
							</span>
						{/if}
						{#if draft.brand.logoMode !== 'image'}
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
						{#if (draft.brand.logoMode === 'image' || draft.brand.logoMode === 'both') && previewDarkLogo}
							<img src={previewDarkLogo} alt={draft.brand.logoAlt || draft.brand.name} class="h-7 max-w-[140px] object-contain" />
						{:else}
							<span
								class={[
									'grid h-7 w-7 shrink-0 place-items-center rounded-md font-serif text-base leading-none font-bold text-white',
									draft.brand.logoTone === 'accent' ? 'bg-accent' : 'bg-zinc-700'
								]}
							>
								{monogramLetter}
							</span>
						{/if}
						{#if draft.brand.logoMode !== 'image'}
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
					<input id="brand-name" type="text" maxlength="80" bind:value={draft.brand.name} placeholder="Noruj CMS" class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="brand-short-name" class={labelClass}>Short Name (navbar)</label>
					<input id="brand-short-name" type="text" maxlength="40" bind:value={draft.brand.shortName} placeholder="Noruj" class={inputClass} />
				</div>
				<div class="space-y-1 sm:col-span-2">
					<label for="brand-tagline" class={labelClass}>Tagline</label>
					<input id="brand-tagline" type="text" maxlength="160" bind:value={draft.brand.tagline} placeholder="Build. Track. Publish." class={inputClass} />
				</div>
			</div>

			<div class="grid gap-4 sm:grid-cols-3">
				<div class="space-y-1">
					<label for="brand-logo-mode" class={labelClass}>Logo Mode</label>
					<Select id="brand-logo-mode" bind:value={draft.brand.logoMode} options={LOGO_MODE_OPTIONS} ariaLabel="Logo mode" />
				</div>
				<div class="space-y-1">
					<label for="brand-logo-variant" class={labelClass}>Monogram Variant</label>
					<Select id="brand-logo-variant" bind:value={draft.brand.logoVariant} options={LOGO_VARIANT_OPTIONS} ariaLabel="Monogram variant" />
				</div>
				<div class="space-y-1">
					<label for="brand-logo-tone" class={labelClass}>Monogram Tone</label>
					<Select id="brand-logo-tone" bind:value={draft.brand.logoTone} options={LOGO_TONE_OPTIONS} ariaLabel="Monogram tone" />
				</div>
			</div>

			<div class="space-y-1">
				<label for="brand-logo-alt" class={labelClass}>Logo Alt Text</label>
				<input id="brand-logo-alt" type="text" maxlength="120" bind:value={draft.brand.logoAlt} placeholder="Accessible description for your logo image" class={inputClass} />
			</div>

			<div class="grid gap-3 md:grid-cols-2">
				<BrandAssetUploader
					id="brand-logo-url"
					kind="logo"
					label="Logo Image (Light mode)"
					hint="Shown on light backgrounds and used as fallback on dark."
					bind:value={draft.brand.logoUrl}
					previewBg="light"
					aspect="logo"
				/>
				<BrandAssetUploader
					id="brand-logo-dark-url"
					kind="logo-dark"
					label="Logo Image (Dark mode)"
					hint="Optional light-colored logo for dark backgrounds."
					bind:value={draft.brand.logoDarkUrl}
					previewBg="dark"
					aspect="logo"
				/>
				<BrandAssetUploader
					id="brand-favicon-url"
					kind="favicon"
					label="Favicon"
					hint="Browser tab icon (defaults to /favicon.svg)."
					bind:value={draft.brand.faviconUrl}
					previewBg="neutral"
					aspect="favicon"
					placeholder="/favicon.svg"
				/>
				<BrandAssetUploader
					id="brand-og-url"
					kind="og"
					label="Default OG / Social Share Image"
					hint="Recommended 1200×630 for social cards."
					bind:value={draft.brand.ogImageUrl}
					previewBg="neutral"
					aspect="og"
				/>
			</div>
		</Tabs.Content>

		<!-- TAB 2: Header & Footer -->
		<Tabs.Content value="chrome" class="space-y-6 p-5">
			<div class="space-y-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Header</h3>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="header-cta-label" class={labelClass}>Header CTA Label</label>
						<input id="header-cta-label" type="text" maxlength="60" bind:value={draft.header.ctaLabel} placeholder="e.g. Subscribe" class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="header-cta-href" class={labelClass}>Header CTA URL</label>
						<input id="header-cta-href" type="text" maxlength="1000" bind:value={draft.header.ctaHref} placeholder="/about or https://…" class={monoInputClass} />
					</div>
				</div>

				<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
					<div>
						<label for="header-show-search" class="cursor-pointer text-sm font-medium text-text">Show header search</label>
						<p class="text-[11px] text-muted">Display a quick search trigger in the public navbar.</p>
					</div>
					<Switch id="header-show-search" bind:checked={draft.header.showSearch} ariaLabel="Show header search" />
				</div>

				<div class="space-y-3 rounded-xl border border-border bg-surface-alt/35 p-3.5">
					<div class="flex items-center justify-between">
						<div>
							<label for="header-announcement-enabled" class="cursor-pointer text-sm font-medium text-text">Announcement banner</label>
							<p class="text-[11px] text-muted">Optional thin bar displayed above the navbar.</p>
						</div>
						<Switch id="header-announcement-enabled" bind:checked={draft.header.announcementEnabled} ariaLabel="Enable announcement banner" />
					</div>
					{#if draft.header.announcementEnabled}
						<div class="grid gap-3 pt-1 sm:grid-cols-2">
							<div class="space-y-1">
								<label for="header-announcement-text" class={labelClass}>Banner text</label>
								<input id="header-announcement-text" type="text" maxlength="240" bind:value={draft.header.announcementText} placeholder="New post live →" class={inputClass} />
							</div>
							<div class="space-y-1">
								<label for="header-announcement-href" class={labelClass}>Banner link URL (optional)</label>
								<input id="header-announcement-href" type="text" maxlength="1000" bind:value={draft.header.announcementHref} placeholder="/lab/my-post" class={monoInputClass} />
							</div>
						</div>
					{/if}
				</div>
			</div>

			<hr class="border-border" />

			<div class="space-y-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Footer</h3>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="footer-tagline" class={labelClass}>Footer Tagline</label>
						<input id="footer-tagline" type="text" maxlength="200" bind:value={draft.footer.tagline} placeholder="Build. Track. Publish." class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="footer-copyright" class={labelClass}>Copyright text</label>
						<input id="footer-copyright" type="text" maxlength="200" bind:value={draft.footer.copyright} placeholder={'© {year} Your Name'} class={inputClass} />
						<p class="text-[10.5px] text-muted">Use <code class="rounded bg-surface-alt px-1 font-mono">{'{year}'}</code> to insert the current year automatically.</p>
					</div>
				</div>

				<div class="space-y-2.5">
					<div class="flex items-center justify-between">
						<p class={labelClass}>Footer Links ({draft.footer.links.length}/16)</p>
						<button
							type="button"
							disabled={draft.footer.links.length >= 16}
							onclick={addFooterLink}
							class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
						>
							<Plus size={12} aria-hidden="true" />
							Add link
						</button>
					</div>

					{#if draft.footer.links.length === 0}
						<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
							No custom footer links yet. Add links like Privacy, Colophon, or RSS.
						</p>
					{:else}
						<div class="space-y-2">
							{#each draft.footer.links as _, idx (idx)}
								<div class="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-alt/30 p-2.5 sm:flex-nowrap">
									<input
										type="text"
										maxlength="80"
										aria-label="Footer link label {idx + 1}"
										placeholder="Label"
										bind:value={draft.footer.links[idx].label}
										class="min-w-[140px] flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
									/>
									<input
										type="text"
										maxlength="1000"
										aria-label="Footer link URL {idx + 1}"
										placeholder="/path or https://…"
										bind:value={draft.footer.links[idx].href}
										class="min-w-[180px] flex-[1.5] rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text focus:border-accent focus:outline-none"
									/>
									<div class="flex items-center gap-1">
										<button
											type="button"
											disabled={idx === 0}
											onclick={() => moveFooterLink(idx, -1)}
											aria-label="Move link up"
											class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
										>
											<ArrowUp size={12} aria-hidden="true" />
										</button>
										<button
											type="button"
											disabled={idx === draft.footer.links.length - 1}
											onclick={() => moveFooterLink(idx, 1)}
											aria-label="Move link down"
											class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
										>
											<ArrowDown size={12} aria-hidden="true" />
										</button>
										<button
											type="button"
											onclick={() => removeFooterLink(idx)}
											aria-label="Remove footer link"
											class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
										>
											<Trash2 size={12} aria-hidden="true" />
										</button>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 3: Home Page -->
		<Tabs.Content value="home" class="space-y-5 p-5">
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="home-eyebrow" class={labelClass}>Eyebrow</label>
					<input id="home-eyebrow" type="text" maxlength="100" bind:value={draft.home.eyebrow} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="home-headline" class={labelClass}>Headline</label>
					<input id="home-headline" type="text" maxlength="160" bind:value={draft.home.headline} class={inputClass} />
				</div>
				<div class="space-y-1 sm:col-span-2">
					<label for="home-subtitle" class={labelClass}>Subtitle</label>
					<textarea id="home-subtitle" rows="2" maxlength="400" bind:value={draft.home.subtitle} class={inputClass}></textarea>
				</div>
			</div>

			<div class="grid gap-4 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="home-primary-cta-label" class={labelClass}>Primary CTA Label</label>
					<input id="home-primary-cta-label" type="text" maxlength="60" bind:value={draft.home.primaryCtaLabel} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="home-primary-cta-href" class={labelClass}>Primary CTA URL</label>
					<input id="home-primary-cta-href" type="text" maxlength="1000" bind:value={draft.home.primaryCtaHref} class={monoInputClass} />
				</div>
				<div class="space-y-1">
					<label for="home-secondary-cta-label" class={labelClass}>Secondary CTA Label</label>
					<input id="home-secondary-cta-label" type="text" maxlength="60" bind:value={draft.home.secondaryCtaLabel} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="home-secondary-cta-href" class={labelClass}>Secondary CTA URL</label>
					<input id="home-secondary-cta-href" type="text" maxlength="1000" bind:value={draft.home.secondaryCtaHref} class={monoInputClass} />
				</div>
			</div>

			<div class="space-y-3 rounded-xl border border-border bg-surface-alt/35 p-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Start Here Card</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="home-start-title" class={labelClass}>Title</label>
						<input id="home-start-title" type="text" maxlength="140" bind:value={draft.home.startHereTitle} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="home-start-href" class={labelClass}>Link URL</label>
						<input id="home-start-href" type="text" maxlength="1000" bind:value={draft.home.startHereHref} placeholder="/lab/getting-started" class={monoInputClass} />
					</div>
					<div class="space-y-1 sm:col-span-2">
						<label for="home-start-note" class={labelClass}>Short note</label>
						<input id="home-start-note" type="text" maxlength="300" bind:value={draft.home.startHereNote} class={inputClass} />
					</div>
				</div>
			</div>

			<div class="grid gap-4 sm:grid-cols-3">
				<div class="space-y-1">
					<label for="home-featured-heading" class={labelClass}>Featured Heading</label>
					<input id="home-featured-heading" type="text" maxlength="80" bind:value={draft.home.featuredHeading} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="home-latest-heading" class={labelClass}>Latest Heading</label>
					<input id="home-latest-heading" type="text" maxlength="80" bind:value={draft.home.latestHeading} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="home-videos-heading" class={labelClass}>Videos Heading</label>
					<input id="home-videos-heading" type="text" maxlength="80" bind:value={draft.home.videosHeading} class={inputClass} />
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 4: About Page -->
		<Tabs.Content value="about" class="space-y-5 p-5">
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="about-eyebrow" class={labelClass}>Eyebrow</label>
					<input id="about-eyebrow" type="text" maxlength="100" bind:value={draft.about.eyebrow} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="about-headline" class={labelClass}>Headline</label>
					<input id="about-headline" type="text" maxlength="160" bind:value={draft.about.headline} class={inputClass} />
				</div>
				<div class="space-y-1 sm:col-span-2">
					<label for="about-intro" class={labelClass}>Intro</label>
					<textarea id="about-intro" rows="2" maxlength="400" bind:value={draft.about.intro} class={inputClass}></textarea>
				</div>
			</div>

			<div class="grid gap-4 sm:grid-cols-3">
				<div class="space-y-1">
					<label for="about-role" class={labelClass}>Role</label>
					<input id="about-role" type="text" maxlength="120" bind:value={draft.about.role} placeholder="Engineer / Creator" class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="about-location" class={labelClass}>Location</label>
					<input id="about-location" type="text" maxlength="120" bind:value={draft.about.location} placeholder="City, Country" class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="about-availability" class={labelClass}>Availability</label>
					<input id="about-availability" type="text" maxlength="120" bind:value={draft.about.availability} placeholder="Open to collaborations" class={inputClass} />
				</div>
			</div>

			<!-- Bio paragraphs -->
			<div class="space-y-2.5">
				<div class="flex items-center justify-between">
					<p class={labelClass}>Bio Paragraphs ({draft.about.paragraphs.length}/12)</p>
					<button
						type="button"
						disabled={draft.about.paragraphs.length >= 12}
						onclick={addParagraph}
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
					>
						<Plus size={12} aria-hidden="true" />
						Add paragraph
					</button>
				</div>
				{#if draft.about.paragraphs.length === 0}
					<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
						No bio paragraphs added yet. Click “Add paragraph” to write your story.
					</p>
				{:else}
					<div class="space-y-2">
						{#each draft.about.paragraphs as _, idx (idx)}
							<div class="flex items-start gap-2">
								<textarea
									rows="2"
									maxlength="1500"
									aria-label="Bio paragraph {idx + 1}"
									placeholder="Write paragraph {idx + 1}…"
									bind:value={draft.about.paragraphs[idx]}
									class={inputClass}
								></textarea>
								<button
									type="button"
									onclick={() => removeParagraph(idx)}
									aria-label="Remove paragraph {idx + 1}"
									class="mt-1 cursor-pointer rounded-lg border border-border bg-surface p-2 text-muted hover:text-red-600"
								>
									<Trash2 size={13} aria-hidden="true" />
								</button>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Highlights -->
			<div class="space-y-2.5">
				<div class="flex items-center justify-between">
					<p class={labelClass}>Highlights ({draft.about.highlights.length}/12)</p>
					<button
						type="button"
						disabled={draft.about.highlights.length >= 12}
						onclick={addHighlight}
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
					>
						<Plus size={12} aria-hidden="true" />
						Add highlight
					</button>
				</div>
				{#if draft.about.highlights.length === 0}
					<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
						No highlights added yet. Add notable projects, milestones, or focus areas.
					</p>
				{:else}
					<div class="space-y-2">
						{#each draft.about.highlights as _, idx (idx)}
							<div class="grid gap-2 rounded-xl border border-border bg-surface-alt/30 p-3 sm:grid-cols-[1fr_2fr_auto]">
								<input
									type="text"
									maxlength="120"
									aria-label="Highlight title {idx + 1}"
									placeholder="Title"
									bind:value={draft.about.highlights[idx].title}
									class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
								/>
								<input
									type="text"
									maxlength="600"
									aria-label="Highlight detail {idx + 1}"
									placeholder="Detail or short description"
									bind:value={draft.about.highlights[idx].detail}
									class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
								/>
								<button
									type="button"
									onclick={() => removeHighlight(idx)}
									aria-label="Remove highlight {idx + 1}"
									class="cursor-pointer justify-self-end rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
								>
									<Trash2 size={13} aria-hidden="true" />
								</button>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<div class="grid gap-4 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="about-contact-heading" class={labelClass}>Contact Heading</label>
					<input id="about-contact-heading" type="text" maxlength="120" bind:value={draft.about.contactHeading} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="about-contact-text" class={labelClass}>Contact Text</label>
					<input id="about-contact-text" type="text" maxlength="400" bind:value={draft.about.contactText} class={inputClass} />
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 5: Videos & Lab -->
		<Tabs.Content value="videos-lab" class="space-y-6 p-5">
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/40 px-4 py-3">
				<div class="text-xs text-muted">
					YouTube channel handle:
					<span class="font-mono font-medium text-text">{youtubeHandle || 'Not configured'}</span>
				</div>
				<a
					href="#youtube-config-title"
					class="text-xs font-medium text-accent hover:underline"
				>
					Edit YouTube handle &amp; API key ↓
				</a>
			</div>

			<div class="space-y-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Videos Page</h3>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="videos-eyebrow" class={labelClass}>Eyebrow</label>
						<input id="videos-eyebrow" type="text" maxlength="100" bind:value={draft.videos.eyebrow} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="videos-headline" class={labelClass}>Headline</label>
						<input id="videos-headline" type="text" maxlength="160" bind:value={draft.videos.headline} class={inputClass} />
					</div>
					<div class="space-y-1 sm:col-span-2">
						<label for="videos-subtitle" class={labelClass}>Subtitle</label>
						<textarea id="videos-subtitle" rows="2" maxlength="400" bind:value={draft.videos.subtitle} class={inputClass}></textarea>
					</div>
					<div class="space-y-1">
						<label for="videos-diary-start" class={labelClass}>Diary Start Date</label>
						<input id="videos-diary-start" type="text" maxlength="32" bind:value={draft.videos.diaryStart} placeholder="e.g. 2024-01" class={monoInputClass} />
					</div>
				</div>

				<div class="space-y-2.5">
					<div class="flex items-center justify-between">
						<p class={labelClass}>Video Eras ({draft.videos.eras.length}/12)</p>
						<button
							type="button"
							disabled={draft.videos.eras.length >= 12}
							onclick={addVideoEra}
							class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
						>
							<Plus size={12} aria-hidden="true" />
							Add era
						</button>
					</div>
					{#if draft.videos.eras.length === 0}
						<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
							No video eras added yet. Group your channel history into chapters.
						</p>
					{:else}
						<div class="space-y-2">
							{#each draft.videos.eras as _, idx (idx)}
								<div class="grid gap-2 rounded-xl border border-border bg-surface-alt/30 p-3 sm:grid-cols-[120px_1fr_1.5fr_auto]">
									<input
										type="text"
										maxlength="32"
										aria-label="Era start date {idx + 1}"
										placeholder="2024-01"
										bind:value={draft.videos.eras[idx].from}
										class="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text focus:border-accent focus:outline-none"
									/>
									<input
										type="text"
										maxlength="120"
										aria-label="Era title {idx + 1}"
										placeholder="Chapter title"
										bind:value={draft.videos.eras[idx].title}
										class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
									/>
									<input
										type="text"
										maxlength="400"
										aria-label="Era note {idx + 1}"
										placeholder="Short note"
										bind:value={draft.videos.eras[idx].note}
										class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
									/>
									<button
										type="button"
										onclick={() => removeVideoEra(idx)}
										aria-label="Remove era {idx + 1}"
										class="cursor-pointer justify-self-end rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
									>
										<Trash2 size={13} aria-hidden="true" />
									</button>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>

			<hr class="border-border" />

			<div class="space-y-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Lab / Collection Page</h3>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="lab-eyebrow" class={labelClass}>Eyebrow</label>
						<input id="lab-eyebrow" type="text" maxlength="100" bind:value={draft.lab.eyebrow} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="lab-headline" class={labelClass}>Headline</label>
						<input id="lab-headline" type="text" maxlength="160" bind:value={draft.lab.headline} class={inputClass} />
					</div>
					<div class="space-y-1 sm:col-span-2">
						<label for="lab-subtitle" class={labelClass}>Subtitle</label>
						<textarea id="lab-subtitle" rows="2" maxlength="400" bind:value={draft.lab.subtitle} class={inputClass}></textarea>
					</div>
					<div class="space-y-1 sm:col-span-2">
						<label for="lab-empty-text" class={labelClass}>Empty State Text</label>
						<input id="lab-empty-text" type="text" maxlength="200" bind:value={draft.lab.emptyText} class={inputClass} />
					</div>
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 6: Social & SEO -->
		<Tabs.Content value="social-seo" class="space-y-6 p-5">
			<div class="space-y-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Social Links</h3>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="social-github" class={labelClass}>GitHub URL</label>
						<input id="social-github" type="url" maxlength="1000" bind:value={draft.social.github} placeholder="https://github.com/…" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="social-linkedin" class={labelClass}>LinkedIn URL</label>
						<input id="social-linkedin" type="url" maxlength="1000" bind:value={draft.social.linkedin} placeholder="https://linkedin.com/in/…" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="social-youtube" class={labelClass}>YouTube URL</label>
						<input id="social-youtube" type="url" maxlength="1000" bind:value={draft.social.youtube} placeholder="https://youtube.com/@…" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="social-x" class={labelClass}>X / Twitter URL</label>
						<input id="social-x" type="url" maxlength="1000" bind:value={draft.social.x} placeholder="https://x.com/…" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="social-email" class={labelClass}>Public Email</label>
						<input id="social-email" type="email" maxlength="200" bind:value={draft.social.email} placeholder="you@example.com" class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="social-website" class={labelClass}>Website URL</label>
						<input id="social-website" type="url" maxlength="1000" bind:value={draft.social.website} placeholder={siteUrl || 'https://example.com'} class={monoInputClass} />
					</div>
				</div>

				<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
					<div>
						<label for="social-rss" class="cursor-pointer text-sm font-medium text-text">Enable RSS feed link</label>
						<p class="text-[11px] text-muted">Expose the RSS feed icon and autodiscovery tag on the public site.</p>
					</div>
					<Switch id="social-rss" bind:checked={draft.social.rssEnabled} ariaLabel="Enable RSS feed" />
				</div>
			</div>

			<hr class="border-border" />

			<div class="space-y-4">
				<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">SEO &amp; Metadata</h3>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="seo-title" class={labelClass}>Default Title</label>
						<input id="seo-title" type="text" maxlength="160" bind:value={draft.seo.title} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="seo-title-template" class={labelClass}>Title Template</label>
						<input id="seo-title-template" type="text" maxlength="80" bind:value={draft.seo.titleTemplate} placeholder={'{title} · {name}'} class={monoInputClass} />
					</div>
					<div class="space-y-1 sm:col-span-2">
						<div class="flex items-center justify-between">
							<label for="seo-description" class={labelClass}>Meta Description</label>
							<span class="font-mono text-[10.5px] text-muted">{draft.seo.description.length}/320</span>
						</div>
						<textarea id="seo-description" rows="2" maxlength="320" bind:value={draft.seo.description} class={inputClass}></textarea>
					</div>
					<div class="space-y-1">
						<label for="seo-author" class={labelClass}>Author</label>
						<input id="seo-author" type="text" maxlength="100" bind:value={draft.seo.author} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="seo-site-url" class={labelClass}>Canonical Site URL</label>
						<input id="seo-site-url" type="url" maxlength="1000" bind:value={draft.seo.siteUrl} placeholder={siteUrl || 'https://example.com'} class={monoInputClass} />
					</div>
					<div class="space-y-1 sm:col-span-2">
						<label for="seo-security-email" class={labelClass}>Security Contact Email</label>
						<input id="seo-security-email" type="email" maxlength="200" bind:value={draft.seo.securityEmail} placeholder="security@example.com" class={inputClass} />
					</div>
				</div>

				<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
					<div>
						<label for="seo-robots-allow" class="cursor-pointer text-sm font-medium text-text">Allow search engine indexing</label>
						<p class="text-[11px] text-muted">Controls robots meta and robots.txt directives.</p>
					</div>
					<Switch id="seo-robots-allow" bind:checked={draft.seo.robotsAllow} ariaLabel="Allow search engine indexing" />
				</div>
			</div>
		</Tabs.Content>
	</Tabs.Root>

	<!-- Sticky bottom save bar -->
	<div class="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-border bg-surface/95 px-5 py-3 backdrop-blur">
		<p class="text-xs text-muted">
			{#if isDirty}
				You have unsaved changes.
			{:else}
				All changes saved.
			{/if}
		</p>
		<div class="flex items-center gap-2">
			{#if isDirty}
				<button
					type="button"
					disabled={saving}
					onclick={resetChanges}
					class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted hover:bg-surface-alt hover:text-text disabled:opacity-50"
				>
					Reset
				</button>
			{/if}
			<button
				type="button"
				disabled={saving}
				onclick={() => void saveContent()}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
			>
				{#if saving}
					<Loader2 size={14} class="animate-spin" aria-hidden="true" />
					Saving…
				{:else}
					<Save size={14} aria-hidden="true" />
					Save site content
				{/if}
			</button>
		</div>
	</div>
</section>
