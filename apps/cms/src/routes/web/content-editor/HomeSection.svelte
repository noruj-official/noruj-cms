<script lang="ts">
	import type { SiteContent } from '#lib/site-content.js';
	import { inputClass, labelClass, monoInputClass } from './styles.js';

	let { home = $bindable() }: { home: SiteContent['home'] } = $props();
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<div class="space-y-1">
		<label for="home-eyebrow" class={labelClass}>Eyebrow</label>
		<input id="home-eyebrow" type="text" maxlength="100" bind:value={home.eyebrow} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="home-headline" class={labelClass}>Headline</label>
		<input id="home-headline" type="text" maxlength="160" bind:value={home.headline} class={inputClass} />
	</div>
	<div class="space-y-1 sm:col-span-2">
		<label for="home-subtitle" class={labelClass}>Subtitle</label>
		<textarea id="home-subtitle" rows="2" maxlength="400" bind:value={home.subtitle} class={inputClass}></textarea>
	</div>
</div>

<div class="grid gap-4 sm:grid-cols-2">
	<div class="space-y-1">
		<label for="home-primary-cta-label" class={labelClass}>Primary CTA Label</label>
		<input id="home-primary-cta-label" type="text" maxlength="60" bind:value={home.primaryCtaLabel} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="home-primary-cta-href" class={labelClass}>Primary CTA URL</label>
		<input id="home-primary-cta-href" type="text" maxlength="1000" bind:value={home.primaryCtaHref} class={monoInputClass} />
	</div>
	<div class="space-y-1">
		<label for="home-secondary-cta-label" class={labelClass}>Secondary CTA Label</label>
		<input id="home-secondary-cta-label" type="text" maxlength="60" bind:value={home.secondaryCtaLabel} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="home-secondary-cta-href" class={labelClass}>Secondary CTA URL</label>
		<input id="home-secondary-cta-href" type="text" maxlength="1000" bind:value={home.secondaryCtaHref} class={monoInputClass} />
	</div>
</div>

<div class="space-y-3 rounded-xl border border-border bg-surface-alt/35 p-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Start Here Card</h3>
	<div class="grid gap-3 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="home-start-title" class={labelClass}>Title</label>
			<input id="home-start-title" type="text" maxlength="140" bind:value={home.startHereTitle} class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="home-start-href" class={labelClass}>Link URL</label>
			<input id="home-start-href" type="text" maxlength="1000" bind:value={home.startHereHref} placeholder="/lab/getting-started" class={monoInputClass} />
		</div>
		<div class="space-y-1 sm:col-span-2">
			<label for="home-start-note" class={labelClass}>Short note</label>
			<input id="home-start-note" type="text" maxlength="300" bind:value={home.startHereNote} class={inputClass} />
		</div>
	</div>
</div>

<div class="grid gap-4 sm:grid-cols-3">
	<div class="space-y-1">
		<label for="home-featured-heading" class={labelClass}>Featured Heading</label>
		<input id="home-featured-heading" type="text" maxlength="80" bind:value={home.featuredHeading} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="home-latest-heading" class={labelClass}>Latest Heading</label>
		<input id="home-latest-heading" type="text" maxlength="80" bind:value={home.latestHeading} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="home-videos-heading" class={labelClass}>Videos Heading</label>
		<input id="home-videos-heading" type="text" maxlength="80" bind:value={home.videosHeading} class={inputClass} />
	</div>
</div>
