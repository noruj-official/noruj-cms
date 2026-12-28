<script lang="ts">
	import ArrowRight from "@lucide/svelte/icons/arrow-right";
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import EntryCard from "#lib/components/EntryCard.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { motionStagger } from "#lib/client/motion";
	import { getCategoryIcon } from "#lib/shared/category-icons";
	import { SITE, SOCIAL, START_HERE, YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";
	import { formatDuration } from "#lib/shared/youtube";
	import { buildFaqJsonLd } from "#ui/blocks.js";
	import PageBlocks from "#ui/components/PageBlocks.svelte";

	type HomeSiteContent = {
		brand?: {
			name?: string;
			tagline?: string;
			logoAlt?: string;
			ogImageUrl?: string;
		};
		seo?: {
			title?: string;
			description?: string;
			author?: string;
			siteUrl?: string;
		};
		social?: {
			github?: string;
			linkedin?: string;
			youtube?: string;
			x?: string;
			website?: string;
		};
		home?: {
			eyebrow?: string;
			headline?: string;
			subtitle?: string;
			primaryCtaLabel?: string;
			primaryCtaHref?: string;
			secondaryCtaLabel?: string;
			secondaryCtaHref?: string;
			startHereTitle?: string;
			startHereHref?: string;
			startHereNote?: string;
			featuredHeading?: string;
			latestHeading?: string;
			videosHeading?: string;
		};
	};

	let { data } = $props();

	const siteContent = $derived((data as { siteContent?: HomeSiteContent }).siteContent);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const seoTitle = $derived(siteContent?.seo?.title?.trim() || SITE.title);
	const seoDescription = $derived(siteContent?.seo?.description?.trim() || SITE.description);
	const seoAuthor = $derived(siteContent?.seo?.author?.trim() || SITE.author);
	const siteUrl = $derived((siteContent?.seo?.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));
	const portraitUrl = $derived(siteContent?.brand?.ogImageUrl?.trim() || "");
	const portraitAlt = $derived(siteContent?.brand?.logoAlt?.trim() || seoAuthor);

	const categories = $derived(data.categories);
	const categoryLabels = $derived(data.categoryLabels);
	const categoryShortMap = $derived(
		Object.fromEntries(categories.map((c) => [c.id, c.short])),
	);

	const ytEnabled = $derived(data.youtube?.enabled !== false);
	const ytRouteSlug = $derived(data.youtube?.routeSlug || "videos");
	const ytHandle = $derived(data.youtubeHandle || YOUTUBE_CHANNEL_HANDLE);
	const ytUrl = $derived(siteContent?.social?.youtube?.trim() || data.youtubeUrl || "");
	const githubUrl = $derived(siteContent?.social?.github?.trim() || "");
	const linkedinUrl = $derived(siteContent?.social?.linkedin?.trim() || "");

	const homeEyebrow = $derived(siteContent?.home?.eyebrow?.trim() || "Independent technology lab");
	const homeHeadline = $derived(siteContent?.home?.headline?.trim() || "");
	const homeSubtitle = $derived(
		siteContent?.home?.subtitle?.trim() || seoDescription,
	);
	const primaryCtaLabel = $derived(siteContent?.home?.primaryCtaLabel?.trim() || "Explore the lab");
	const primaryCtaHref = $derived(siteContent?.home?.primaryCtaHref?.trim() || "/lab");
	const secondaryCtaLabel = $derived(siteContent?.home?.secondaryCtaLabel?.trim() || "Watch on YouTube");
	const secondaryCtaHref = $derived(siteContent?.home?.secondaryCtaHref?.trim() || ytUrl);
	const startHereTitle = $derived(siteContent?.home?.startHereTitle?.trim() || START_HERE.title);
	const startHereHref = $derived(siteContent?.home?.startHereHref?.trim() || START_HERE.href);
	const startHereNote = $derived(siteContent?.home?.startHereNote?.trim() || START_HERE.note);
	const featuredHeading = $derived(siteContent?.home?.featuredHeading?.trim() || "Featured");
	const latestHeading = $derived(siteContent?.home?.latestHeading?.trim() || "From the lab");
	const videosHeading = $derived(siteContent?.home?.videosHeading?.trim() || `Latest from ${ytHandle}`);

	const featuredEntries = $derived(data.latest.filter((entry) => entry.featured));
	const latestEntries = $derived(
		featuredEntries.length > 0 ? data.latest.filter((entry) => !entry.featured) : data.latest,
	);

	function isExternalHref(href: string): boolean {
		return /^https?:\/\//i.test(href);
	}

	const sameAs = $derived(
		[githubUrl, linkedinUrl, ytUrl, siteContent?.social?.x?.trim(), siteContent?.social?.website?.trim()].filter(
			(url): url is string => Boolean(url),
		),
	);

	const schema = $derived([
		{
			"@context": "https://schema.org",
			"@type": "WebSite",
			name: brandName,
			url: siteUrl,
			description: seoDescription,
			inLanguage: "en-IN",
			publisher: {
				"@type": "Person",
				name: seoAuthor,
				url: `${siteUrl}/about`,
			},
		},
		{
			"@context": "https://schema.org",
			"@type": "Person",
			name: seoAuthor,
			url: `${siteUrl}/about`,
			...(portraitUrl ? { image: portraitUrl.startsWith("http") ? portraitUrl : `${siteUrl}${portraitUrl}` } : {}),
			sameAs,
		},
	]);

	const hasBuilderHome = $derived(
		Boolean(data.homePage && data.homePage.blocks.some((b) => !b.hidden)),
	);
	const builderHomeTitle = $derived(
		data.homePage ? data.homePage.seo.title || data.homePage.title : "",
	);
	const builderHomeDescription = $derived(
		data.homePage ? data.homePage.seo.description || data.homePage.description : "",
	);
	const builderHomeSchema = $derived.by(() => {
		if (!data.homePage) return undefined;
		const pageSchema: Record<string, unknown> = {
			"@context": "https://schema.org",
			"@type": data.homePage.seo.schemaType || "WebPage",
			name: builderHomeTitle,
			description: builderHomeDescription,
			url: siteUrl,
		};
		const faqSchema = buildFaqJsonLd(data.homePage.blocks);
		return faqSchema ? [pageSchema, faqSchema] : pageSchema;
	});
</script>

{#if data.homePage}
	<Seo
		title={builderHomeTitle}
		description={builderHomeDescription}
		author={seoAuthor}
		canonical={data.homePage.seo.canonical || undefined}
		image={data.homePage.seo.ogImageUrl || undefined}
		noindex={data.homePage.seo.noindex}
		schema={builderHomeSchema}
	/>
	{#if hasBuilderHome}
		<PageBlocks
			blocks={data.homePage.blocks}
			siteData={{
				brand: data.siteContent?.brand,
				navLinks: data.navLinks,
				youtubeUrl: data.youtubeUrl,
				entries: data.latest,
				videos: data.videoCatalog?.videos ?? [],
				shorts: data.videoCatalog?.shorts ?? [],
				playlists: data.videoCatalog?.playlists ?? [],
				videoStats: data.videoCatalog?.stats ?? null,
			}}
		/>
	{:else}
		<section style="max-width: 42rem; margin: 0 auto; padding: 6rem 1.5rem; text-align: center;">
			<p style="color: var(--text-muted); font-size: 0.9rem;">{data.previewPage ? "No visible sections. Add a block or check device visibility." : "This page is being prepared."}</p>
		</section>
	{/if}
{:else}
<Seo title={seoTitle} description={seoDescription} author={seoAuthor} {schema} />

<section class="hero">
	<div class="intro">
		<p class="eyebrow">{homeEyebrow}</p>
		{#if homeHeadline}
			<h1>{homeHeadline}</h1>
		{:else}
			<h1>Curious about<br />how things <em>work.</em></h1>
		{/if}
		<p class="lead">{homeSubtitle}</p>
		<div class="btn-row">
			<a
				href={primaryCtaHref}
				class="btn btn-primary"
				target={isExternalHref(primaryCtaHref) ? "_blank" : undefined}
				rel={isExternalHref(primaryCtaHref) ? "noopener noreferrer" : undefined}
			>
				{primaryCtaLabel} <ArrowRight size={15} />
			</a>
			<a
				href={secondaryCtaHref}
				class="btn"
				target={isExternalHref(secondaryCtaHref) ? "_blank" : undefined}
				rel={isExternalHref(secondaryCtaHref) ? "noopener noreferrer" : undefined}
			>
				<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" /><path d="m10 15 5-3-5-3z" /></svg>
				{secondaryCtaLabel}
			</a>
		</div>
	</div>
	{#if portraitUrl}
	<a class="profile" href="/about" aria-label="About {seoAuthor}">
		<img src={portraitUrl} width="1254" height="1254" fetchpriority="high" decoding="async" alt={portraitAlt} />
		<span>{seoAuthor} <ArrowUpRight size={16} /></span>
	</a>
	{/if}
</section>

{#if categories.length > 0}
<section class="domains-strip" aria-label="Lab {categoryLabels.plural.toLowerCase()}">
	{#each categories as cat (cat.id)}
		{const Icon = $derived(getCategoryIcon(cat.icon, cat.id))}
		<a href="/lab?category={cat.id}" class="domain-tile">
			<Icon size={14} />
			<span>{cat.short}</span>
		</a>
	{/each}
</section>
{/if}

{#if featuredEntries.length}
<section class="section latest">
	<div class="section-head">
		<h2>{featuredHeading}</h2>
		<a href="/lab" class="nav-link">All posts <ArrowRight size={16} /></a>
	</div>
	<div class="grid" {@attach motionStagger({ y: 18, staggerDelay: 0.06 })}>
		{#each featuredEntries as entry (entry.id)}
			<EntryCard {entry} categoryLabel={categoryShortMap[entry.category]} />
		{/each}
	</div>
</section>
{/if}

{#if latestEntries.length}
<section class="section latest">
	<div class="section-head">
		<h2>{latestHeading}</h2>
		<a href="/lab" class="nav-link">All posts <ArrowRight size={16} /></a>
	</div>
	<div class="grid" {@attach motionStagger({ y: 18, staggerDelay: 0.06 })}>
		{#each latestEntries as entry (entry.id)}
			<EntryCard {entry} categoryLabel={categoryShortMap[entry.category]} />
		{/each}
	</div>
</section>
{/if}

{#if ytEnabled}
{#await data.videos}
	<section class="section" aria-busy="true">
		<div class="section-head">
			<h2>{videosHeading}</h2>
			<a href="/{ytRouteSlug}" class="nav-link">All videos <ArrowRight size={16} /></a>
		</div>
		<div class="grid">
			{#each [1, 2, 3] as n (n)}
				<div class="skeleton-card">
					<div class="skeleton" style="aspect-ratio: 16 / 9; width: 100%;"></div>
					<div class="skeleton" style="height: 1.15rem; width: 82%;"></div>
					<div class="skeleton" style="height: 0.9rem; width: 45%;"></div>
				</div>
			{/each}
		</div>
	</section>
{:then videos}
	{#if videos.length > 0}
		<section class="section">
			<div class="section-head">
				<h2>{videosHeading}</h2>
				<a href="/{ytRouteSlug}" class="nav-link">All videos <ArrowRight size={16} /></a>
			</div>
			<div class="grid">
				{#each videos as video (video.id)}
					<a
						href="https://www.youtube.com/watch?v={video.id}"
						target="_blank"
						rel="noopener noreferrer"
						class="card"
					>
						<div class="cover" style="aspect-ratio: 16 / 9;">
							<img src={video.thumbnailUrl} alt={video.title} decoding="async" />
							{#if formatDuration(video.duration)}
								<span class="duration-chip">{formatDuration(video.duration)}</span>
							{/if}
						</div>
						<h3>{video.title}</h3>
						<div class="card-foot">
							<span class="tabular">{video.viewCount.toLocaleString("en-IN")} views</span>
							<ArrowUpRight size={16} />
						</div>
					</a>
				{/each}
			</div>
		</section>
	{:else if !data.latest.length}
		<section class="latest">
			<a
				class="channel-intro"
				href={startHereHref}
				target={isExternalHref(startHereHref) ? "_blank" : undefined}
				rel={isExternalHref(startHereHref) ? "noopener noreferrer" : undefined}
			>
				<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" /><path d="m10 15 5-3-5-3z" /></svg>
				<div>
					<span>{startHereNote}</span>
					<h2>{startHereTitle}</h2>
				</div>
				<ArrowUpRight size={22} />
			</a>
		</section>
	{/if}
{/await}
{/if}
{/if}
