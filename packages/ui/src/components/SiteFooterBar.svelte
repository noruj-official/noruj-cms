<script lang="ts">
	import { ArrowUpRight, Globe, Mail, Play, Rss, Share2 } from '@lucide/svelte';
	import BrandMark from './BrandMark.svelte';
	import type {
		BrandLogoMode,
		BrandLogoTone,
		BrandLogoVariant,
		FooterVariant
	} from '../site-content.js';
	import { sanitizeBlockUrl, type FooterColumn } from '../blocks.js';

	export interface FooterSocialItem {
		label: string;
		href: string;
		external?: boolean;
	}

	interface Props {
		variant?: FooterVariant;
		brandName?: string;
		logoUrl?: string;
		logoDarkUrl?: string;
		logoAlt?: string;
		logoMode?: BrandLogoMode;
		logoVariant?: BrandLogoVariant;
		logoTone?: BrandLogoTone;
		tagline?: string;
		copyright?: string;
		rightNote?: string;
		showSocial?: boolean;
		showTopBorder?: boolean;
		showWatermark?: boolean;
		socialItems?: FooterSocialItem[];
		columns?: FooterColumn[];
		flatLinks?: Array<{ label: string; href: string }>;
		previewMode?: boolean;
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
		tagline = '',
		copyright = '',
		rightNote = '',
		showSocial = true,
		showTopBorder = true,
		showWatermark = true,
		socialItems = [],
		columns = [],
		flatLinks = [],
		previewMode = false
	}: Props = $props();

	const currentYear = new Date().getFullYear();
	const resolvedCopyright = $derived(
		copyright
			? copyright.replaceAll('{year}', String(currentYear))
			: `© ${currentYear} ${brandName}. All rights reserved.`
	);

	const hasLogoImage = $derived(
		Boolean(logoUrl) && (logoMode === 'image' || logoMode === 'both')
	);
	const showBrandText = $derived(logoMode !== 'image' || !logoUrl);
	const safeLogoUrl = $derived(sanitizeBlockUrl(logoUrl));
	const safeLogoDarkUrl = $derived(sanitizeBlockUrl(logoDarkUrl));

	const defaultColumns = $derived.by<FooterColumn[]>(() => {
		if (columns.length > 0) return columns;
		const navColLinks = flatLinks.map((l, i) => ({
			id: `fl_${i}`,
			label: l.label,
			href: l.href
		}));
		if (variant === 'brand-3col') {
			return [
				{
					id: 'd_prod',
					heading: 'Product',
					links: navColLinks.length
						? navColLinks
						: [
								{ id: 'l1', label: 'Home', href: '/' },
								{ id: 'l2', label: 'Explore', href: '/lab' },
								{ id: 'l3', label: 'Pricing', href: '/#pricing' }
							]
				},
				{
					id: 'd_comp',
					heading: 'Company',
					links: [
						{ id: 'c1', label: 'About', href: '/about' },
						{ id: 'c2', label: 'Videos', href: '/videos' },
						{ id: 'c3', label: 'Contact', href: '/about' }
					]
				},
				{
					id: 'd_legal',
					heading: 'Legal',
					links: [
						{ id: 'g1', label: 'Privacy', href: '/about' },
						{ id: 'g2', label: 'Terms', href: '/about' }
					]
				}
			];
		}
		if (variant === 'sitemap-6col') {
			return [
				{
					id: 's1',
					heading: 'Product',
					links: [
						{ id: 's1a', label: 'Overview', href: '/' },
						{ id: 's1b', label: 'Features', href: '/lab' },
						{ id: 's1c', label: 'Pricing', href: '/#pricing' }
					]
				},
				{
					id: 's2',
					heading: 'Company',
					links: [
						{ id: 's2a', label: 'About', href: '/about' },
						{ id: 's2b', label: 'Blog', href: '/lab' },
						{ id: 's2c', label: 'Contact', href: '/about' }
					]
				},
				{
					id: 's3',
					heading: 'Resources',
					links: [
						{ id: 's3a', label: 'Videos', href: '/videos' },
						{ id: 's3b', label: 'Docs', href: '/lab' },
						{ id: 's3c', label: 'RSS', href: '/rss.xml' }
					]
				},
				{
					id: 's4',
					heading: 'Use Cases',
					links: [
						{ id: 's4a', label: 'Creators', href: '/lab' },
						{ id: 's4b', label: 'Teams', href: '/about' }
					]
				},
				{
					id: 's5',
					heading: 'Social',
					links: socialItems.length
						? socialItems.map((s, i) => ({ id: `soc_${i}`, label: s.label, href: s.href }))
						: [{ id: 's5a', label: 'RSS', href: '/rss.xml' }]
				},
				{
					id: 's6',
					heading: 'Legal',
					links: [
						{ id: 's6a', label: 'Terms', href: '/about' },
						{ id: 's6b', label: 'Privacy', href: '/about' }
					]
				}
			];
		}
		return [
			{
				id: 'd1',
				heading: 'Product',
				links: navColLinks.length
					? navColLinks
					: [
							{ id: 'd1a', label: 'Home', href: '/' },
							{ id: 'd1b', label: 'Features', href: '/lab' },
							{ id: 'd1c', label: 'Pricing', href: '/#pricing' }
						]
			},
			{
				id: 'd2',
				heading: 'Company',
				links: [
					{ id: 'd2a', label: 'About', href: '/about' },
					{ id: 'd2b', label: 'Blog', href: '/lab' },
					{ id: 'd2c', label: 'Contact', href: '/about' }
				]
			},
			{
				id: 'd3',
				heading: 'Resources',
				links: [
					{ id: 'd3a', label: 'Videos', href: '/videos' },
					{ id: 'd3b', label: 'Docs', href: '/lab' },
					{ id: 'd3c', label: 'RSS', href: '/rss.xml' }
				]
			},
			{
				id: 'd4',
				heading: 'Legal',
				links: [
					{ id: 'd4a', label: 'Privacy', href: '/about' },
					{ id: 'd4b', label: 'Terms', href: '/about' }
				]
			}
		];
	});

	function isExternalHref(href: string): boolean {
		return /^https?:\/\//i.test(href);
	}

	function safeHref(href: string): string {
		return sanitizeBlockUrl(href, { allowMailto: true }) || '#';
	}

	function socialInitial(label: string): string {
		const trimmed = label.trim();
		if (!trimmed) return '•';
		if (trimmed.toLowerCase() === 'linkedin') return 'in';
		if (trimmed.toLowerCase() === 'github') return 'gh';
		return trimmed.slice(0, 1).toUpperCase();
	}
</script>

{#snippet brandBlock(size = 28)}
	<a
		href={previewMode ? undefined : '/'}
		onclick={(e) => {
			if (previewMode) e.preventDefault();
		}}
		aria-label={brandName}
		class="inline-flex shrink-0 items-center gap-2.5 text-[var(--text)] no-underline"
	>
		{#if hasLogoImage && safeLogoUrl}
			<img
				src={safeLogoUrl}
				alt={logoAlt || brandName}
				class={['h-7 w-auto max-w-[140px] object-contain', safeLogoDarkUrl && 'sfb-logo-light']}
			/>
			{#if safeLogoDarkUrl}
				<img
					src={safeLogoDarkUrl}
					alt={logoAlt || brandName}
					class="sfb-logo-dark h-7 w-auto max-w-[140px] object-contain"
				/>
			{/if}
		{:else}
			<BrandMark {size} variant={logoVariant} tone={logoTone} />
		{/if}
		{#if showBrandText}
			<span class="text-lg font-semibold tracking-[-0.025em]">{brandName}</span>
		{/if}
	</a>
{/snippet}

{#snippet socialIcon(label: string)}
	{const lower = $derived(label.toLowerCase())}
	{#if lower.includes('youtube')}
		<Play size={13} aria-hidden="true" />
	{:else if lower.includes('email') || lower.includes('mail')}
		<Mail size={14} aria-hidden="true" />
	{:else if lower.includes('rss')}
		<Rss size={14} aria-hidden="true" />
	{:else if lower.includes('website') || lower.includes('web')}
		<Globe size={14} aria-hidden="true" />
	{:else if lower === 'x' || lower.includes('linkedin') || lower.includes('github')}
		<span class="font-mono text-[10px] font-bold leading-none uppercase">{socialInitial(label)}</span>
	{:else}
		<Share2 size={13} aria-hidden="true" />
	{/if}
{/snippet}

{#snippet socialRow(style: 'soft' | 'inline' | 'boxed' | 'solid')}
	{#if showSocial && socialItems.length > 0}
		<div class="flex flex-wrap items-center gap-2">
			{#each socialItems as item (item.label)}
				<a
					href={previewMode ? undefined : safeHref(item.href)}
					onclick={(e) => {
						if (previewMode) e.preventDefault();
					}}
					target={item.external || isExternalHref(item.href) ? '_blank' : undefined}
					rel={item.external || isExternalHref(item.href) ? 'noopener noreferrer' : undefined}
					aria-label={item.label}
					title={item.label}
					class={[
						'grid size-8 place-items-center transition-colors',
						style === 'soft' && 'rounded-md bg-[var(--surface-alt)] text-[var(--text-muted)] hover:bg-[var(--border)] hover:text-[var(--text)]',
						style === 'inline' && 'rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]',
						style === 'boxed' && 'rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--text-muted)] hover:text-[var(--text)]',
						style === 'solid' && 'size-7 rounded-sm bg-[var(--text)] text-[var(--bg)] hover:opacity-85'
					]}
				>
					{@render socialIcon(item.label)}
				</a>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet linkColumn(col: FooterColumn, headingStyle: 'muted' | 'bold' | 'upper' | 'serif', showArrows = false)}
	<div class="flex flex-col gap-3.5">
		<h3
			class={[
				'm-0',
				headingStyle === 'muted' && 'text-xs font-medium text-[var(--text-muted)]',
				headingStyle === 'bold' && 'text-[13px] font-semibold text-[var(--text)]',
				headingStyle === 'upper' && 'font-mono text-[10.5px] font-semibold tracking-[0.08em] text-[var(--text-muted)] uppercase',
				headingStyle === 'serif' && 'font-serif text-[15px] font-normal text-[var(--text-muted)]'
			]}
		>
			{col.heading}
		</h3>
		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			{#each col.links as link (link.id)}
				<li>
					<a
						href={previewMode ? undefined : safeHref(link.href)}
						onclick={(e) => {
							if (previewMode) e.preventDefault();
						}}
						target={isExternalHref(link.href) ? '_blank' : undefined}
						rel={isExternalHref(link.href) ? 'noopener noreferrer' : undefined}
						class={[
							'inline-flex items-center gap-1.5 text-[13px] no-underline transition-colors',
							headingStyle === 'muted'
								? 'font-medium text-[var(--text)] hover:text-[var(--accent)]'
								: headingStyle === 'serif'
									? 'font-serif text-[15px] text-[var(--text)] hover:text-[var(--accent)]'
									: 'text-[var(--text-muted)] hover:text-[var(--text)]'
						]}
					>
						<span>{link.label}</span>
						{#if link.badge}
							<span class="rounded border border-[var(--border)] bg-[var(--surface-alt)] px-1.5 py-0.5 font-sans text-[9.5px] font-medium text-[var(--text-muted)]">
								{link.badge}
							</span>
						{/if}
						{#if showArrows && isExternalHref(link.href)}
							<ArrowUpRight size={12} class="opacity-70" aria-hidden="true" />
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	</div>
{/snippet}

{#if variant === 'brand-3col'}
	<div class={['w-full bg-[var(--bg)] text-[var(--text)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto grid w-full max-w-[var(--max-w,1220px)] gap-10 px-5 py-12 sm:py-16 md:grid-cols-12">
			<div class="flex flex-col items-start gap-4 md:col-span-5">
				{@render brandBlock(28)}
				{#if tagline}
					<p class="m-0 max-w-xs text-[13.5px] text-[var(--text-muted)]">{tagline}</p>
				{/if}
				{@render socialRow('soft')}
			</div>
			<div class="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
				{#each defaultColumns.slice(0, 3) as col (col.id)}
					{@render linkColumn(col, 'muted')}
				{/each}
			</div>
		</div>
	</div>

{:else if variant === 'editorial-watermark'}
	<div class={['w-full overflow-hidden bg-[var(--surface)] text-[var(--text)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto w-full max-w-[var(--max-w,1220px)] px-5 pt-12 sm:pt-16">
			<div class="grid grid-cols-2 gap-8 sm:grid-cols-4">
				{#each defaultColumns.slice(0, 4) as col (col.id)}
					{@render linkColumn(col, 'serif', true)}
				{/each}
			</div>

			<div class="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] py-6">
				{@render brandBlock(24)}
				<p class="m-0 font-serif text-sm text-[var(--text-muted)]">{resolvedCopyright}</p>
			</div>
		</div>

		{#if showWatermark}
			<div class="pointer-events-none mx-auto -mb-[0.14em] w-full max-w-[var(--max-w,1220px)] select-none overflow-hidden px-4 text-center" aria-hidden="true">
				<span class="block font-serif text-[clamp(4rem,16vw,13rem)] leading-[0.82] tracking-[-0.03em] text-[var(--text)]/[0.08]">
					{brandName}
				</span>
			</div>
		{/if}
	</div>

{:else if variant === 'sitemap-6col'}
	<div class={['w-full bg-[var(--bg)] text-[var(--text)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto w-full max-w-[var(--max-w,1220px)] px-5 py-12 sm:py-14">
			<div class="flex flex-wrap items-center justify-between gap-4 pb-10">
				{@render brandBlock(28)}
				{#if rightNote}
					<span class="text-xs text-[var(--text-muted)]">{rightNote}</span>
				{/if}
			</div>

			<div class="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-6">
				{#each defaultColumns.slice(0, 6) as col (col.id)}
					{@render linkColumn(col, 'upper')}
				{/each}
			</div>

			<div class="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-6">
				<span class="text-xs text-[var(--text-muted)]">{resolvedCopyright}</span>
				{@render socialRow('inline')}
			</div>
		</div>
	</div>

{:else if variant === 'brand-4col'}
	<div class={['w-full bg-[var(--bg)] text-[var(--text)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto w-full max-w-[var(--max-w,1220px)] px-5 py-12 sm:py-14">
			<div class="grid gap-10 lg:grid-cols-12">
				<div class="flex flex-col items-start gap-4 lg:col-span-4">
					{@render brandBlock(28)}
					{#if tagline}
						<p class="m-0 max-w-xs font-mono text-xs leading-relaxed text-[var(--text-muted)]">{tagline}</p>
					{/if}
					{@render socialRow('inline')}
				</div>
				<div class="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
					{#each defaultColumns.slice(0, 4) as col (col.id)}
						{@render linkColumn(col, 'bold')}
					{/each}
				</div>
			</div>

			<div class="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-6">
				<span class="font-mono text-xs text-[var(--text-muted)]">{resolvedCopyright}</span>
				{#if rightNote}
					<span class="font-mono text-xs text-[var(--text-muted)]">{rightNote}</span>
				{/if}
			</div>
		</div>
	</div>

{:else if variant === 'brand-4col-boxed'}
	<div class={['w-full bg-[var(--bg)] text-[var(--text)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto w-full max-w-[var(--max-w,1220px)] px-5 py-12 sm:py-14">
			<div class="grid gap-10 lg:grid-cols-12">
				<div class="flex flex-col items-start gap-4 lg:col-span-4">
					{@render brandBlock(28)}
					{#if tagline}
						<p class="m-0 max-w-xs text-[13px] leading-relaxed text-[var(--text-muted)]">{tagline}</p>
					{/if}
					{@render socialRow('boxed')}
				</div>
				<div class="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
					{#each defaultColumns.slice(0, 4) as col (col.id)}
						{@render linkColumn(col, 'bold')}
					{/each}
				</div>
			</div>

			<div class="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-6">
				<span class="text-xs text-[var(--text-muted)]">{resolvedCopyright}</span>
				{#if rightNote}
					<span class="text-xs text-[var(--text-muted)]">{rightNote}</span>
				{/if}
			</div>
		</div>
	</div>

{:else if variant === 'minimal-split-grid'}
	<div class={['w-full bg-[var(--surface)] text-[var(--text)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto flex w-full max-w-[var(--max-w,1220px)] flex-col justify-between gap-14 px-5 py-12 sm:py-16">
			<div class="grid gap-10 lg:grid-cols-12">
				<div class="flex flex-col items-start gap-4 lg:col-span-5">
					{@render brandBlock(30)}
					{#if tagline}
						<p class="m-0 max-w-sm text-[13px] text-[var(--text-muted)]">{tagline}</p>
					{/if}
					{@render socialRow('solid')}
				</div>
				<div class="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-7">
					{#each defaultColumns.slice(0, 4) as col (col.id)}
						{@render linkColumn(col, 'upper')}
					{/each}
				</div>
			</div>

			<div class="flex flex-wrap items-center justify-between gap-4">
				<span class="text-xs text-[var(--text-muted)]">{resolvedCopyright}</span>
				{#if rightNote}
					<span class="text-xs text-[var(--text-muted)]">{rightNote}</span>
				{/if}
			</div>
		</div>
	</div>

{:else}
	<!-- Classic default single-row footer -->
	<div class={['w-full bg-[var(--bg)] text-[var(--text-muted)]', showTopBorder && 'border-t border-[var(--border)]']}>
		<div class="mx-auto flex w-full max-w-[var(--max-w,1220px)] flex-wrap items-center justify-between gap-4 px-5 py-7 text-[0.875rem]">
			<span>{resolvedCopyright}{tagline ? ` · ${tagline}` : ''}</span>
			{#if (showSocial && socialItems.length > 0) || flatLinks.length > 0}
				<div class="flex flex-wrap items-center gap-4">
					{#if showSocial}
						{#each socialItems as item (item.label)}
							<a
								href={previewMode ? undefined : safeHref(item.href)}
								onclick={(e) => {
									if (previewMode) e.preventDefault();
								}}
								target={item.external || isExternalHref(item.href) ? '_blank' : undefined}
								rel={item.external || isExternalHref(item.href) ? 'noopener noreferrer' : undefined}
								class="transition-colors hover:text-[var(--text)]"
							>
								{item.label}
							</a>
						{/each}
					{/if}
					{#each flatLinks as item (`${item.label}:${item.href}`)}
						<a
							href={previewMode ? undefined : safeHref(item.href)}
							onclick={(e) => {
								if (previewMode) e.preventDefault();
							}}
							target={isExternalHref(item.href) ? '_blank' : undefined}
							rel={isExternalHref(item.href) ? 'noopener noreferrer' : undefined}
							class="transition-colors hover:text-[var(--text)]"
						>
							{item.label}
						</a>
					{/each}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.sfb-logo-dark {
		display: none;
	}
	:global([data-theme="dark"]) .sfb-logo-light {
		display: none;
	}
	:global([data-theme="dark"]) .sfb-logo-dark {
		display: block;
	}
</style>
