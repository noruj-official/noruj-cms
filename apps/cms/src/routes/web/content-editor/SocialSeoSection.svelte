<script lang="ts">
	import type { SiteContent } from '#lib/site-content.js';
	import Switch from '#ui/components/Switch.svelte';
	import { inputClass, labelClass, monoInputClass } from './styles.js';

	let {
		social = $bindable(),
		seo = $bindable(),
		onManageYouTube,
		siteUrl
	}: {
		social: SiteContent['social'];
		seo: SiteContent['seo'];
		onManageYouTube: () => void;
		siteUrl: string;
	} = $props();
</script>

<div class="space-y-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Social Links</h3>
	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="social-github" class={labelClass}>GitHub URL</label>
			<input id="social-github" type="url" maxlength="1000" bind:value={social.github} placeholder="https://github.com/…" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="social-linkedin" class={labelClass}>LinkedIn URL</label>
			<input id="social-linkedin" type="url" maxlength="1000" bind:value={social.linkedin} placeholder="https://linkedin.com/in/…" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="social-youtube" class={labelClass}>YouTube URL (fallback)</label>
			<input id="social-youtube" type="url" maxlength="1000" bind:value={social.youtube} placeholder="https://youtube.com/@…" class={monoInputClass} />
			<p class="text-xs text-muted">
				The configured channel takes priority.
				<button type="button" class="cursor-pointer font-medium text-accent hover:underline" onclick={onManageYouTube}>Manage YouTube</button>
			</p>
		</div>
		<div class="space-y-1">
			<label for="social-x" class={labelClass}>X / Twitter URL</label>
			<input id="social-x" type="url" maxlength="1000" bind:value={social.x} placeholder="https://x.com/…" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="social-email" class={labelClass}>Public Email</label>
			<input id="social-email" type="email" maxlength="200" bind:value={social.email} placeholder="you@example.com" class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="social-website" class={labelClass}>Website URL</label>
			<input id="social-website" type="url" maxlength="1000" bind:value={social.website} placeholder={siteUrl || 'https://example.com'} class={monoInputClass} />
		</div>
	</div>

	<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
		<div>
			<label for="social-rss" class="cursor-pointer text-sm font-medium text-text">Enable RSS feed link</label>
			<p class="text-[11px] text-muted">Expose the RSS feed icon and autodiscovery tag on the public site.</p>
		</div>
		<Switch id="social-rss" bind:checked={social.rssEnabled} ariaLabel="Enable RSS feed" />
	</div>
</div>

<hr class="border-border" />

<div class="space-y-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">SEO &amp; Metadata</h3>
	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="seo-title" class={labelClass}>Default Title</label>
			<input id="seo-title" type="text" maxlength="160" bind:value={seo.title} class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-title-template" class={labelClass}>Title Template</label>
			<input id="seo-title-template" type="text" maxlength="80" bind:value={seo.titleTemplate} placeholder={'{title} · {name}'} class={monoInputClass} />
		</div>
		<div class="space-y-1 sm:col-span-2">
			<div class="flex items-center justify-between">
				<label for="seo-description" class={labelClass}>Meta Description</label>
				<span class="font-mono text-[10.5px] text-muted">{seo.description.length}/320</span>
			</div>
			<textarea id="seo-description" rows="2" maxlength="320" bind:value={seo.description} class={inputClass}></textarea>
		</div>
		<div class="space-y-1">
			<label for="seo-author" class={labelClass}>Author</label>
			<input id="seo-author" type="text" maxlength="100" bind:value={seo.author} class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-site-url" class={labelClass}>Canonical Site URL</label>
			<input id="seo-site-url" type="url" maxlength="1000" bind:value={seo.siteUrl} placeholder={siteUrl || 'https://example.com'} class={monoInputClass} />
		</div>
		<div class="space-y-1 sm:col-span-2">
			<label for="seo-security-email" class={labelClass}>Security Contact Email</label>
			<input id="seo-security-email" type="email" maxlength="200" bind:value={seo.securityEmail} placeholder="security@example.com" class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-locale" class={labelClass}>Locale (BCP 47)</label>
			<input id="seo-locale" type="text" maxlength="32" bind:value={seo.locale} placeholder="en-IN" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-language" class={labelClass}>RSS Language</label>
			<input id="seo-language" type="text" maxlength="32" bind:value={seo.language} placeholder="en-in" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-currency" class={labelClass}>Currency Code</label>
			<input id="seo-currency" type="text" maxlength="8" bind:value={seo.currency} placeholder="INR" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-currency-symbol" class={labelClass}>Currency Symbol</label>
			<input id="seo-currency-symbol" type="text" maxlength="8" bind:value={seo.currencySymbol} placeholder="₹" class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-preferred-languages" class={labelClass}>Preferred Languages (security.txt)</label>
			<input id="seo-preferred-languages" type="text" maxlength="64" bind:value={seo.preferredLanguages} placeholder="en" class={monoInputClass} />
		</div>
		<div class="space-y-1">
			<label for="seo-security-expires" class={labelClass}>security.txt Expires (ISO 8601)</label>
			<input id="seo-security-expires" type="text" maxlength="64" bind:value={seo.securityExpires} placeholder="2027-12-31T00:00:00.000Z" class={monoInputClass} />
		</div>
	</div>

	<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
		<div>
			<label for="seo-robots-allow" class="cursor-pointer text-sm font-medium text-text">Allow search engine indexing (public website)</label>
			<p class="text-[11px] text-muted">Controls robots meta and robots.txt on the public website. The CMS itself is always excluded from search engines.</p>
		</div>
		<Switch id="seo-robots-allow" bind:checked={seo.robotsAllow} ariaLabel="Allow search engine indexing" />
	</div>

	<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
		<div>
			<label for="seo-agent-bridge" class="cursor-pointer text-sm font-medium text-text">Enable browser agent bridge</label>
			<p class="text-[11px] text-muted">Lazy-load experimental browser agent tools on the public website. Keep off for the leanest page load.</p>
		</div>
		<Switch id="seo-agent-bridge" bind:checked={seo.agentBridgeEnabled} ariaLabel="Enable browser agent bridge" />
	</div>
</div>
