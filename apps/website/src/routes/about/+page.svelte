<script lang="ts">
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import Cpu from "@lucide/svelte/icons/cpu";
	import FlaskConical from "@lucide/svelte/icons/flask-conical";
	import Mail from "@lucide/svelte/icons/mail";
	import Server from "@lucide/svelte/icons/server";
	import { motionStagger } from "#lib/client/motion";
	import FormRenderer from "#ui/components/FormRenderer.svelte";
	import Seo from "#lib/components/Seo.svelte";
	import { SITE, SOCIAL, YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";
	import { buildFaqJsonLd } from "#ui/blocks.js";
	import PageBlocks from "#ui/components/PageBlocks.svelte";

	type AboutSiteContent = {
		brand?: {
			name?: string;
			logoAlt?: string;
			ogImageUrl?: string;
		};
		seo?: {
			description?: string;
			author?: string;
			siteUrl?: string;
		};
		social?: {
			github?: string;
			linkedin?: string;
			youtube?: string;
			x?: string;
			email?: string;
			website?: string;
		};
		about?: {
			eyebrow?: string;
			headline?: string;
			intro?: string;
			paragraphs?: string[];
			role?: string;
			location?: string;
			availability?: string;
			highlights?: Array<{ title: string; detail: string }>;
			contactHeading?: string;
			contactText?: string;
		};
	};

	let { data } = $props();

	const siteContent = $derived((data as { siteContent?: AboutSiteContent }).siteContent);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const seoAuthor = $derived(siteContent?.seo?.author?.trim() || SITE.author);
	const seoDescription = $derived(siteContent?.seo?.description?.trim() || SITE.description);
	const siteUrl = $derived((siteContent?.seo?.siteUrl?.trim() || SITE.url).replace(/\/+$/, ""));
	const portraitUrl = $derived(siteContent?.brand?.ogImageUrl?.trim() || "");
	const portraitAlt = $derived(siteContent?.brand?.logoAlt?.trim() || seoAuthor);

	const ytHandle = $derived(data.youtubeHandle || YOUTUBE_CHANNEL_HANDLE);
	const ytUrl = $derived(siteContent?.social?.youtube?.trim() || data.youtubeUrl || "");
	const linkedinUrl = $derived(siteContent?.social?.linkedin?.trim() || "");
	const githubUrl = $derived(siteContent?.social?.github?.trim() || "");
	const xUrl = $derived(siteContent?.social?.x?.trim() || "");
	const websiteUrl = $derived(siteContent?.social?.website?.trim() || "");
	const email = $derived(siteContent?.social?.email?.trim() || "");

	const aboutEyebrow = $derived(siteContent?.about?.eyebrow?.trim() || `Hello, I’m ${seoAuthor}`);
	const aboutHeadline = $derived(siteContent?.about?.headline?.trim() || "");
	const aboutIntro = $derived(
		siteContent?.about?.intro?.trim() || seoDescription,
	);
	const aboutParagraphs = $derived(
		(siteContent?.about?.paragraphs ?? []).map((p) => p.trim()).filter(Boolean),
	);
	const aboutRole = $derived(siteContent?.about?.role?.trim() || "");
	const aboutLocation = $derived(siteContent?.about?.location?.trim() || "");
	const aboutAvailability = $derived(siteContent?.about?.availability?.trim() || "");
	const contactHeading = $derived(siteContent?.about?.contactHeading?.trim() || "Get in Touch");
	const contactText = $derived(
		siteContent?.about?.contactText?.trim() ||
			"Have a question about an experiment, build, or collaboration? Reach out directly using any of the links below.",
	);

	const highlightIcons = [Cpu, Server, FlaskConical];

	const highlights = $derived(
		(siteContent?.about?.highlights ?? [])
			.filter((h) => h.title?.trim() || h.detail?.trim())
			.map((item, idx) => ({
				...item,
				icon: highlightIcons[idx % highlightIcons.length],
		})),
	);

	const metaItems = $derived(
		[aboutRole, aboutLocation, aboutAvailability].filter(Boolean),
	);

	const socialLinks = $derived(
		[
			ytUrl ? { label: "YouTube", handle: ytHandle, href: ytUrl, primary: true } : null,
			linkedinUrl ? { label: "LinkedIn", handle: "LinkedIn", href: linkedinUrl, primary: false } : null,
			githubUrl ? { label: "GitHub", handle: "GitHub", href: githubUrl, primary: false } : null,
			xUrl ? { label: "X", handle: "X", href: xUrl, primary: false } : null,
			websiteUrl ? { label: "Website", handle: "Website", href: websiteUrl, primary: false } : null,
		].filter((item): item is { label: string; handle: string; href: string; primary: boolean } => Boolean(item)),
	);

	const sameAs = $derived(socialLinks.map((s) => s.href));

	const schema = $derived({
		"@context": "https://schema.org",
		"@type": "AboutPage",
		name: `About ${seoAuthor}`,
		description: aboutIntro,
		url: `${siteUrl}/about`,
		mainEntity: {
			"@type": "Person",
			name: seoAuthor,
			url: `${siteUrl}/about`,
			...(portraitUrl ? { image: portraitUrl.startsWith("http") ? portraitUrl : `${siteUrl}${portraitUrl}` } : {}),
			...(aboutRole ? { jobTitle: aboutRole } : {}),
			sameAs,
		},
	});

	const hasBuilderAbout = $derived(
		Boolean(data.aboutPage && data.aboutPage.blocks.some((b) => !b.hidden)),
	);
	const builderAboutTitle = $derived(
		data.aboutPage ? data.aboutPage.seo.title || data.aboutPage.title : "",
	);
	const builderAboutDescription = $derived(
		data.aboutPage ? data.aboutPage.seo.description || data.aboutPage.description : "",
	);
	const builderAboutSchema = $derived.by(() => {
		if (!data.aboutPage) return undefined;
		const pageSchema: Record<string, unknown> = {
			"@context": "https://schema.org",
			"@type": data.aboutPage.seo.schemaType || "AboutPage",
			name: builderAboutTitle,
			description: builderAboutDescription,
			url: `${siteUrl}/about`,
		};
		const faqSchema = buildFaqJsonLd(data.aboutPage.blocks);
		return faqSchema ? [pageSchema, faqSchema] : pageSchema;
	});
</script>

{#if data.aboutPage}
	<Seo
		title={builderAboutTitle}
		description={builderAboutDescription}
		author={seoAuthor}
		canonical={data.aboutPage.seo.canonical || undefined}
		image={data.aboutPage.seo.ogImageUrl || undefined}
		noindex={data.aboutPage.seo.noindex}
		type="profile"
		schema={builderAboutSchema}
	/>
	{#if hasBuilderAbout}
		<PageBlocks
			blocks={data.aboutPage.blocks}
			siteData={{
				brand: data.brand,
				navLinks: data.navLinks,
				youtubeUrl: ytUrl || undefined,
				currentPath: "/about",
				entries: data.entries,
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
<Seo
	title="About {seoAuthor}"
	description={aboutIntro}
	author={seoAuthor}
	type="profile"
	{schema}
/>

<section class="about-hero">
	<div>
		<p class="eyebrow">{aboutEyebrow}</p>
		{#if aboutHeadline}
			<h1>{aboutHeadline}</h1>
		{:else}
			<h1>Engineer.<br /><em>Curious by nature.</em></h1>
		{/if}
		<p class="lead">{aboutIntro}</p>

		{#if metaItems.length > 0}
			<div class="pill-row" style="margin: 1rem 0 1.25rem;">
				{#each metaItems as meta (meta)}
					<span class="badge">{meta}</span>
				{/each}
			</div>
		{/if}

		{#if aboutParagraphs.length > 0}
			<div style="display: grid; gap: 0.85rem; margin-bottom: 1.5rem;">
				{#each aboutParagraphs as paragraph, i (`${i}-${paragraph.slice(0, 16)}`)}
					<p class="meaning-note" style="margin: 0;">{paragraph}</p>
				{/each}
			</div>
		{:else}
			<p class="meaning-note">
				<strong>{brandName}</strong> is where I track what I’m learning, document experiments, and
				share practical discoveries in public.
			</p>
		{/if}

		{#if socialLinks.length > 0 || email}
			<div class="btn-row">
				{#each socialLinks as link (link.label)}
					<a
						href={link.href}
						target="_blank"
						rel="noopener noreferrer"
						class={["btn", { "btn-primary": link.primary }]}
					>
						{link.label} <ArrowUpRight size={15} />
					</a>
				{/each}
				{#if email}
					<a href="mailto:{email}" class="btn">
						Email <Mail size={15} />
					</a>
				{/if}
			</div>
		{/if}
	</div>

	{#if portraitUrl}
	<div class="about-portrait-wrap">
		<img
			src={portraitUrl}
			alt={portraitAlt}
			width="340"
			height="340"
			fetchpriority="high"
			decoding="async"
			class="portrait"
		/>
		<span class="about-portrait-caption">{seoAuthor} · {brandName}</span>
	</div>
	{/if}
</section>

{#if highlights.length > 0}
	<section class="about-pillars" aria-label="Highlights" {@attach motionStagger({ y: 12, staggerDelay: 0.06 })}>
		{#each highlights as item, i (`${i}-${item.title}`)}
			{const Icon = $derived(item.icon)}
			<div class="pillar-card">
				<span class="pillar-icon" aria-hidden="true"><Icon size={18} /></span>
				<h3>{item.title}</h3>
				<p>{item.detail}</p>
			</div>
		{/each}
	</section>
{/if}

<section class="section" id="contact">
	<div class="section-head">
		<h2>{contactHeading}</h2>
	</div>

	<div class="contact-shell">
		<div class="contact-aside">
			<p style="font-size: 1.05rem; color: var(--text); font-weight: 500;">
				{contactText}
			</p>
			<div class="btn-row" style="margin-top: 0.5rem;">
				{#each socialLinks as link (link.label)}
					<a href={link.href} target="_blank" rel="noopener noreferrer" class="btn btn-sm">
						{link.handle} <ArrowUpRight size={13} />
					</a>
				{/each}
				{#if email}
					<a href="mailto:{email}" class="btn btn-sm">
						{email} <Mail size={13} />
					</a>
				{/if}
			</div>
		</div>

		<FormRenderer formSlug="contact" layout="card" />
	</div>
</section>
{/if}
