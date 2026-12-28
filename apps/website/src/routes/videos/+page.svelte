<script lang="ts">
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import Play from "@lucide/svelte/icons/play";
	import Search from "@lucide/svelte/icons/search";
	import X from "@lucide/svelte/icons/x";
	import { Tabs, ToggleGroup } from "bits-ui";
	import { flip } from "svelte/animate";
	import { cubicOut } from "svelte/easing";
	import { fly } from "svelte/transition";
	import Seo from "#lib/components/Seo.svelte";
	import PageBlocks from "#ui/components/PageBlocks.svelte";
	import { formatDuration } from "#lib/shared/youtube";
	import { SOCIAL, SITE, START_HERE, VIDEO_ERAS, YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";

	type VideoEra = { from: string; title: string; note: string };

	type VideosSiteContent = {
		brand?: { name?: string };
		seo?: { siteUrl?: string };
		social?: { youtube?: string };
		youtube?: { channelHandle?: string };
		home?: {
			startHereTitle?: string;
			startHereHref?: string;
			startHereNote?: string;
		};
		videos?: {
			eyebrow?: string;
			headline?: string;
			subtitle?: string;
			diaryStart?: string;
			eras?: VideoEra[];
		};
	};

	const PAGE_STEP = 24;
	let { data } = $props();
	let tab = $state<"videos" | "shorts" | "playlists">("videos");
	let sort = $state<"timeline" | "popular">("timeline");
	let search = $state("");
	let visibleCount = $state(PAGE_STEP);

	const siteContent = $derived((data as { siteContent?: VideosSiteContent }).siteContent);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const siteUrl = $derived((siteContent?.seo?.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));

	const ytHandle = $derived(
		siteContent?.youtube?.channelHandle?.trim() || data.youtubeHandle || YOUTUBE_CHANNEL_HANDLE,
	);
	const ytUrl = $derived(siteContent?.social?.youtube?.trim() || data.youtubeUrl || SOCIAL.youtube);

	const videosEyebrow = $derived(siteContent?.videos?.eyebrow?.trim() || `YouTube · ${ytHandle}`);
	const videosHeadline = $derived(siteContent?.videos?.headline?.trim() || "");
	const videosSubtitle = $derived(
		siteContent?.videos?.subtitle?.trim() ||
			"Real builds, hardware teardowns, AI benchmarks, and career notes.",
	);
	const videoEras = $derived<readonly VideoEra[]>(
		siteContent?.videos?.eras?.length ? siteContent.videos.eras : VIDEO_ERAS,
	);

	const startHereTitle = $derived(siteContent?.home?.startHereTitle?.trim() || START_HERE.title);
	const startHereHref = $derived(siteContent?.home?.startHereHref?.trim() || START_HERE.href);
	const startHereNote = $derived(siteContent?.home?.startHereNote?.trim() || START_HERE.note);

	function isExternalHref(href: string): boolean {
		return /^https?:\/\//i.test(href);
	}

	function filterAndSortVideos<T extends { title: string; description: string; viewCount: number; publishedAt: string }>(videos: T[]) {
		const q = search.trim().toLowerCase();
		const filtered = q
			? videos.filter((v) => v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q))
			: videos;
		return [...filtered].sort((a, b) =>
			sort === "popular"
				? b.viewCount - a.viewCount
				: (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0),
		);
	}

	function formatVideoDate(value: string): string {
		const ts = Date.parse(value);
		if (!ts) return "";
		return new Date(ts).toLocaleDateString("en-IN", {
			year: "numeric",
			month: "short",
		});
	}

	function formatCompact(value: number): string {
		if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
		if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
		return value.toLocaleString("en-IN");
	}
</script>

<Seo
	title="Videos"
	description={videosSubtitle}
	schema={{
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: `Videos · ${brandName}`,
		description: videosSubtitle,
		url: `${siteUrl}/${data.youtube?.routeSlug || "videos"}`,
		sameAs: ytUrl,
	}}
/>

{#await data.catalog}
	<section class="page-hero">
		<div>
			<p class="eyebrow">{videosEyebrow}</p>
			{#if videosHeadline}
				<h1>{videosHeadline}</h1>
			{:else}
				<h1>Lab <em>videos.</em></h1>
			{/if}
			<p class="lead">
				{videosSubtitle}
				<a href={ytUrl} target="_blank" rel="noopener noreferrer" class="text-link">
					{ytHandle}
				</a>
			</p>
		</div>
	</section>

	<div class="start-banner">
		<div class="start-banner-left">
			<span class="start-play-icon" aria-hidden="true"><Play size={18} fill="currentColor" /></span>
			<div>
				<p class="eyebrow" style="margin-bottom: 0.25rem;">New here? Start with this</p>
				<strong style="font-size: 1.05rem;">{startHereTitle}</strong>
				<p style="margin: 0.25rem 0 0; color: var(--text-muted); font-size: 0.9rem;">{startHereNote}</p>
			</div>
		</div>
		<a
			href={startHereHref}
			target={isExternalHref(startHereHref) ? "_blank" : undefined}
			rel={isExternalHref(startHereHref) ? "noopener noreferrer" : undefined}
			class="btn btn-primary"
		>
			Watch Video <ArrowUpRight size={16} />
		</a>
	</div>

	<div class="grid" aria-busy="true">
		{#each [1, 2, 3, 4, 5, 6] as n (n)}
			<div class="skeleton-card">
				<div class="skeleton" style="aspect-ratio: 16 / 9; width: 100%;"></div>
				<div class="skeleton" style="height: 1.15rem; width: 85%;"></div>
				<div class="skeleton" style="height: 0.9rem; width: 42%;"></div>
			</div>
		{/each}
	</div>
{:then catalog}
	{#if data.customVideosPage && data.customVideosPage.blocks.some((b) => !b.hidden)}
		<PageBlocks
			blocks={data.customVideosPage.blocks}
			siteData={{
				brand: data.brand,
				navLinks: data.navLinks,
				youtubeUrl: ytUrl,
				videos: catalog.videos,
				shorts: catalog.shorts,
				playlists: catalog.playlists,
				videoStats: catalog.stats,
			}}
		/>
	{:else}
	<section class="page-hero">
		<div>
			<p class="eyebrow">{videosEyebrow}</p>
			{#if videosHeadline}
				<h1>{videosHeadline}</h1>
			{:else}
				<h1>Lab <em>videos.</em></h1>
			{/if}
			<p class="lead">
				{videosSubtitle}
				<a href={ytUrl} target="_blank" rel="noopener noreferrer" class="text-link">
					{ytHandle}
				</a>
			</p>
		</div>
		{#if catalog.stats}
			<div class="page-stats" aria-label="Channel statistics">
				<div class="page-stat">
					<strong class="tabular">{catalog.stats.videoCount.toLocaleString("en-IN")}</strong>
					<span>Videos</span>
				</div>
				<div class="page-stat">
					<strong class="tabular">{formatCompact(catalog.stats.viewCount)}</strong>
					<span>Total views</span>
				</div>
				{#if !catalog.stats.hiddenSubscriberCount}
					<div class="page-stat">
						<strong class="tabular">{formatCompact(catalog.stats.subscriberCount)}</strong>
						<span>Subscribers</span>
					</div>
				{/if}
			</div>
		{/if}
	</section>

	<div class="start-banner">
		<div class="start-banner-left">
			<span class="start-play-icon" aria-hidden="true"><Play size={18} fill="currentColor" /></span>
			<div>
				<p class="eyebrow" style="margin-bottom: 0.25rem;">New here? Start with this</p>
				<strong style="font-size: 1.05rem;">{startHereTitle}</strong>
				<p style="margin: 0.25rem 0 0; color: var(--text-muted); font-size: 0.9rem;">{startHereNote}</p>
			</div>
		</div>
		<a
			href={startHereHref}
			target={isExternalHref(startHereHref) ? "_blank" : undefined}
			rel={isExternalHref(startHereHref) ? "noopener noreferrer" : undefined}
			class="btn btn-primary"
		>
			Watch Video <ArrowUpRight size={16} />
		</a>
	</div>

	{#if !catalog.configured || (!catalog.stats && !catalog.videos.length && !catalog.shorts.length && !catalog.playlists.length)}
		<div class="lab-panel" style="text-align: center; padding: 2.5rem 1.5rem;">
			<p style="margin: 0;">
				The video library is temporarily unavailable. Visit
				<a href={ytUrl} target="_blank" rel="noopener noreferrer" class="text-link">
					{ytUrl}
				</a> directly.
			</p>
		</div>
	{:else}
		{#if catalog.recentOnly}
			<p role="status" class="mb-4 text-sm text-muted">Showing recent uploads while the full YouTube library is unavailable.</p>
		{/if}
		<Tabs.Root bind:value={tab}>
			<div class="videos-toolbar">
				<Tabs.List
					class="inline-flex flex-wrap items-center gap-1 rounded-full border border-border bg-surface-alt p-1"
					aria-label="Video categories"
				>
					<Tabs.Trigger
						value="videos"
						class="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.87rem] font-medium text-muted transition-all duration-180 hover:text-text data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text data-[state=active]:shadow-[0_2px_8px_color-mix(in_srgb,var(--text)_8%,transparent)]"
					>
						{catalog.recentOnly ? "Recent uploads" : "Videos"} <span class="pill-count tabular">{catalog.videos.length}</span>
					</Tabs.Trigger>
					{#if !catalog.recentOnly}
						<Tabs.Trigger
							value="shorts"
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.87rem] font-medium text-muted transition-all duration-180 hover:text-text data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text data-[state=active]:shadow-[0_2px_8px_color-mix(in_srgb,var(--text)_8%,transparent)]"
						>
							Shorts <span class="pill-count tabular">{catalog.shorts.length}</span>
						</Tabs.Trigger>
						<Tabs.Trigger
							value="playlists"
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.87rem] font-medium text-muted transition-all duration-180 hover:text-text data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text data-[state=active]:shadow-[0_2px_8px_color-mix(in_srgb,var(--text)_8%,transparent)]"
						>
							Playlists <span class="pill-count tabular">{catalog.playlists.length}</span>
						</Tabs.Trigger>
					{/if}
				</Tabs.List>

				{#if tab === "videos"}
					<div class="videos-controls">
						<label class="feed-search" style="flex: 0 1 240px;">
							<Search size={15} />
							<input
								type="search"
								placeholder="Search videos…"
								bind:value={search}
								oninput={() => (visibleCount = PAGE_STEP)}
								aria-label="Search videos"
							/>
							{#if search}
								<button
									type="button"
									class="feed-search-clear"
									aria-label="Clear search"
									onclick={() => { search = ""; visibleCount = PAGE_STEP; }}
								>
									<X size={14} />
								</button>
							{/if}
						</label>
						<ToggleGroup.Root
							type="single"
							value={sort}
							onValueChange={(v) => {
								if (v === "timeline" || v === "popular") {
									sort = v;
									visibleCount = PAGE_STEP;
								}
							}}
							class="inline-flex items-center gap-0.5 rounded-[10px] border border-border bg-surface-alt p-1"
							aria-label="Sort videos"
						>
							<ToggleGroup.Item
								value="timeline"
								class="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[0.82rem] font-medium text-muted transition-all duration-150 hover:text-text data-[state=on]:bg-surface data-[state=on]:font-semibold data-[state=on]:text-accent data-[state=on]:shadow-[0_1px_4px_color-mix(in_srgb,var(--text)_8%,transparent)]"
							>
								Newest
							</ToggleGroup.Item>
							<ToggleGroup.Item
								value="popular"
								class="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[0.82rem] font-medium text-muted transition-all duration-150 hover:text-text data-[state=on]:bg-surface data-[state=on]:font-semibold data-[state=on]:text-accent data-[state=on]:shadow-[0_1px_4px_color-mix(in_srgb,var(--text)_8%,transparent)]"
							>
								Popular
							</ToggleGroup.Item>
						</ToggleGroup.Root>
					</div>
				{/if}
			</div>

			<Tabs.Content value="videos">
				{const matchedVideos = $derived(filterAndSortVideos(catalog.videos))}
				{const shownVideos = $derived(matchedVideos.slice(0, visibleCount))}
				<div in:fly={{ y: 6, duration: 220, easing: cubicOut }}>
					{#if sort === "timeline" && !search.trim() && videoEras.length > 0}
						<div class="pill-row" style="margin: 0 0 1.25rem;">
							{#each videoEras as era (era.from + era.title)}
								<span class="badge" title={era.note}>{era.title} · {era.from.slice(0, 4)}+</span>
							{/each}
						</div>
					{/if}
					{#if matchedVideos.length === 0 && !search.trim()}
						<p class="lab-panel" role="status">
							{#if catalog.shorts.length}
								<button type="button" class="btn" onclick={() => tab = "shorts"}>Watch {catalog.shorts.length} Shorts</button>
							{:else}
								No public videos are available yet.
							{/if}
						</p>
					{:else if matchedVideos.length === 0}
						<div class="lab-panel" role="status" style="text-align: center; padding: 2.5rem 1.5rem;">
							<p style="margin: 0 0 1rem; color: var(--text-muted);">No videos match “{search.trim()}”.</p>
							<button type="button" class="btn" onclick={() => { search = ""; visibleCount = PAGE_STEP; }}>Clear search</button>
						</div>
					{:else}
						<div class="grid">
							{#each shownVideos as video (video.id)}
								<a
									animate:flip={{ duration: 320, easing: cubicOut }}
									href="https://www.youtube.com/watch?v={video.id}"
									target="_blank"
									rel="noopener noreferrer"
									class="card"
								>
									<div class="cover" style="aspect-ratio: 16 / 9;">
										<img src={video.thumbnailUrl} alt={video.title} loading="lazy" decoding="async" />
										<div class="play-overlay" aria-hidden="true">
											<span class="play-overlay-circle"><Play size={18} fill="currentColor" /></span>
										</div>
										{#if formatDuration(video.duration)}
											<span class="duration-chip">{formatDuration(video.duration)}</span>
										{/if}
									</div>
									<h3 class="card-clamp-2 card-body-gap">{video.title}</h3>
									<div class="card-foot card-foot-divider">
										<span class="tabular">
											{formatCompact(video.viewCount)} views{#if formatVideoDate(video.publishedAt)} · {formatVideoDate(video.publishedAt)}{/if}
										</span>
										<ArrowUpRight size={16} />
									</div>
								</a>
							{/each}
						</div>
						{#if matchedVideos.length > visibleCount}
							<div style="display: flex; justify-content: center; margin-top: 2rem;">
								<button type="button" class="btn" onclick={() => (visibleCount += PAGE_STEP)}>
									Load more videos ({matchedVideos.length - visibleCount} remaining)
								</button>
							</div>
						{/if}
					{/if}
				</div>
			</Tabs.Content>

			<Tabs.Content value="shorts">
				<div in:fly={{ y: 6, duration: 220, easing: cubicOut }}>
					<div class="shorts-grid">
						{#each catalog.shorts as short (short.id)}
							<a
								href="https://www.youtube.com/shorts/{short.id}"
								target="_blank"
								rel="noopener noreferrer"
								class="card shorts-card"
							>
								<div class="cover">
									<img src={short.thumbnailUrl} alt={short.title} loading="lazy" decoding="async" />
									<div class="play-overlay" aria-hidden="true">
										<span class="play-overlay-circle"><Play size={18} fill="currentColor" /></span>
									</div>
									<span class="duration-chip">Short</span>
								</div>
								<h3 class="card-clamp-2 card-body-gap" style="font-size: 0.98rem;">{short.title}</h3>
								<div class="card-foot card-foot-divider">
									<span class="tabular">{formatCompact(short.viewCount)} views</span>
									<ArrowUpRight size={15} />
								</div>
							</a>
						{/each}
					</div>
				</div>
			</Tabs.Content>

			<Tabs.Content value="playlists">
				<div in:fly={{ y: 6, duration: 220, easing: cubicOut }}>
					<div class="grid">
						{#each catalog.playlists as pl (pl.id)}
							<a
								href="https://www.youtube.com/playlist?list={pl.id}"
								target="_blank"
								rel="noopener noreferrer"
								class="card"
							>
								{#if pl.thumbnailUrl}
									<div class="cover" style="aspect-ratio: 16 / 9;">
										<img src={pl.thumbnailUrl} alt={pl.title} loading="lazy" decoding="async" />
										<div class="play-overlay" aria-hidden="true">
											<span class="play-overlay-circle"><Play size={18} fill="currentColor" /></span>
										</div>
										<span class="duration-chip">{pl.itemCount} videos</span>
									</div>
								{/if}
								<h3 class="card-clamp-2">{pl.title}</h3>
								{#if pl.description}<p class="card-clamp-3 card-body-gap">{pl.description}</p>{/if}
								<div class="card-foot card-foot-divider">
									<span class="tabular">{pl.itemCount} {pl.itemCount === 1 ? "video" : "videos"}</span>
									<ArrowUpRight size={16} />
								</div>
							</a>
						{/each}
					</div>
				</div>
			</Tabs.Content>
		</Tabs.Root>
	{/if}
	{/if}
{/await}
