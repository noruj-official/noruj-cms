<script lang="ts">
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import ArrowRight from "@lucide/svelte/icons/arrow-right";
	import EntryCard from "#lib/components/EntryCard.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { motionStagger } from "#lib/client/motion";
	import { getCategoryIcon } from "#lib/shared/category-icons";
	import { SITE, SOCIAL, START_HERE, YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";
	import { formatDuration } from "#lib/shared/youtube";

	let { data } = $props();

	const categories = $derived(data.categories);
	const categoryLabels = $derived(data.categoryLabels);

	const categoryShortMap = $derived(
		Object.fromEntries(categories.map((c) => [c.id, c.short])),
	);
	const ytHandle = $derived(data.youtubeHandle || YOUTUBE_CHANNEL_HANDLE);
	const ytUrl = $derived(data.youtubeUrl || SOCIAL.youtube);

	const schema = $derived([
		{
			"@context": "https://schema.org",
			"@type": "WebSite",
			name: SITE.name,
			url: SITE.url,
			description: SITE.description,
			inLanguage: "en-IN",
			publisher: {
				"@type": "Person",
				name: SITE.author,
				url: `${SITE.url}/about`,
			},
		},
		{
			"@context": "https://schema.org",
			"@type": "Person",
			name: SITE.author,
			url: `${SITE.url}/about`,
			image: `${SITE.url}/images/noor-portrait.webp`,
			jobTitle: "Technical Support Engineer",
			sameAs: [SOCIAL.github, SOCIAL.linkedin, ytUrl],
		},
	]);
</script>

<Seo {schema} />

<section class="hero">
	<div class="intro">
		<p class="eyebrow">Independent technology lab</p>
		<h1>Curious about<br/>how things <em>work.</em></h1>
		<p class="lead">I’m Noor. I started out repairing circuit boards. Today I explore AI, robotics and automotive electronics, and share what I learn at the workbench.</p>
		<div class="btn-row">
			<a href="/lab" class="btn btn-primary">Explore the lab <ArrowRight size={15}/></a>
			<a href={ytUrl} target="_blank" rel="noopener noreferrer" class="btn">
				<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/></svg> Watch on YouTube
			</a>
		</div>
	</div>
	<a class="profile" href="/about" aria-label="About Shaik Noor">
		<img src="/images/noor-portrait.webp" width="1254" height="1254" fetchpriority="high" decoding="async" alt="Shaik Noor"/>
		<span>Shaik Noor <ArrowUpRight size={16}/></span>
	</a>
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

{#if data.latest.length}
<section class="section latest">
	<div class="section-head">
		<h2>From the lab</h2>
		<a href="/lab" class="nav-link">All posts <ArrowRight size={16}/></a>
	</div>
	<div class="grid" {@attach motionStagger({ y: 18, staggerDelay: 0.06 })}>
		{#each data.latest as entry (entry.id)}
			<EntryCard {entry} categoryLabel={categoryShortMap[entry.category]} />
		{/each}
	</div>
</section>
{/if}

{#await data.videos}
	<section class="section" aria-busy="true">
		<div class="section-head">
			<h2>Latest from {ytHandle}</h2>
			<a href="/videos" class="nav-link">All videos <ArrowRight size={16}/></a>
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
				<h2>Latest from {ytHandle}</h2>
				<a href="/videos" class="nav-link">All videos <ArrowRight size={16}/></a>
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
			<a class="channel-intro" href={START_HERE.href} target="_blank" rel="noopener noreferrer">
				<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/></svg>
				<div>
					<span>From my YouTube channel</span>
					<h2>{START_HERE.title}</h2>
				</div>
				<ArrowUpRight size={22}/>
			</a>
		</section>
	{/if}
{/await}
