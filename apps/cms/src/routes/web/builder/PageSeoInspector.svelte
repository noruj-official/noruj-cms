<script lang="ts">
	import { Lock, Wand2 } from '@lucide/svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import {
		PAGE_SCHEMA_TYPES,
		RESERVED_PAGE_SLUGS,
		SYSTEM_PAGE_SLUGS,
		isValidPageSlug,
		slugifyPageTitle,
		type PageSchemaType,
		type SitePageSeo
	} from '#ui/blocks.js';
	import { inputClass, labelClass, monoInputClass } from '../content-editor/styles.js';

	interface Props {
		title: string;
		slug: string;
		description: string;
		showInNav: boolean;
		sortOrder: number;
		seo: SitePageSeo;
		isSystem?: boolean;
		siteHost?: string;
		onUpdate: (patch: {
			title?: string;
			slug?: string;
			description?: string;
			showInNav?: boolean;
			sortOrder?: number;
			seo?: SitePageSeo;
		}) => void;
	}

	let {
		title,
		slug,
		description,
		showInNav,
		sortOrder,
		seo,
		isSystem = false,
		siteHost = 'yoursite.com',
		onUpdate
	}: Props = $props();

	const schemaOptions = PAGE_SCHEMA_TYPES.map((t) => ({ value: t, label: t }));

	const isProtectedSystem = $derived(isSystem || SYSTEM_PAGE_SLUGS.has(slug));
	const routePath = $derived(slug === 'home' ? '/' : `/${slug || 'page'}`);

	const slugInvalid = $derived(
		!isProtectedSystem && slug.length > 0 && !isValidPageSlug(slug)
	);
	const slugReserved = $derived(!isProtectedSystem && RESERVED_PAGE_SLUGS.has(slug));

	const previewTitle = $derived((seo.title.trim() || title.trim() || 'Untitled page').slice(0, 70));
	const previewDesc = $derived(
		(seo.description.trim() || description.trim() || 'Add a meta description to control how this page appears in search results.').slice(0, 160)
	);
	const previewUrl = $derived(
		seo.canonical.trim() || `https://${siteHost}${routePath}`
	);

	function updateSeo(patch: Partial<SitePageSeo>) {
		onUpdate({ seo: { ...seo, ...patch } });
	}
</script>

<div class="flex flex-col">
	<div class="border-b border-border px-4 py-3">
		<h3 class="text-xs font-semibold text-text">Page Settings</h3>
		<p class="mt-0.5 text-[11px] text-muted">Routing, navigation, and search metadata.</p>
	</div>

	<div class="flex flex-col gap-5 p-4">

	<!-- Basic Metadata -->
	<section class="space-y-3">
		<div class="space-y-1">
			<label for="page-title" class={labelClass}>Page title</label>
			<input
				id="page-title"
				type="text"
				value={title}
				oninput={(e) => onUpdate({ title: e.currentTarget.value })}
				placeholder="Untitled page"
				class={inputClass}
			/>
		</div>

		<div class="space-y-1">
			<div class="flex items-center justify-between gap-2">
				<label for="page-slug" class={labelClass}>URL slug</label>
				{#if isProtectedSystem}
					<span class="inline-flex items-center gap-1 rounded bg-surface-alt px-1.5 py-0.5 text-[10px] font-medium text-muted">
						<Lock size={9} aria-hidden="true" />
						Protected
					</span>
				{:else}
					<button
						type="button"
						onclick={() => onUpdate({ slug: slugifyPageTitle(title) })}
						class="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-accent transition-colors hover:bg-accent-soft"
						title="Generate slug from title"
					>
						<Wand2 size={10} aria-hidden="true" />
						Auto-slug
					</button>
				{/if}
			</div>
			<div
				class={[
					'flex items-center overflow-hidden rounded-lg border border-border bg-surface',
					isProtectedSystem ? 'opacity-70' : 'focus-within:border-accent'
				]}
			>
				<span class="border-r border-border bg-surface-alt px-2 py-2 font-mono text-xs text-muted">/</span>
				<input
					id="page-slug"
					type="text"
					value={slug === 'home' && isProtectedSystem ? '' : slug}
					disabled={isProtectedSystem}
					oninput={(e) => onUpdate({ slug: slugifyPageTitle(e.currentTarget.value) })}
					placeholder={slug === 'home' && isProtectedSystem ? '(root home route)' : 'my-page'}
					class={[monoInputClass, 'rounded-none border-0 focus:border-0 disabled:cursor-not-allowed disabled:bg-surface-alt/40']}
				/>
			</div>
			{#if isProtectedSystem}
				<p class="text-[11px] text-muted">System route managed by the Website project ({routePath}).</p>
			{:else if slugReserved}
				<p class="text-[11px] text-red-600 dark:text-red-400">Reserved route — choose another slug.</p>
			{:else if slugInvalid}
				<p class="text-[11px] text-red-600 dark:text-red-400">Use lowercase letters, numbers, and hyphens.</p>
			{/if}
		</div>

		<div class="space-y-1">
			<label for="page-desc" class={labelClass}>Short description</label>
			<textarea
				id="page-desc"
				rows={2}
				value={description}
				oninput={(e) => onUpdate({ description: e.currentTarget.value })}
				placeholder="Brief summary of this page..."
				class={[inputClass, 'resize-y']}
			></textarea>
		</div>

		<div class="flex flex-col gap-2.5 rounded-xl border border-border bg-surface-alt/50 p-3">
			<label class="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-text">
				<span>Show in navigation</span>
				<Switch
					bind:checked={() => showInNav, (v) => onUpdate({ showInNav: v })}
					ariaLabel="Show page in navigation bar"
					id="page-show-nav"
				/>
			</label>
			<div class="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
				<label for="page-sort-order" class="text-xs text-muted">Nav order</label>
				<input
					id="page-sort-order"
					type="number"
					value={sortOrder}
					oninput={(e) => {
						const parsed = Number.parseInt(e.currentTarget.value, 10);
						onUpdate({ sortOrder: Number.isFinite(parsed) ? parsed : 0 });
					}}
					class="w-20 rounded-md border border-border bg-surface px-2 py-1 text-right font-mono text-xs text-text focus:border-accent focus:outline-none"
				/>
			</div>
		</div>
	</section>

	<hr class="border-border" />

	<!-- SEO Metadata -->
	<section class="space-y-3">
		<span class="block font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
			Search &amp; Social (SEO)
		</span>

		<!-- Compact Google Search Snippet Preview -->
		<div class="rounded-xl border border-border bg-surface p-3">
			<p class="truncate font-mono text-[10px] text-muted">{previewUrl}</p>
			<p class="mt-0.5 truncate text-[13px] font-medium text-[#1a0dab] dark:text-[#8ab4f8]">
				{previewTitle}
			</p>
			<p class="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">
				{previewDesc}
			</p>
		</div>

		<div class="space-y-1">
			<div class="flex items-center justify-between">
				<label for="seo-title" class={labelClass}>SEO title</label>
				<span class={['font-mono text-[10px]', seo.title.length > 60 ? 'text-amber-600 dark:text-amber-400' : 'text-muted']}>
					{seo.title.length}/60
				</span>
			</div>
			<input
				id="seo-title"
				type="text"
				value={seo.title}
				oninput={(e) => updateSeo({ title: e.currentTarget.value })}
				placeholder={title || 'Defaults to page title'}
				class={inputClass}
			/>
		</div>

		<div class="space-y-1">
			<div class="flex items-center justify-between">
				<label for="seo-desc" class={labelClass}>Meta description</label>
				<span class={['font-mono text-[10px]', seo.description.length > 160 ? 'text-amber-600 dark:text-amber-400' : 'text-muted']}>
					{seo.description.length}/160
				</span>
			</div>
			<textarea
				id="seo-desc"
				rows={3}
				value={seo.description}
				oninput={(e) => updateSeo({ description: e.currentTarget.value })}
				placeholder={description || 'Summary for search engines and social cards'}
				class={[inputClass, 'resize-y']}
			></textarea>
		</div>

		<div class="space-y-1">
			<label for="seo-canonical" class={labelClass}>Canonical URL</label>
			<input
				id="seo-canonical"
				type="url"
				value={seo.canonical}
				oninput={(e) => updateSeo({ canonical: e.currentTarget.value })}
				placeholder="https://..."
				class={monoInputClass}
			/>
		</div>

		<div class="space-y-1">
			<label for="seo-og-image" class={labelClass}>OG image URL</label>
			<input
				id="seo-og-image"
				type="text"
				value={seo.ogImageUrl}
				oninput={(e) => updateSeo({ ogImageUrl: e.currentTarget.value })}
				placeholder="/media/... or https://..."
				class={monoInputClass}
			/>
		</div>

		<div class="space-y-1">
			<label for="seo-schema" class={labelClass}>JSON-LD schema type</label>
			<Select
				id="seo-schema"
				value={seo.schemaType}
				options={schemaOptions}
				ariaLabel="JSON-LD schema type"
				onValueChange={(v) => updateSeo({ schemaType: v as PageSchemaType })}
				class="w-full"
			/>
		</div>

		<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
			<span>
				<span class="block font-medium">Hide from search (noindex)</span>
				<span class="block text-[10px] text-muted">Adds noindex meta tag &amp; omits from sitemap</span>
			</span>
			<Switch
				bind:checked={() => seo.noindex, (v) => updateSeo({ noindex: v })}
				ariaLabel="Hide page from search engines"
				id="seo-noindex"
			/>
		</label>
	</section>
	</div>
</div>
