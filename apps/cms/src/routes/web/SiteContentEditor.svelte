<script lang="ts">
	import {
		Check,
		Globe,
		Home,
		Image,
		Loader2,
		PanelTop,
		RotateCcw,
		Save,
		User,
		Video
	} from '@lucide/svelte';
	import { Tabs } from 'bits-ui';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import { sanitizeSiteContent, type SiteContent } from '#lib/site-content.js';
	import AboutSection from './content-editor/AboutSection.svelte';
	import BrandSection from './content-editor/BrandSection.svelte';
	import ChromeSection from './content-editor/ChromeSection.svelte';
	import HomeSection from './content-editor/HomeSection.svelte';
	import SocialSeoSection from './content-editor/SocialSeoSection.svelte';
	import VideosLabSection from './content-editor/VideosLabSection.svelte';

	type TabId = 'brand' | 'chrome' | 'home' | 'about' | 'videos-lab' | 'social-seo';

	const TAB_ITEMS: { id: TabId; label: string; icon: typeof Image }[] = [
		{ id: 'brand', label: 'Brand & Logo', icon: Image },
		{ id: 'chrome', label: 'Header & Footer', icon: PanelTop },
		{ id: 'home', label: 'Home Page', icon: Home },
		{ id: 'about', label: 'About Page', icon: User },
		{ id: 'videos-lab', label: 'Videos & Lab', icon: Video },
		{ id: 'social-seo', label: 'Social & SEO', icon: Globe }
	];

	let {
		initialContent,
		siteHost,
		siteUrl,
		youtubeHandle = '',
		onManageYouTube,
		onSaved
	}: {
		initialContent: SiteContent;
		siteHost: string;
		siteUrl: string;
		youtubeHandle?: string;
		onManageYouTube: () => void;
		onSaved: (content: SiteContent) => void;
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

	export function hasChanges() { return isDirty; }
	export function isSaving() { return saving; }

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
			onSaved(next);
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
</script>

<section
	id="site-content"
	aria-labelledby="site-content-title"
	class="rounded-xl border border-border bg-surface shadow-xs"
>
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
			<Tabs.List class="grid grid-cols-2 items-center gap-1 sm:grid-cols-3" aria-label="Site content sections">
				{#each TAB_ITEMS as item (item.id)}
					{const Icon = $derived(item.icon)}
					<Tabs.Trigger
						value={item.id}
						class="inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-1 sm:px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none data-[state=active]:border-accent data-[state=active]:text-text"
						data-testid="content-tab-{item.id}"
					>
						<Icon size={13} aria-hidden="true" />
						{item.label}
					</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</div>

		<Tabs.Content value="brand" class="space-y-5 p-5">
			<BrandSection bind:brand={draft.brand} />
		</Tabs.Content>

		<Tabs.Content value="chrome" class="space-y-6 p-5">
			<ChromeSection bind:header={draft.header} bind:footer={draft.footer} />
		</Tabs.Content>

		<Tabs.Content value="home" class="space-y-5 p-5">
			<HomeSection bind:home={draft.home} />
		</Tabs.Content>

		<Tabs.Content value="about" class="space-y-5 p-5">
			<AboutSection bind:about={draft.about} />
		</Tabs.Content>

		<Tabs.Content value="videos-lab" class="space-y-6 p-5">
			<VideosLabSection bind:videos={draft.videos} bind:lab={draft.lab} {youtubeHandle} {onManageYouTube} />
		</Tabs.Content>

		<Tabs.Content value="social-seo" class="space-y-6 p-5">
			<SocialSeoSection bind:social={draft.social} bind:seo={draft.seo} {siteUrl} {onManageYouTube} />
		</Tabs.Content>
	</Tabs.Root>

	<div class="flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-border bg-surface px-5 py-3.5">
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
