<script lang="ts">
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import Cpu from "@lucide/svelte/icons/cpu";
	import FlaskConical from "@lucide/svelte/icons/flask-conical";
	import Mail from "@lucide/svelte/icons/mail";
	import Server from "@lucide/svelte/icons/server";
	import { motionStagger } from "#lib/client/motion";
	import Seo from "#lib/components/Seo.svelte";
	import { SITE, SOCIAL, YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";

	const pillars = [
		{
			icon: Cpu,
			title: "Hardware & Repair",
			summary:
				"Started at the workbench diagnosing chip-level motherboards, laptops, batteries, and everyday electronics.",
		},
		{
			icon: Server,
			title: "Enterprise Systems",
			summary:
				"6+ years supporting production Linux, SQL, ETL, and complex enterprise troubleshooting under pressure.",
		},
		{
			icon: FlaskConical,
			title: "Independent Lab",
			summary:
				"Documenting AI, robotics, automotive electronics, energy, and software experiments openly as I build.",
		},
	];

	const timeline = [
		{
			period: "Graduation · Start",
			role: "Hardware & Electronics Repair (NR Services)",
			summary:
				"Started in electronics and hardware troubleshooting by running a local repair shop called NR Services, repairing chip-level motherboards, laptops, and mobile devices while completing my degree.",
		},
		{
			period: "10 months",
			role: "Senior Engineer at F1 Info Solutions (Flipkart)",
			summary:
				"Diagnosed, repaired, and refurbished devices in Flipkart's refurbishing unit while self-studying databases and software fundamentals.",
		},
		{
			period: "6+ years · Night Shift",
			role: "Associate Support → PowerCenter Support Engineer (Informatica)",
			summary:
				"Joined Informatica technical support during COVID and grew into PowerCenter support, helping enterprise customers troubleshoot Linux, SQL, and ETL production environments.",
		},
		{
			period: "Current",
			role: "Technical Support Engineer at Salesforce",
			summary:
				"Working on enterprise production support, complex troubleshooting, and customer communication.",
			current: true,
		},
		{
			period: "Ongoing",
			role: "Noruj - Independent Technology Lab",
			summary:
				"Exploring AI, robotics, electronics, automobiles, energy, and software engineering, building things and sharing practical discoveries in public.",
		},
	];

	const schema = {
		"@context": "https://schema.org",
		"@type": "AboutPage",
		name: `About ${SITE.author}`,
		description:
			"Meet Shaik Noor - from chip-level electronics repair to enterprise systems, robotics, AI experiments, and Noruj Tech Lab.",
		url: `${SITE.url}/about`,
		mainEntity: {
			"@type": "Person",
			name: SITE.author,
			url: `${SITE.url}/about`,
			image: `${SITE.url}/images/noor-portrait.webp`,
			jobTitle: "Technical Support Engineer",
			sameAs: [SOCIAL.github, SOCIAL.linkedin, SOCIAL.youtube],
		},
	};
</script>

<Seo
	title="About Shaik Noor"
	description="Meet Shaik Noor - from chip-level electronics repair to enterprise systems, robotics, AI experiments, and Noruj Tech Lab."
	type="profile"
	{schema}
/>

<section class="about-hero">
	<div>
		<p class="eyebrow">Hello, I’m {SITE.author}</p>
		<h1>Engineer.<br /><em>Curious by nature.</em></h1>
		<p class="lead">
			From fixing circuit boards to figuring out enterprise systems, I’ve always liked getting to
			the bottom of how things work.
		</p>
		<p class="meaning-note">
			<strong>Noruj means “new day”.</strong> That’s how I think about this lab: there’s always
			another system to understand, another prototype to wire up, and another chance to share
			something useful.
		</p>
		<div class="btn-row">
			<a href={SOCIAL.youtube} target="_blank" rel="noopener noreferrer" class="btn btn-primary">
				YouTube <ArrowUpRight size={15} />
			</a>
			<a href={SOCIAL.linkedin} target="_blank" rel="noopener noreferrer" class="btn">
				LinkedIn <ArrowUpRight size={15} />
			</a>
			<a href={SOCIAL.github} target="_blank" rel="noopener noreferrer" class="btn">
				GitHub <ArrowUpRight size={15} />
			</a>
		</div>
	</div>

	<div class="about-portrait-wrap">
		<img
			src="/images/noor-portrait.webp"
			alt="Shaik Noor"
			width="340"
			height="340"
			fetchpriority="high"
			decoding="async"
			class="portrait"
		/>
		<span class="about-portrait-caption">Shaik Noor · {SITE.name} Lab</span>
	</div>
</section>

<section class="about-pillars" aria-label="Focus areas" {@attach motionStagger({ y: 12, staggerDelay: 0.06 })}>
	{#each pillars as pillar (pillar.title)}
		{const Icon = $derived(pillar.icon)}
		<div class="pillar-card">
			<span class="pillar-icon" aria-hidden="true"><Icon size={18} /></span>
			<h3>{pillar.title}</h3>
			<p>{pillar.summary}</p>
		</div>
	{/each}
</section>

<section class="section">
	<div class="section-head">
		<h2>The Path So Far</h2>
	</div>
	<ol class="path-list" {@attach motionStagger({ y: 12, staggerDelay: 0.05 })}>
		{#each timeline as step (step.role)}
			<li class={["path-item", { "is-current": step.current }]}>
				<div class="path-period">
					<span class="tabular">{step.period}</span>
				</div>
				<div class="path-marker" aria-hidden="true">
					<span class="path-dot"></span>
				</div>
				<div class="path-content">
					<div class="path-head">
						<h3>{step.role}</h3>
						{#if step.current}
							<span class="badge badge-published">Here now</span>
						{/if}
					</div>
					<p>{step.summary}</p>
				</div>
			</li>
		{/each}
	</ol>
</section>

<section class="section" id="contact">
	<div class="section-head">
		<h2>Get in Touch</h2>
	</div>

	<div class="contact-shell">
		<div class="contact-aside">
			<p style="font-size: 1.05rem; color: var(--text); font-weight: 500;">
				Have a question about an experiment, hardware build, or collaboration?
			</p>
			<p>
				Reach out directly on LinkedIn, YouTube, or GitHub — I read messages and project notes regularly.
			</p>
			<div class="btn-row" style="margin-top: 0.5rem;">
				<a href={SOCIAL.youtube} target="_blank" rel="noopener noreferrer" class="btn btn-sm">
					{YOUTUBE_CHANNEL_HANDLE} <ArrowUpRight size={13} />
				</a>
				<a href={SOCIAL.linkedin} target="_blank" rel="noopener noreferrer" class="btn btn-sm">
					LinkedIn <ArrowUpRight size={13} />
				</a>
				<a href={SOCIAL.github} target="_blank" rel="noopener noreferrer" class="btn btn-sm">
					GitHub <ArrowUpRight size={13} />
				</a>
			</div>
		</div>

		<div class="contact-card contact-signin">
			<span class="pillar-icon" aria-hidden="true"><Mail size={18} /></span>
			<h3 style="margin: 0;">Connect with Noor</h3>
			<p>
				The best way to start a conversation or collaboration is via LinkedIn or GitHub.
			</p>
			<div class="btn-row">
				<a class="btn btn-primary" href={SOCIAL.linkedin} target="_blank" rel="noopener noreferrer">
					Message on LinkedIn <ArrowUpRight size={15} />
				</a>
				<a class="btn" href={SOCIAL.youtube} target="_blank" rel="noopener noreferrer">
					YouTube <ArrowUpRight size={15} />
				</a>
			</div>
		</div>
	</div>
</section>
