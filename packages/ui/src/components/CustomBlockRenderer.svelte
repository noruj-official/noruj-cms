<script lang="ts">
	import {
		ArrowRight,
		ArrowUpRight,
		BookOpen,
		Check,
		Code2,
		Compass,
		Cpu,
		Globe,
		Layers,
		Moon,
		Play,
		Rocket,
		Search,
		Shield,
		Sparkles,
		Star,
		Sun,
		Zap
	} from '@lucide/svelte';
	import BrandMark from './BrandMark.svelte';
	import type {
		CustomNode,
		CustomNodeStyle,
		CustomSiteDataContext
	} from '../custom-blocks.js';
	import { parseIsoDuration } from '../youtube.js';

	interface Props {
		nodes: CustomNode[];
		siteData?: CustomSiteDataContext;
		previewMode?: boolean;
	}

	let { nodes, siteData = {}, previewMode = false }: Props = $props();

	const spaceMap: Record<string, string> = {
		none: '0',
		xs: '0.35rem',
		sm: '0.75rem',
		md: '1.25rem',
		lg: '2rem',
		xl: '3.25rem'
	};

	const maxWidthMap: Record<string, string> = {
		none: 'none',
		sm: '640px',
		md: '768px',
		lg: '1024px',
		xl: '1200px',
		'2xl': '1400px',
		full: '100%'
	};

	const fontSizeMap: Record<string, string> = {
		xs: '0.78rem',
		sm: '0.88rem',
		base: '1rem',
		lg: '1.12rem',
		xl: '1.35rem',
		'2xl': '1.75rem',
		'3xl': '2.25rem',
		'4xl': 'clamp(2.2rem, 4.5vw, 3.25rem)',
		display: 'clamp(2.6rem, 5.5vw, 4.25rem)'
	};

	const fontWeightMap: Record<string, string> = {
		normal: '400',
		medium: '500',
		semibold: '600',
		bold: '700'
	};

	const alignMap: Record<string, string> = {
		start: 'flex-start',
		center: 'center',
		end: 'flex-end',
		stretch: 'stretch'
	};

	const justifyMap: Record<string, string> = {
		start: 'flex-start',
		center: 'center',
		end: 'flex-end',
		between: 'space-between',
		around: 'space-around'
	};

	const radiusMap: Record<string, string> = {
		none: '0',
		sm: '0.375rem',
		md: '0.75rem',
		lg: '1.125rem',
		full: '9999px'
	};

	function nodeClasses(style: CustomNodeStyle | undefined, extra: string[] = []): string[] {
		const cls = [...extra];
		if (!style) return cls;
		if (style.surface === 'default') cls.push('cb-surface-default');
		else if (style.surface === 'muted') cls.push('cb-surface-muted');
		else if (style.surface === 'elevated') cls.push('cb-surface-elevated');
		else if (style.surface === 'accent') cls.push('cb-surface-accent');
		else if (style.surface === 'outline') cls.push('cb-surface-outline');
		if (style.border) cls.push('cb-border');
		if (style.hideOnMobile) cls.push('cb-hide-mobile');
		if (style.hideOnDesktop) cls.push('cb-hide-desktop');
		if (style.sticky) cls.push('cb-sticky');
		if (style.fullWidth) cls.push('cb-full-width');
		if (style.grow) cls.push('cb-grow');
		if (style.fontFamily === 'serif') cls.push('cb-font-serif');
		else if (style.fontFamily === 'mono') cls.push('cb-font-mono');
		if (style.color === 'muted') cls.push('cb-color-muted');
		else if (style.color === 'accent') cls.push('cb-color-accent');
		else if (style.color === 'inverse') cls.push('cb-color-inverse');
		return cls;
	}

	function nodeStyle(style: CustomNodeStyle | undefined): string {
		if (!style) return '';
		const parts: string[] = [];
		if (style.gap && spaceMap[style.gap]) parts.push(`gap:${spaceMap[style.gap]}`);
		if (style.padding && spaceMap[style.padding]) parts.push(`padding:${spaceMap[style.padding]}`);
		if (style.paddingX && spaceMap[style.paddingX]) {
			parts.push(`padding-left:${spaceMap[style.paddingX]}`, `padding-right:${spaceMap[style.paddingX]}`);
		}
		if (style.paddingY && spaceMap[style.paddingY]) {
			parts.push(`padding-top:${spaceMap[style.paddingY]}`, `padding-bottom:${spaceMap[style.paddingY]}`);
		}
		if (style.radius && radiusMap[style.radius]) parts.push(`border-radius:${radiusMap[style.radius]}`);
		if (style.maxWidth && maxWidthMap[style.maxWidth]) {
			parts.push(`max-width:${maxWidthMap[style.maxWidth]}`);
			if (style.maxWidth !== 'full' && style.maxWidth !== 'none') parts.push('margin-inline:auto', 'width:100%');
		}
		if (style.align && alignMap[style.align]) parts.push(`align-items:${alignMap[style.align]}`);
		if (style.justify && justifyMap[style.justify]) parts.push(`justify-content:${justifyMap[style.justify]}`);
		if (style.textAlign) parts.push(`text-align:${style.textAlign}`);
		if (style.fontSize && fontSizeMap[style.fontSize]) parts.push(`font-size:${fontSizeMap[style.fontSize]}`);
		if (style.fontWeight && fontWeightMap[style.fontWeight]) parts.push(`font-weight:${fontWeightMap[style.fontWeight]}`);
		if (style.aspect && style.aspect !== 'auto') parts.push(`aspect-ratio:${style.aspect}`);
		if (style.fit) parts.push(`object-fit:${style.fit}`);
		if (style.columns) parts.push(`--cb-cols:${style.columns}`);
		return parts.join(';');
	}

	function isExternal(href: string | undefined): boolean {
		return Boolean(href && /^https?:\/\//i.test(href));
	}

	function formatDuration(iso: string): string {
		const total = parseIsoDuration(iso);
		if (!total) return '';
		const h = Math.floor(total / 3600);
		const m = Math.floor((total % 3600) / 60);
		const s = total % 60;
		if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	function formatCompact(value: number): string {
		if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
		if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
		return value.toLocaleString('en-IN');
	}

	function formatDate(raw: string | number | Date | null | undefined): string {
		if (!raw) return '';
		const ts = raw instanceof Date ? raw.getTime() : typeof raw === 'number' ? raw : Date.parse(raw);
		if (!ts || Number.isNaN(ts)) return '';
		return new Date(ts).toLocaleDateString('en-IN', { year: 'numeric', month: 'short' });
	}

	function handleToggleTheme() {
		if (siteData.onToggleTheme) {
			siteData.onToggleTheme();
			return;
		}
		if (typeof document === 'undefined') return;
		const root = document.documentElement;
		const isDark = root.dataset.themeMode === 'dark' || root.dataset.theme === 'dark';
		const next = isDark ? 'light' : 'dark';
		root.dataset.theme = next;
		root.dataset.themeMode = next;
		try {
			localStorage.setItem('noruj-cms-theme', next);
		} catch {}
	}

	function iconComponent(name: string | undefined) {
		switch (name) {
			case 'zap': return Zap;
			case 'shield': return Shield;
			case 'layers': return Layers;
			case 'compass': return Compass;
			case 'cpu': return Cpu;
			case 'globe': return Globe;
			case 'book': return BookOpen;
			case 'rocket': return Rocket;
			case 'star': return Star;
			case 'check': return Check;
			case 'code': return Code2;
			case 'play': return Play;
			case 'search': return Search;
			case 'arrow-right': return ArrowRight;
			case 'arrow-up-right': return ArrowUpRight;
			default: return Sparkles;
		}
	}

	function resolveFeedVideos(node: CustomNode) {
		const p = node.props ?? {};
		const source = p.source ?? 'videos';
		const limit = p.limit ?? 6;
		const sort = p.sort ?? 'latest';
		const pool =
			source === 'shorts'
				? [...(siteData.shorts ?? [])]
				: source === 'all'
					? [...(siteData.videos ?? []), ...(siteData.shorts ?? [])]
					: [...(siteData.videos ?? [])];
		pool.sort((a, b) =>
			sort === 'popular'
				? b.viewCount - a.viewCount
				: (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)
		);
		return pool.slice(0, limit);
	}

	function resolveFeedEntries(node: CustomNode) {
		const p = node.props ?? {};
		const limit = p.limit ?? 6;
		let pool = [...(siteData.entries ?? [])];
		if (p.route) pool = pool.filter((e) => (e.route ?? '').toLowerCase() === p.route!.toLowerCase());
		if (p.category) pool = pool.filter((e) => (e.category ?? '').toLowerCase() === p.category!.toLowerCase());
		if (p.featuredOnly) pool = pool.filter((e) => e.featured);
		return pool.slice(0, limit);
	}

	function entryHref(entry: { href?: string; route?: string; slug: string }): string {
		if (entry.href) return entry.href;
		const base = entry.route ? `/${entry.route.replace(/^\/+|\/+$/g, '')}` : '/lab';
		return `${base}/${entry.slug}`;
	}

	function isActiveLink(href: string): boolean {
		const current = siteData.currentPath ?? '';
		if (!current) return false;
		return current === href || (href !== '/' && current.startsWith(href));
	}
</script>

{#snippet renderChildren(children: CustomNode[] | undefined)}
	{#if children && children.length > 0}
		{#each children as child (child.id)}
			{@render renderNode(child)}
		{/each}
	{/if}
{/snippet}

{#snippet renderNode(node: CustomNode)}
	{const p = $derived(node.props ?? {})}
	{const s = $derived(node.style)}
	{const cls = $derived(nodeClasses(s))}
	{const st = $derived(nodeStyle(s))}

	{#if node.type === 'section'}
		<section id={p.id} aria-label={p.ariaLabel} class={['cb-section', ...cls]} style={st}>
			{@render renderChildren(node.children)}
		</section>
	{:else if node.type === 'stack'}
		{const dir = $derived(s?.direction === 'row' ? 'cb-row' : 'cb-col')}
		<div id={p.id} class={['cb-stack', dir, s?.wrap && 'cb-wrap', ...cls]} style={st} role={p.tag === 'nav' ? 'navigation' : undefined} aria-label={p.ariaLabel}>
			{@render renderChildren(node.children)}
		</div>
	{:else if node.type === 'grid'}
		<div id={p.id} class={['cb-grid', ...cls]} style={st}>
			{@render renderChildren(node.children)}
		</div>
	{:else if node.type === 'card'}
		{#if p.href && !previewMode}
			<a id={p.id} href={p.href} target={isExternal(p.href) ? '_blank' : undefined} rel={isExternal(p.href) ? 'noopener noreferrer' : undefined} class={['cb-card cb-card-link', ...cls]} style={st}>
				{@render renderChildren(node.children)}
			</a>
		{:else}
			<div id={p.id} class={['cb-card', ...cls]} style={st}>
				{@render renderChildren(node.children)}
			</div>
		{/if}
	{:else if node.type === 'divider'}
		<hr class={['cb-divider', ...cls]} style={st} />
	{:else if node.type === 'spacer'}
		<div class={['cb-spacer', ...cls]} style={st || 'height:2rem'} aria-hidden="true"></div>
	{:else if node.type === 'eyebrow'}
		<p class={['cb-eyebrow', ...cls]} style={st}>{p.text ?? ''}</p>
	{:else if node.type === 'badge'}
		<span class={['cb-badge', ...cls]} style={st}>{p.text ?? ''}</span>
	{:else if node.type === 'heading'}
		{const lvl = $derived(p.level ?? 2)}
		{#if lvl === 1}
			<h1 id={p.id} class={['cb-heading', ...cls]} style={st}>{p.text ?? ''}</h1>
		{:else if lvl === 3}
			<h3 id={p.id} class={['cb-heading', ...cls]} style={st}>{p.text ?? ''}</h3>
		{:else if lvl === 4}
			<h4 id={p.id} class={['cb-heading', ...cls]} style={st}>{p.text ?? ''}</h4>
		{:else}
			<h2 id={p.id} class={['cb-heading', ...cls]} style={st}>{p.text ?? ''}</h2>
		{/if}
	{:else if node.type === 'text'}
		<p id={p.id} class={['cb-text', ...cls]} style={st}>{p.text ?? ''}</p>
	{:else if node.type === 'quote'}
		<blockquote class={['cb-quote', ...cls]} style={st}>
			<p class="cb-quote-text">{p.text ?? ''}</p>
			{#if p.attribution}
				<footer class="cb-quote-attr">— {p.attribution}</footer>
			{/if}
		</blockquote>
	{:else if node.type === 'list'}
		{#if p.ordered}
			<ol class={['cb-list', ...cls]} style={st}>
				{#each p.items ?? [] as item, i (`${node.id}_${i}`)}
					<li>{item}</li>
				{/each}
			</ol>
		{:else}
			<ul class={['cb-list', ...cls]} style={st}>
				{#each p.items ?? [] as item, i (`${node.id}_${i}`)}
					<li>{item}</li>
				{/each}
			</ul>
		{/if}
	{:else if node.type === 'button'}
		{const v = $derived(p.variant ?? 'primary')}
		{const href = $derived(p.href || '#')}
		<a
			href={previewMode ? undefined : href}
			target={!previewMode && (p.target === '_blank' || isExternal(href)) ? '_blank' : undefined}
			rel={!previewMode && (p.target === '_blank' || isExternal(href)) ? 'noopener noreferrer' : undefined}
			class={['cb-btn', `cb-btn-${v}`, ...cls]}
			style={st}
		>
			{p.text ?? 'Action'}
			{#if isExternal(href)}
				<ArrowUpRight size={15} aria-hidden="true" />
			{/if}
		</a>
	{:else if node.type === 'link'}
		{const href = $derived(p.href || '#')}
		<a
			href={previewMode ? undefined : href}
			target={!previewMode && (p.target === '_blank' || isExternal(href)) ? '_blank' : undefined}
			rel={!previewMode && (p.target === '_blank' || isExternal(href)) ? 'noopener noreferrer' : undefined}
			class={['cb-link', ...cls]}
			style={st}
		>
			{p.text ?? href}
		</a>
	{:else if node.type === 'icon'}
		{const Icon = $derived(iconComponent(p.icon))}
		<span class={['cb-icon', ...cls]} style={st} aria-hidden="true">
			<Icon size={p.iconSize ?? 20} />
		</span>
	{:else if node.type === 'image'}
		<figure class={['cb-figure', ...cls]}>
			{#if p.src}
				<img src={p.src} alt={p.alt ?? ''} class="cb-img" style={st} loading="lazy" />
			{:else}
				<div class="cb-img-placeholder" style={st}>Image placeholder</div>
			{/if}
			{#if p.caption}
				<figcaption class="cb-caption">{p.caption}</figcaption>
			{/if}
		</figure>
	{:else if node.type === 'embed'}
		{#if p.youtubeId}
			<div class={['cb-embed', ...cls]} style={st}>
				<iframe
					src={`https://www.youtube-nocookie.com/embed/${p.youtubeId}`}
					title={p.title ?? 'Embedded video'}
					loading="lazy"
					allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
					allowfullscreen
				></iframe>
			</div>
		{:else}
			<div class="cb-img-placeholder" style={st}>Set a YouTube URL or ID</div>
		{/if}
	{:else if node.type === 'brand'}
		{const b = $derived(siteData.brand)}
		{const name = $derived(b?.name || 'Site')}
		{const showLogo = $derived(p.showLogo !== false)}
		{const showName = $derived(p.showName !== false)}
		<a href={previewMode ? undefined : '/'} class={['cb-brand', ...cls]} style={st} aria-label={name}>
			{#if showLogo}
				{#if b?.logoUrl && (b.logoMode === 'image' || b.logoMode === 'both')}
					<img src={b.logoUrl} alt={b.logoAlt || name} class="cb-brand-logo" />
				{:else}
					<BrandMark size={32} variant={b?.logoVariant === 'f' ? 'f' : 'n'} tone={b?.logoTone === 'dark' ? 'dark' : 'accent'} />
				{/if}
			{/if}
			{#if showName}
				<span>{name}</span>
			{/if}
		</a>
	{:else if node.type === 'nav'}
		{const links = $derived(p.links?.length ? p.links : (p.useSiteNav !== false ? (siteData.navLinks ?? []) : []))}
		{const isCol = $derived(p.orientation === 'col')}
		<nav aria-label={p.ariaLabel ?? 'Navigation'} class={['cb-nav', isCol ? 'cb-nav-col' : 'cb-nav-row', ...cls]} style={st}>
			{#each links as item (`${item.label}:${item.href}`)}
				<a
					href={previewMode ? undefined : item.href}
					class="cb-nav-link"
					aria-current={isActiveLink(item.href) ? 'page' : undefined}
				>
					{item.label}
				</a>
			{/each}
		</nav>
	{:else if node.type === 'theme_toggle'}
		<button type="button" class={['cb-icon-btn', ...cls]} style={st} onclick={handleToggleTheme} aria-label="Switch light or dark theme">
			<Moon size={18} class="cb-moon" />
			<Sun size={18} class="cb-sun" />
		</button>
	{:else if node.type === 'search_link'}
		<a href={previewMode ? undefined : '/search'} class={['cb-icon-btn', ...cls]} style={st} aria-label="Search">
			<Search size={18} />
		</a>
	{:else if node.type === 'social_links'}
		{const socials = $derived(siteData.socialItems ?? [])}
		{const isCol = $derived(p.orientation === 'col')}
		<div class={['cb-socials', isCol ? 'cb-socials-col' : 'cb-socials-row', ...cls]} style={st}>
			{#each socials as item (`${item.label}:${item.href}`)}
				<a
					href={previewMode ? undefined : item.href}
					target={!previewMode && item.external ? '_blank' : undefined}
					rel={!previewMode && item.external ? 'noopener noreferrer' : undefined}
					class="cb-social-link"
				>
					{item.label}
				</a>
			{/each}
		</div>
	{:else if node.type === 'videos_feed'}
		{const items = $derived(resolveFeedVideos(node))}
		{const cols = $derived(p.columns ?? 3)}
		<div class={['cb-feed', ...cls]} style={st}>
			{#if p.showStats && siteData.videoStats}
				<div class="cb-video-stats">
					<span><strong>{formatCompact(siteData.videoStats.videoCount)}</strong> videos</span>
					<span><strong>{formatCompact(siteData.videoStats.viewCount)}</strong> views</span>
					{#if !siteData.videoStats.hiddenSubscriberCount}
						<span><strong>{formatCompact(siteData.videoStats.subscriberCount)}</strong> subscribers</span>
					{/if}
				</div>
			{/if}
			{#if items.length > 0}
				<div class="cb-grid" style={`--cb-cols:${cols};gap:1.1rem`}>
					{#each items as video (video.id)}
						<a
							href={previewMode ? undefined : `https://www.youtube.com/watch?v=${video.id}`}
							target={!previewMode ? '_blank' : undefined}
							rel={!previewMode ? 'noopener noreferrer' : undefined}
							class="cb-video-card"
						>
							<div class="cb-video-thumb">
								{#if video.thumbnailUrl}
									<img src={video.thumbnailUrl} alt={video.title} loading="lazy" />
								{/if}
								{#if video.duration}
									<span class="cb-video-duration">{formatDuration(video.duration)}</span>
								{/if}
							</div>
							<div class="cb-video-meta">
								<h3 class="cb-video-title">{video.title}</h3>
								<p class="cb-video-sub">
									{#if video.viewCount}{formatCompact(video.viewCount)} views{/if}
									{#if video.publishedAt} · {formatDate(video.publishedAt)}{/if}
								</p>
							</div>
						</a>
					{/each}
				</div>
			{:else if previewMode}
				<div class="cb-feed-empty">Live YouTube videos feed ({p.source ?? 'videos'}, limit {p.limit ?? 6}). Populates automatically on the public site.</div>
			{:else}
				<div class="cb-feed-empty">{p.emptyText || 'No videos available right now.'}</div>
			{/if}
		</div>
	{:else if node.type === 'entries_feed'}
		{const items = $derived(resolveFeedEntries(node))}
		{const cols = $derived(p.columns ?? 3)}
		{const layout = $derived(p.layout ?? 'grid')}
		<div class={['cb-feed', ...cls]} style={st}>
			{#if items.length > 0}
				<div class={layout === 'grid' ? 'cb-grid' : 'cb-stack cb-col'} style={layout === 'grid' ? `--cb-cols:${cols};gap:1rem` : 'gap:0.75rem'}>
					{#each items as entry (entry.slug)}
						<a href={previewMode ? undefined : entryHref(entry)} class={['cb-entry-card', layout === 'list' && 'cb-entry-list']}>
							<div class="cb-entry-meta">
								{#if p.showCategory !== false && entry.category}
									<span class="cb-badge cb-color-accent">{entry.category}</span>
								{/if}
								{#if p.showDate !== false && entry.publishedAt}
									<span class="cb-entry-date">{formatDate(entry.publishedAt)}</span>
								{/if}
							</div>
							<h3 class="cb-entry-title">{entry.title}</h3>
							{#if p.showSummary !== false && entry.summary}
								<p class="cb-entry-summary">{entry.summary}</p>
							{/if}
						</a>
					{/each}
				</div>
			{:else if previewMode}
				<div class="cb-feed-empty">Live blog / entries feed (limit {p.limit ?? 6}{p.route ? `, route: ${p.route}` : ''}). Populates automatically on the public site.</div>
			{:else}
				<div class="cb-feed-empty">{p.emptyText || 'No published posts yet.'}</div>
			{/if}
		</div>
	{/if}
{/snippet}

<div class="cb-root">
	{#each nodes as node (node.id)}
		{@render renderNode(node)}
	{/each}
</div>

<style>
	.cb-root {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 100%;
	}
	.cb-section { width: 100%; display: flex; flex-direction: column; gap: 1rem; }
	.cb-stack { display: flex; }
	.cb-col { flex-direction: column; }
	.cb-row { flex-direction: row; }
	.cb-wrap { flex-wrap: wrap; }
	.cb-grid {
		display: grid;
		grid-template-columns: repeat(var(--cb-cols, 3), minmax(0, 1fr));
		gap: 1rem;
		width: 100%;
	}
	@media (max-width: 900px) {
		.cb-grid { grid-template-columns: repeat(min(var(--cb-cols, 2), 2), minmax(0, 1fr)); }
	}
	@media (max-width: 640px) {
		.cb-grid { grid-template-columns: minmax(0, 1fr); }
	}
	.cb-card { display: flex; flex-direction: column; gap: 0.65rem; min-width: 0; }
	.cb-card-link { text-decoration: none; color: inherit; transition: border-color 150ms, transform 150ms; }
	.cb-card-link:hover { transform: translateY(-2px); border-color: var(--accent, var(--border)); }
	.cb-surface-default { background: var(--surface); }
	.cb-surface-muted { background: var(--surface-alt); }
	.cb-surface-elevated { background: var(--surface); box-shadow: 0 12px 32px -12px color-mix(in srgb, var(--text) 16%, transparent); }
	.cb-surface-accent { background: var(--accent); color: var(--accent-ink, #fff); }
	.cb-surface-outline { background: transparent; border: 1px solid var(--border); }
	.cb-border { border: 1px solid var(--border); }
	.cb-sticky { position: sticky; top: 0; z-index: 20; }
	.cb-full-width { width: 100%; }
	.cb-grow { flex: 1 1 0%; }
	.cb-font-serif { font-family: var(--font-serif, "Instrument Serif", Georgia, serif); }
	.cb-font-mono { font-family: var(--font-mono, "JetBrains Mono", monospace); }
	.cb-color-muted { color: var(--text-muted); }
	.cb-color-accent { color: var(--accent); }
	.cb-color-inverse { color: var(--accent-ink, #fff); }
	.cb-hide-mobile { display: inherit; }
	.cb-hide-desktop { display: none; }
	@media (max-width: 640px) {
		.cb-hide-mobile { display: none; }
		.cb-hide-desktop { display: inherit; }
	}
	.cb-divider { border: 0; border-top: 1px solid var(--border); margin: 0.5rem 0; width: 100%; }
	.cb-eyebrow {
		margin: 0;
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--accent);
	}
	.cb-badge {
		display: inline-flex;
		align-items: center;
		width: fit-content;
		border-radius: 9999px;
		border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--border));
		background: color-mix(in srgb, var(--accent) 10%, transparent);
		padding: 0.2rem 0.65rem;
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.04em;
	}
	.cb-heading { margin: 0; line-height: 1.1; letter-spacing: -0.025em; }
	.cb-text { margin: 0; line-height: 1.65; }
	.cb-quote { margin: 0; border-left: 3px solid var(--accent); padding: 0.5rem 1.25rem; }
	.cb-quote-text { margin: 0; font-family: var(--font-serif, "Instrument Serif", Georgia, serif); font-size: 1.5rem; line-height: 1.35; }
	.cb-quote-attr { margin-top: 0.5rem; font-size: 0.85rem; color: var(--text-muted); }
	.cb-list { margin: 0; padding-left: 1.25rem; line-height: 1.7; }
	.cb-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		border-radius: 9999px;
		padding: 0.6rem 1.2rem;
		font-size: 0.9rem;
		font-weight: 600;
		text-decoration: none;
		width: fit-content;
		transition: transform 140ms, background-color 140ms, border-color 140ms;
	}
	.cb-btn:hover { transform: translateY(-1px); }
	.cb-btn-primary { background: var(--accent); color: var(--accent-ink, #fff); }
	.cb-btn-secondary { background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); }
	.cb-btn-outline { background: transparent; color: var(--text); border: 1px solid var(--border); }
	.cb-btn-ghost { background: transparent; color: var(--text-muted); }
	.cb-btn-ghost:hover { color: var(--text); background: var(--surface-alt); }
	.cb-link { color: var(--accent); text-decoration: underline; text-underline-offset: 4px; }
	.cb-icon { display: inline-flex; align-items: center; justify-content: center; width: fit-content; }
	.cb-figure { margin: 0; display: flex; flex-direction: column; gap: 0.45rem; }
	.cb-img { width: 100%; display: block; border-radius: 0.75rem; object-fit: cover; }
	.cb-img-placeholder {
		display: grid;
		place-items: center;
		min-height: 160px;
		border-radius: 0.75rem;
		border: 1px dashed var(--border);
		background: var(--surface-alt);
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.cb-caption { font-size: 0.8rem; color: var(--text-muted); }
	.cb-embed { position: relative; aspect-ratio: 16 / 9; width: 100%; overflow: hidden; border-radius: 0.85rem; border: 1px solid var(--border); background: #000; }
	.cb-embed iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
	.cb-brand { display: inline-flex; align-items: center; gap: 0.6rem; text-decoration: none; color: inherit; font-weight: 700; font-size: 1.15rem; }
	.cb-brand-logo { height: 2rem; width: auto; max-width: 150px; object-fit: contain; }
	.cb-nav { display: flex; gap: 0.35rem; }
	.cb-nav-row { flex-direction: row; flex-wrap: wrap; align-items: center; }
	.cb-nav-col { flex-direction: column; align-items: flex-start; gap: 0.4rem; }
	.cb-nav-link {
		padding: 0.4rem 0.75rem;
		border-radius: 9999px;
		font-size: 0.9rem;
		font-weight: 500;
		color: var(--text-muted);
		text-decoration: none;
		transition: color 140ms, background-color 140ms;
	}
	.cb-nav-link:hover, .cb-nav-link[aria-current="page"] { color: var(--text); background: var(--surface-alt); }
	.cb-icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 9999px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		text-decoration: none;
	}
	.cb-icon-btn:hover { color: var(--text); background: var(--surface-alt); border-color: var(--border); }
	:global(.cb-sun) { display: none; }
	:global([data-theme="dark"] .cb-moon) { display: none; }
	:global([data-theme="dark"] .cb-sun) { display: block; }
	.cb-socials { display: flex; gap: 0.75rem; }
	.cb-socials-row { flex-direction: row; flex-wrap: wrap; }
	.cb-socials-col { flex-direction: column; gap: 0.4rem; }
	.cb-social-link { font-size: 0.88rem; color: var(--text-muted); text-decoration: none; }
	.cb-social-link:hover { color: var(--text); }
	.cb-feed { display: flex; flex-direction: column; gap: 0.9rem; width: 100%; }
	.cb-video-stats { display: flex; flex-wrap: wrap; gap: 1rem; font-size: 0.84rem; color: var(--text-muted); }
	.cb-video-stats strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.cb-video-card {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border-radius: 0.95rem;
		border: 1px solid var(--border);
		background: var(--surface);
		text-decoration: none;
		color: inherit;
		transition: transform 150ms, border-color 150ms;
	}
	.cb-video-card:hover { transform: translateY(-2px); border-color: var(--accent); }
	.cb-video-thumb { position: relative; aspect-ratio: 16 / 9; background: var(--surface-alt); overflow: hidden; }
	.cb-video-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
	.cb-video-duration {
		position: absolute;
		right: 0.5rem;
		bottom: 0.5rem;
		border-radius: 0.35rem;
		background: rgba(0, 0, 0, 0.78);
		color: #fff;
		padding: 0.1rem 0.4rem;
		font-size: 0.72rem;
		font-variant-numeric: tabular-nums;
	}
	.cb-video-meta { padding: 0.85rem; display: flex; flex-direction: column; gap: 0.25rem; }
	.cb-video-title { margin: 0; font-size: 0.95rem; line-height: 1.35; }
	.cb-video-sub { margin: 0; font-size: 0.78rem; color: var(--text-muted); }
	.cb-entry-card {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		border-radius: 0.95rem;
		border: 1px solid var(--border);
		background: var(--surface);
		padding: 1.1rem;
		text-decoration: none;
		color: inherit;
		transition: transform 150ms, border-color 150ms;
	}
	.cb-entry-card:hover { transform: translateY(-2px); border-color: var(--accent); }
	.cb-entry-list { flex-direction: column; }
	.cb-entry-meta { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
	.cb-entry-date { font-size: 0.76rem; color: var(--text-muted); }
	.cb-entry-title { margin: 0; font-size: 1.05rem; line-height: 1.3; }
	.cb-entry-summary { margin: 0; font-size: 0.86rem; color: var(--text-muted); line-height: 1.5; }
	.cb-feed-empty {
		border-radius: 0.85rem;
		border: 1px dashed var(--border);
		background: var(--surface-alt);
		padding: 1.25rem;
		text-align: center;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
</style>
