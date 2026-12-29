<script lang="ts">
	import { Tabs } from 'bits-ui';
	import {
		ArrowDown,
		ArrowUp,
		Check,
		CheckCircle2,
		Hash,
		Plus,
		Trash2,
		AlertCircle
	} from '@lucide/svelte';
	import HeaderVariantPreview from '#ui/components/HeaderVariantPreview.svelte';
	import FooterVariantPreview from '#ui/components/FooterVariantPreview.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import {
		FEATURE_ICON_NAMES,
		FOOTER_VARIANTS,
		HEADER_VARIANTS,
		extractYouTubeId,
		makeBlockId,
		sanitizeAnchorId,
		type BlockSpacing,
		type BlockSurface,
		type PageBlock
	} from '#ui/blocks.js';
	import {
		CUSTOM_BLOCK_SNIPPETS,
		countCustomNodes,
		validateCustomNodes
	} from '#ui/custom-blocks.js';
	import { inputClass, labelClass, monoInputClass } from '../content-editor/styles.js';

	import { spacingLabels } from '#ui/page-review.js';
	import type { FormRecord } from '#ui/forms.js';
	import CustomNodeEditor from './CustomNodeEditor.svelte';

	interface Props {
		block: PageBlock;
		availableForms?: FormRecord[];
		siteNavLinks?: Array<{ label: string; href: string }>;
		selectedCustomNodeId?: string | null;
		onSelectCustomNode?: (nodeId: string | null) => void;
		onUpdate: (next: PageBlock) => void;
	}

	let {
		block,
		availableForms = [],
		siteNavLinks = [],
		selectedCustomNodeId = null,
		onSelectCustomNode,
		onUpdate
	}: Props = $props();
	let inspectorTab = $state<'content' | 'style' | 'visibility'>('content');
	let customEditMode = $state<'visual' | 'json'>('visual');
	let customJsonDraft = $derived(block.type === 'custom' ? JSON.stringify(block.nodes, null, 2) : '');
	let customJsonError = $state('');
	let customJsonWarnings = $state<string[]>([]);

	function applyCustomJson() {
		if (block.type !== 'custom') return;
		try {
			const parsed = JSON.parse(customJsonDraft);
			if (!Array.isArray(parsed)) {
				customJsonError = 'Root JSON value must be an array of custom nodes.';
				return;
			}
			const result = validateCustomNodes(parsed);
			customJsonError = '';
			customJsonWarnings = result.warnings;
			customJsonDraft = JSON.stringify(result.nodes, null, 2);
			patch({ nodes: result.nodes });
		} catch (cause) {
			customJsonError = cause instanceof Error ? cause.message : 'Invalid JSON.';
		}
	}

	function loadCustomSnippet(snippetId: string) {
		if (block.type !== 'custom') return;
		const snippet = CUSTOM_BLOCK_SNIPPETS.find((s) => s.id === snippetId);
		if (!snippet) return;
		const cloned = structuredClone(snippet.nodes);
		customJsonDraft = JSON.stringify(cloned, null, 2);
		customJsonError = '';
		customJsonWarnings = [];
		patch({ label: snippet.label, nodes: cloned, source: 'manual' });
	}

	const spacingOptions = [
		{ value: 'none', label: '0' },
		{ value: 'compact', label: 'Compact' },
		{ value: 'sm', label: 'S' },
		{ value: 'md', label: 'M' },
		{ value: 'lg', label: 'L' }
	];

	const surfaceOptions: Array<{ value: BlockSurface; label: string; hint: string }> = [
		{ value: 'default', label: 'Default', hint: 'Page background' },
		{ value: 'muted', label: 'Muted', hint: 'Subtle tint band' },
		{ value: 'elevated', label: 'Elevated', hint: 'Surface with borders' },
		{ value: 'accent', label: 'Accent', hint: 'Soft accent wash' },
		{ value: 'transparent', label: 'Transparent', hint: 'No background fill' }
	];

	const iconOptions = FEATURE_ICON_NAMES.map((name) => ({
		value: name,
		label: name.charAt(0).toUpperCase() + name.slice(1)
	}));

	function patch<T extends PageBlock>(partial: Partial<T>) {
		onUpdate({ ...block, ...partial } as PageBlock);
	}

	function moveItem<T>(list: T[], index: number, dir: -1 | 1): T[] {
		const target = index + dir;
		if (target < 0 || target >= list.length) return list;
		const copy = list.slice();
		const [item] = copy.splice(index, 1);
		copy.splice(target, 0, item);
		return copy;
	}
</script>

<Tabs.Root bind:value={inspectorTab} class="flex flex-col">
	<Tabs.List class="sticky top-0 z-10 grid grid-cols-3 border-b border-border bg-surface px-3 pt-2">
		<Tabs.Trigger
			value="content"
			class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
		>
			Content
		</Tabs.Trigger>
		<Tabs.Trigger
			value="style"
			class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
		>
			Style
		</Tabs.Trigger>
		<Tabs.Trigger
			value="visibility"
			class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
		>
			Visibility
		</Tabs.Trigger>
	</Tabs.List>

	<Tabs.Content value="content" class="flex flex-col gap-5 p-4 outline-none">
	<!-- Block-specific editors -->
	{#if block.type === 'header'}
		<div class="space-y-4">
			<div class="rounded-xl border border-accent/25 bg-accent-soft/35 px-3 py-2 text-[11px] leading-snug text-text">
				<strong class="font-semibold">Global component.</strong> Headers belong in
				<code class="rounded bg-surface px-1 font-mono text-[10px]">_header</code> and replace the default site header on every page once published.
			</div>
			<div class="space-y-2">
				<span class={labelClass}>Header Variant</span>
				<div class="grid gap-2" role="radiogroup" aria-label="Header variant">
					{#each HEADER_VARIANTS as preset (preset.id)}
						{const selected = $derived(block.variant === preset.id)}
						<button
							type="button"
							role="radio"
							aria-checked={selected}
							onclick={() => patch({ variant: preset.id })}
							class={[
								'flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2 text-left transition-all',
								selected
									? 'border-accent bg-accent-soft/35 ring-1 ring-accent/30'
									: 'border-border bg-surface hover:border-border-strong'
							]}
						>
							<HeaderVariantPreview variant={preset.id} />
							<div class="flex items-center justify-between gap-2 px-0.5">
								<span class="flex items-center gap-1.5 text-[11px] font-semibold text-text">
									<span>{preset.name}</span>
									<span class="rounded bg-surface-alt px-1.5 py-0.5 font-mono text-[9px] font-medium text-muted">
										{preset.reference}
									</span>
								</span>
								{#if selected}
									<Check size={12} class="text-accent" aria-hidden="true" />
								{/if}
							</div>
						</button>
					{/each}
				</div>
			</div>

			<div class="space-y-2.5">
				<div class="space-y-1">
					<label for="blk-header-brand" class={labelClass}>Brand Name Override</label>
					<input
						id="blk-header-brand"
						type="text"
						maxlength="80"
						value={block.brandName}
						oninput={(e) => patch({ brandName: e.currentTarget.value })}
						placeholder="Uses site brand name if empty"
						class={inputClass}
					/>
				</div>
				<div class="space-y-1">
					<label for="blk-header-logo" class={labelClass}>Logo Image URL Override</label>
					<input
						id="blk-header-logo"
						type="text"
						value={block.logoUrl}
						oninput={(e) => patch({ logoUrl: e.currentTarget.value })}
						placeholder="https://… or /api/public/brand-assets/…"
						class={monoInputClass}
					/>
				</div>
			</div>

			<div class="grid gap-2 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="blk-header-sec-label" class={labelClass}>Secondary Action</label>
					<input
						id="blk-header-sec-label"
						type="text"
						maxlength="48"
						value={block.secondaryLabel}
						oninput={(e) => patch({ secondaryLabel: e.currentTarget.value })}
						placeholder="Log in"
						class={inputClass}
					/>
				</div>
				<div class="space-y-1">
					<label for="blk-header-sec-href" class={labelClass}>Secondary URL</label>
					<input
						id="blk-header-sec-href"
						type="text"
						value={block.secondaryHref}
						oninput={(e) => patch({ secondaryHref: e.currentTarget.value })}
						placeholder="/about"
						class={monoInputClass}
					/>
				</div>
				<div class="space-y-1">
					<label for="blk-header-pri-label" class={labelClass}>Primary CTA</label>
					<input
						id="blk-header-pri-label"
						type="text"
						maxlength="48"
						value={block.primaryLabel}
						oninput={(e) => patch({ primaryLabel: e.currentTarget.value })}
						placeholder="Sign up"
						class={inputClass}
					/>
				</div>
				<div class="space-y-1">
					<label for="blk-header-pri-href" class={labelClass}>Primary URL</label>
					<input
						id="blk-header-pri-href"
						type="text"
						value={block.primaryHref}
						oninput={(e) => patch({ primaryHref: e.currentTarget.value })}
						placeholder="/about"
						class={monoInputClass}
					/>
				</div>
			</div>

			<div class="space-y-2 rounded-xl border border-border bg-surface-alt/30 p-3">
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Use site navigation</span>
					<Switch
						bind:checked={() => block.useSiteNav, (v) => patch({ useSiteNav: v })}
						ariaLabel="Use site navigation links"
					/>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Theme toggle</span>
					<Switch
						bind:checked={() => block.showThemeToggle, (v) => patch({ showThemeToggle: v })}
						ariaLabel="Show theme toggle"
					/>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Show search</span>
					<Switch
						bind:checked={() => block.showSearch, (v) => patch({ showSearch: v })}
						ariaLabel="Show search icon"
					/>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Show backdrop</span>
					<Switch
						bind:checked={() => block.showBackdrop, (v) => patch({ showBackdrop: v })}
						ariaLabel="Show styled backdrop"
					/>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Show border line</span>
					<Switch
						bind:checked={() => block.showBorder, (v) => patch({ showBorder: v })}
						ariaLabel="Show header border line"
					/>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Sticky on scroll</span>
					<Switch
						bind:checked={() => block.sticky, (v) => patch({ sticky: v })}
						ariaLabel="Sticky header on scroll"
					/>
				</div>
			</div>

			<div class="space-y-2">
				<div class="flex items-center justify-between">
					<span class={labelClass}>
						{block.useSiteNav ? 'Active Site Links' : `Navigation Links (${block.navItems.length})`}
					</span>
					{#if block.useSiteNav}
						<button
							type="button"
							onclick={() => {
								const seed = siteNavLinks.length > 0 ? siteNavLinks : block.navItems;
								patch({
									useSiteNav: false,
									navItems: seed.map((it) => ({
										id: makeBlockId('nav'),
										label: it.label,
										href: it.href
									}))
								});
							}}
							class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-accent/40 bg-accent-soft/50 px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
						>
							Customize links
						</button>
					{:else}
						<button
							type="button"
							onclick={() =>
								patch({
									navItems: [
										...block.navItems,
										{ id: makeBlockId('nav'), label: 'New link', href: '/' }
									]
								})}
							class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-medium text-text hover:bg-surface-alt"
						>
							<Plus size={11} aria-hidden="true" />
							Add
						</button>
					{/if}
				</div>
				{#if block.useSiteNav}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/35 p-2.5">
						<p class="text-[10.5px] leading-snug text-muted">
							Synced with your site routes. Click <strong>Customize links</strong> to rename, reorder, remove, or add links right here.
						</p>
						{#if siteNavLinks.length > 0}
							<div class="flex flex-wrap gap-1.5">
								{#each siteNavLinks as sl (`${sl.label}:${sl.href}`)}
									<span class="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-text">
										{sl.label}
									</span>
								{/each}
							</div>
						{/if}
					</div>
				{:else}
				<div class="space-y-1.5">
					{#each block.navItems as navItem, idx (navItem.id)}
						<div class="flex items-center gap-1.5 rounded-lg border border-border bg-surface p-1.5">
							<input
								type="text"
								maxlength="48"
								value={navItem.label}
								aria-label="Nav item label {idx + 1}"
								oninput={(e) => {
									const next = block.navItems.slice();
									next[idx] = { ...navItem, label: e.currentTarget.value };
									patch({ navItems: next });
								}}
								placeholder="Label"
								class="min-w-0 flex-1 rounded border border-border bg-surface-alt/40 px-2 py-1 text-[11px] text-text focus:border-accent focus:outline-none"
							/>
							<input
								type="text"
								value={navItem.href}
								aria-label="Nav item URL {idx + 1}"
								oninput={(e) => {
									const next = block.navItems.slice();
									next[idx] = { ...navItem, href: e.currentTarget.value };
									patch({ navItems: next });
								}}
								placeholder="/path"
								class="min-w-0 flex-1 rounded border border-border bg-surface-alt/40 px-2 py-1 font-mono text-[11px] text-text focus:border-accent focus:outline-none"
							/>
							<button
								type="button"
								disabled={idx === 0}
								aria-label="Move nav link up"
								onclick={() => patch({ navItems: moveItem(block.navItems, idx, -1) })}
								class="cursor-pointer rounded p-1 text-muted hover:text-text disabled:opacity-30"
							>
								<ArrowUp size={11} aria-hidden="true" />
							</button>
							<button
								type="button"
								disabled={idx === block.navItems.length - 1}
								aria-label="Move nav link down"
								onclick={() => patch({ navItems: moveItem(block.navItems, idx, 1) })}
								class="cursor-pointer rounded p-1 text-muted hover:text-text disabled:opacity-30"
							>
								<ArrowDown size={11} aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label="Remove nav link"
								onclick={() => patch({ navItems: block.navItems.filter((_, i) => i !== idx) })}
								class="cursor-pointer rounded p-1 text-muted hover:text-red-600"
							>
								<Trash2 size={11} aria-hidden="true" />
							</button>
						</div>
					{/each}
				</div>
				{/if}
			</div>
		</div>
	{:else if block.type === 'footer'}
		<div class="space-y-4">
			<div class="rounded-xl border border-accent/25 bg-accent-soft/35 px-3 py-2 text-[11px] leading-snug text-text">
				<strong class="font-semibold">Global component.</strong> Footers belong in
				<code class="rounded bg-surface px-1 font-mono text-[10px]">_footer</code> and replace the default site footer on every page once published.
			</div>
			<div class="space-y-2">
				<span class={labelClass}>Footer Variant</span>
				<div class="grid gap-2" role="radiogroup" aria-label="Footer variant">
					{#each FOOTER_VARIANTS as preset (preset.id)}
						{const selected = $derived(block.variant === preset.id)}
						<button
							type="button"
							role="radio"
							aria-checked={selected}
							onclick={() => patch({ variant: preset.id })}
							class={[
								'flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2 text-left transition-all',
								selected
									? 'border-accent bg-accent-soft/35 ring-1 ring-accent/30'
									: 'border-border bg-surface hover:border-border-strong'
							]}
						>
							<FooterVariantPreview variant={preset.id} />
							<div class="flex items-center justify-between gap-2 px-0.5">
								<span class="flex items-center gap-1.5 text-[11px] font-semibold text-text">
									<span>{preset.name}</span>
									<span class="rounded bg-surface-alt px-1.5 py-0.5 font-mono text-[9px] font-medium text-muted">
										{preset.reference}
									</span>
								</span>
								{#if selected}
									<Check size={12} class="text-accent" aria-hidden="true" />
								{/if}
							</div>
						</button>
					{/each}
				</div>
			</div>

			<div class="space-y-2.5">
				<div class="space-y-1">
					<label for="blk-footer-brand" class={labelClass}>Brand Name Override</label>
					<input
						id="blk-footer-brand"
						type="text"
						maxlength="80"
						value={block.brandName}
						oninput={(e) => patch({ brandName: e.currentTarget.value })}
						placeholder="Uses site brand name if empty"
						class={inputClass}
					/>
				</div>
				<div class="space-y-1">
					<label for="blk-footer-tagline" class={labelClass}>Tagline / Description</label>
					<textarea
						id="blk-footer-tagline"
						rows="2"
						maxlength="200"
						value={block.tagline}
						oninput={(e) => patch({ tagline: e.currentTarget.value })}
						placeholder="Short description about your brand…"
						class={inputClass}
					></textarea>
				</div>
				<div class="space-y-1">
					<label for="blk-footer-copy" class={labelClass}>Copyright</label>
					<input
						id="blk-footer-copy"
						type="text"
						maxlength="200"
						value={block.copyright}
						oninput={(e) => patch({ copyright: e.currentTarget.value })}
						placeholder={'© {year} Your Brand. All rights reserved.'}
						class={inputClass}
					/>
				</div>
				<div class="space-y-1">
					<label for="blk-footer-note" class={labelClass}>Bottom-right Note (optional)</label>
					<input
						id="blk-footer-note"
						type="text"
						maxlength="120"
						value={block.rightNote}
						oninput={(e) => patch({ rightNote: e.currentTarget.value })}
						placeholder="e.g. Built with care"
						class={inputClass}
					/>
				</div>
			</div>

			<div class="space-y-2 rounded-xl border border-border bg-surface-alt/30 p-3">
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Show social icons</span>
					<Switch
						bind:checked={() => block.showSocial, (v) => patch({ showSocial: v })}
						ariaLabel="Show social icons"
					/>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-xs font-medium text-text">Top border line</span>
					<Switch
						bind:checked={() => block.showTopBorder, (v) => patch({ showTopBorder: v })}
						ariaLabel="Show top border above footer"
					/>
				</div>
				{#if block.variant === 'editorial-watermark'}
					<div class="flex items-center justify-between">
						<span class="text-xs font-medium text-text">Oversized watermark</span>
						<Switch
							bind:checked={() => block.showWatermark, (v) => patch({ showWatermark: v })}
							ariaLabel="Show oversized brand watermark"
						/>
					</div>
				{/if}
			</div>

			<div class="space-y-2.5">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Link Columns ({block.columns.length}/6)</span>
					<button
						type="button"
						disabled={block.columns.length >= 6}
						onclick={() =>
							patch({
								columns: [
									...block.columns,
									{
										id: makeBlockId('col'),
										heading: 'Section',
										links: [{ id: makeBlockId('lnk'), label: 'Link', href: '/' }]
									}
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-medium text-text hover:bg-surface-alt disabled:opacity-45"
					>
						<Plus size={11} aria-hidden="true" />
						Column
					</button>
				</div>
				<div class="space-y-2.5">
					{#each block.columns as col, colIdx (col.id)}
						<div class="space-y-2 rounded-xl border border-border bg-surface p-2.5">
							<div class="flex items-center gap-1.5">
								<input
									type="text"
									maxlength="48"
									value={col.heading}
									aria-label="Column heading {colIdx + 1}"
									oninput={(e) => {
										const next = block.columns.slice();
										next[colIdx] = { ...col, heading: e.currentTarget.value };
										patch({ columns: next });
									}}
									class="min-w-0 flex-1 rounded border border-border bg-surface-alt/40 px-2 py-1 text-xs font-semibold text-text focus:border-accent focus:outline-none"
								/>
								<button
									type="button"
									aria-label="Add link to {col.heading}"
									onclick={() => {
										const next = block.columns.slice();
										next[colIdx] = {
											...col,
											links: [...col.links, { id: makeBlockId('lnk'), label: 'Link', href: '/' }]
										};
										patch({ columns: next });
									}}
									class="cursor-pointer rounded border border-border bg-surface px-1.5 py-1 text-[10px] font-medium text-text hover:bg-surface-alt"
								>
									+ Link
								</button>
								<button
									type="button"
									aria-label="Remove column {col.heading}"
									onclick={() => patch({ columns: block.columns.filter((_, i) => i !== colIdx) })}
									class="cursor-pointer rounded p-1 text-muted hover:text-red-600"
								>
									<Trash2 size={11} aria-hidden="true" />
								</button>
							</div>
							<div class="space-y-1">
								{#each col.links as lnk, lnkIdx (lnk.id)}
									<div class="flex items-center gap-1">
										<input
											type="text"
											maxlength="48"
											value={lnk.label}
											placeholder="Label"
											oninput={(e) => {
												const nextCols = block.columns.slice();
												const nextLinks = col.links.slice();
												nextLinks[lnkIdx] = { ...lnk, label: e.currentTarget.value };
												nextCols[colIdx] = { ...col, links: nextLinks };
												patch({ columns: nextCols });
											}}
											class="min-w-0 flex-1 rounded border border-border bg-surface-alt/30 px-1.5 py-1 text-[11px] text-text focus:border-accent focus:outline-none"
										/>
										<input
											type="text"
											value={lnk.href}
											placeholder="/path"
											oninput={(e) => {
												const nextCols = block.columns.slice();
												const nextLinks = col.links.slice();
												nextLinks[lnkIdx] = { ...lnk, href: e.currentTarget.value };
												nextCols[colIdx] = { ...col, links: nextLinks };
												patch({ columns: nextCols });
											}}
											class="min-w-0 flex-1 rounded border border-border bg-surface-alt/30 px-1.5 py-1 font-mono text-[10.5px] text-text focus:border-accent focus:outline-none"
										/>
										<button
											type="button"
											aria-label="Remove link"
											onclick={() => {
												const nextCols = block.columns.slice();
												nextCols[colIdx] = { ...col, links: col.links.filter((_, i) => i !== lnkIdx) };
												patch({ columns: nextCols });
											}}
											class="cursor-pointer rounded p-1 text-muted hover:text-red-600"
										>
											<Trash2 size={10} aria-hidden="true" />
										</button>
									</div>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			</div>
		</div>
	{:else if block.type === 'hero'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Variant</span>
				<ToggleGroup
					value={block.variant}
					options={[
						{ value: 'centered', label: 'Centered' },
						{ value: 'split', label: 'Split' },
						{ value: 'minimal', label: 'Minimal' }
					]}
					ariaLabel="Hero variant"
					onValueChange={(v) => patch({ variant: v as 'centered' | 'split' | 'minimal' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-hero-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-hero-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-hero-headline" class={labelClass}>Headline</label>
				<textarea id="blk-hero-headline" rows={2} value={block.headline} oninput={(e) => patch({ headline: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<label for="blk-hero-subtitle" class={labelClass}>Subtitle</label>
				<textarea id="blk-hero-subtitle" rows={3} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-hero-p-lbl" class={labelClass}>Primary label</label>
					<input id="blk-hero-p-lbl" type="text" value={block.primaryLabel} oninput={(e) => patch({ primaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-hero-p-href" class={labelClass}>Primary link</label>
					<input id="blk-hero-p-href" type="text" value={block.primaryHref} oninput={(e) => patch({ primaryHref: e.currentTarget.value })} placeholder="/lab" class={monoInputClass} />
				</div>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-hero-s-lbl" class={labelClass}>Secondary label</label>
					<input id="blk-hero-s-lbl" type="text" value={block.secondaryLabel} oninput={(e) => patch({ secondaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-hero-s-href" class={labelClass}>Secondary link</label>
					<input id="blk-hero-s-href" type="text" value={block.secondaryHref} oninput={(e) => patch({ secondaryHref: e.currentTarget.value })} placeholder="/about" class={monoInputClass} />
				</div>
			</div>
			{#if block.variant === 'split'}
				<div class="space-y-1">
					<label for="blk-hero-img" class={labelClass}>Image URL</label>
					<input id="blk-hero-img" type="text" value={block.imageUrl} oninput={(e) => patch({ imageUrl: e.currentTarget.value })} placeholder="https://... or /media/..." class={monoInputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-hero-alt" class={labelClass}>Image alt text</label>
					<input id="blk-hero-alt" type="text" value={block.imageAlt} oninput={(e) => patch({ imageAlt: e.currentTarget.value })} class={inputClass} />
				</div>
			{/if}
		</div>

	{:else if block.type === 'rich_text'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-rt-heading" class={labelClass}>Heading</label>
				<input id="blk-rt-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Max width</span>
				<ToggleGroup
					value={block.maxWidth}
					options={[
						{ value: 'narrow', label: 'Narrow' },
						{ value: 'normal', label: 'Normal' },
						{ value: 'wide', label: 'Wide' }
					]}
					ariaLabel="Rich text max width"
					onValueChange={(v) => patch({ maxWidth: v as 'narrow' | 'normal' | 'wide' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-rt-body" class={labelClass}>Markdown body</label>
				<textarea id="blk-rt-body" rows={10} value={block.body} oninput={(e) => patch({ body: e.currentTarget.value })} class={[monoInputClass, 'resize-y leading-relaxed']}></textarea>
			</div>
		</div>

	{:else if block.type === 'features'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-feat-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-feat-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-feat-heading" class={labelClass}>Heading</label>
				<input id="blk-feat-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-feat-sub" class={labelClass}>Subtitle</label>
				<textarea id="blk-feat-sub" rows={2} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Columns</span>
				<ToggleGroup
					value={String(block.columns)}
					options={[
						{ value: '2', label: '2' },
						{ value: '3', label: '3' },
						{ value: '4', label: '4' }
					]}
					ariaLabel="Feature grid columns"
					onValueChange={(v) => patch({ columns: Number(v) as 2 | 3 | 4 })}
					class="w-full"
				/>
			</div>

			<div class="space-y-2 pt-2">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Items ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('feat'), icon: 'sparkles', title: 'New feature', description: 'Short explanation.' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove item" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<Select
							value={item.icon}
							options={iconOptions}
							size="sm"
							ariaLabel="Feature icon"
							onValueChange={(v) =>
								patch({
									items: block.items.map((x) => (x.id === item.id ? { ...x, icon: v } : x))
								})}
							class="w-full"
						/>
						<input
							type="text"
							value={item.title}
							placeholder="Title"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, title: val } : x)) });
							}}
							class={inputClass}
						/>
						<textarea
							rows={2}
							value={item.description}
							placeholder="Description"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, description: val } : x)) });
							}}
							class={[inputClass, 'resize-y text-xs']}
						></textarea>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'cards'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-cards-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-cards-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cards-heading" class={labelClass}>Heading</label>
				<input id="blk-cards-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cards-sub" class={labelClass}>Subtitle</label>
				<textarea id="blk-cards-sub" rows={2} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Columns</span>
				<ToggleGroup
					value={String(block.columns)}
					options={[
						{ value: '2', label: '2 Columns' },
						{ value: '3', label: '3 Columns' }
					]}
					ariaLabel="Card grid columns"
					onValueChange={(v) => patch({ columns: Number(v) === 2 ? 2 : 3 })}
					class="w-full"
				/>
			</div>

			<div class="space-y-2 pt-2">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Cards ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('card'), badge: 'New', title: 'Card title', description: 'Short summary.', href: '/lab', linkLabel: 'Explore' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove card" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input
							type="text"
							value={item.badge}
							placeholder="Badge"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, badge: val } : x)) });
							}}
							class={inputClass}
						/>
						<input
							type="text"
							value={item.title}
							placeholder="Title"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, title: val } : x)) });
							}}
							class={inputClass}
						/>
						<textarea
							rows={2}
							value={item.description}
							placeholder="Description"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, description: val } : x)) });
							}}
							class={[inputClass, 'resize-y text-xs']}
						></textarea>
						<div class="grid grid-cols-2 gap-1.5">
							<input
								type="text"
								value={item.linkLabel}
								placeholder="Link label"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, linkLabel: val } : x)) });
								}}
								class={inputClass}
							/>
							<input
								type="text"
								value={item.href}
								placeholder="/path"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, href: val } : x)) });
								}}
								class={monoInputClass}
							/>
						</div>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'split'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Media position</span>
				<ToggleGroup
					value={block.mediaPosition}
					options={[
						{ value: 'left', label: 'Left' },
						{ value: 'right', label: 'Right' }
					]}
					ariaLabel="Split media position"
					onValueChange={(v) => patch({ mediaPosition: v as 'left' | 'right' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-split-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-split-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-split-heading" class={labelClass}>Heading</label>
				<input id="blk-split-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-split-body" class={labelClass}>Body (Markdown)</label>
				<textarea id="blk-split-body" rows={5} value={block.body} oninput={(e) => patch({ body: e.currentTarget.value })} class={[monoInputClass, 'resize-y']}></textarea>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-split-cta-lbl" class={labelClass}>CTA label</label>
					<input id="blk-split-cta-lbl" type="text" value={block.ctaLabel} oninput={(e) => patch({ ctaLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-split-cta-href" class={labelClass}>CTA link</label>
					<input id="blk-split-cta-href" type="text" value={block.ctaHref} oninput={(e) => patch({ ctaHref: e.currentTarget.value })} placeholder="/lab" class={monoInputClass} />
				</div>
			</div>
			<div class="space-y-1">
				<label for="blk-split-img" class={labelClass}>Image URL</label>
				<input id="blk-split-img" type="text" value={block.imageUrl} oninput={(e) => patch({ imageUrl: e.currentTarget.value })} placeholder="https://... or /media/..." class={monoInputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-split-alt" class={labelClass}>Image alt text</label>
				<input id="blk-split-alt" type="text" value={block.imageAlt} oninput={(e) => patch({ imageAlt: e.currentTarget.value })} class={inputClass} />
			</div>
		</div>

	{:else if block.type === 'cta'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Banner style</span>
				<ToggleGroup
					value={block.style}
					options={[
						{ value: 'surface', label: 'Surface' },
						{ value: 'accent', label: 'Accent' },
						{ value: 'outline', label: 'Outline' }
					]}
					ariaLabel="CTA style"
					onValueChange={(v) => patch({ style: v as 'surface' | 'accent' | 'outline' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-cta-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-cta-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cta-heading" class={labelClass}>Heading</label>
				<input id="blk-cta-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cta-body" class={labelClass}>Body</label>
				<textarea id="blk-cta-body" rows={3} value={block.body} oninput={(e) => patch({ body: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-cta-p-lbl" class={labelClass}>Primary label</label>
					<input id="blk-cta-p-lbl" type="text" value={block.primaryLabel} oninput={(e) => patch({ primaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-cta-p-href" class={labelClass}>Primary link</label>
					<input id="blk-cta-p-href" type="text" value={block.primaryHref} oninput={(e) => patch({ primaryHref: e.currentTarget.value })} class={monoInputClass} />
				</div>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-cta-s-lbl" class={labelClass}>Secondary label</label>
					<input id="blk-cta-s-lbl" type="text" value={block.secondaryLabel} oninput={(e) => patch({ secondaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-cta-s-href" class={labelClass}>Secondary link</label>
					<input id="blk-cta-s-href" type="text" value={block.secondaryHref} oninput={(e) => patch({ secondaryHref: e.currentTarget.value })} class={monoInputClass} />
				</div>
			</div>
		</div>

	{:else if block.type === 'stats'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-stats-heading" class={labelClass}>Heading (optional)</label>
				<input id="blk-stats-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Stats ({block.items.length})</span>
					<button
						type="button"
						disabled={block.items.length >= 8}
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('stat'), value: '99%', label: 'Metric', detail: 'Context' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft disabled:opacity-40"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove stat" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<div class="grid grid-cols-2 gap-1.5">
							<input
								type="text"
								value={item.value}
								placeholder="Value"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, value: val } : x)) });
								}}
								class={inputClass}
							/>
							<input
								type="text"
								value={item.label}
								placeholder="Label"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, label: val } : x)) });
								}}
								class={inputClass}
							/>
						</div>
						<input
							type="text"
							value={item.detail}
							placeholder="Optional detail"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, detail: val } : x)) });
							}}
							class={monoInputClass}
						/>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'quote'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Style</span>
				<ToggleGroup
					value={block.style}
					options={[
						{ value: 'editorial', label: 'Editorial' },
						{ value: 'card', label: 'Card' }
					]}
					ariaLabel="Quote style"
					onValueChange={(v) => patch({ style: v as 'editorial' | 'card' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-quote-text" class={labelClass}>Quote text</label>
				<textarea id="blk-quote-text" rows={4} value={block.text} oninput={(e) => patch({ text: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<label for="blk-quote-author" class={labelClass}>Author</label>
				<input id="blk-quote-author" type="text" value={block.author} oninput={(e) => patch({ author: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-quote-role" class={labelClass}>Role / Source</label>
				<input id="blk-quote-role" type="text" value={block.role} oninput={(e) => patch({ role: e.currentTarget.value })} class={inputClass} />
			</div>
		</div>

	{:else if block.type === 'faq'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-faq-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-faq-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-faq-heading" class={labelClass}>Heading</label>
				<input id="blk-faq-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Questions ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('faq'), question: 'New question?', answer: 'Clear, helpful answer.' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">Q{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove question" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input
							type="text"
							value={item.question}
							placeholder="Question"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, question: val } : x)) });
							}}
							class={inputClass}
						/>
						<textarea
							rows={3}
							value={item.answer}
							placeholder="Answer"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, answer: val } : x)) });
							}}
							class={[inputClass, 'resize-y text-xs']}
						></textarea>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'pricing'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-price-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-price-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-price-heading" class={labelClass}>Heading</label>
				<input id="blk-price-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-price-sub" class={labelClass}>Subtitle</label>
				<textarea id="blk-price-sub" rows={2} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Columns</span>
				<ToggleGroup
					value={String(block.columns)}
					options={[
						{ value: '2', label: '2 Columns' },
						{ value: '3', label: '3 Columns' }
					]}
					ariaLabel="Pricing columns"
					onValueChange={(v) => patch({ columns: Number(v) === 2 ? 2 : 3 })}
					class="w-full"
				/>
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Plans ({block.items.length})</span>
					<button
						type="button"
						disabled={block.items.length >= 6}
						onclick={() =>
							patch({
								items: [
									...block.items,
									{
										id: makeBlockId('tier'),
										badge: '',
										name: 'New plan',
										price: '$29',
										period: '/mo',
										description: 'Plan summary.',
										features: ['Feature one', 'Feature two'],
										ctaLabel: 'Choose plan',
										ctaHref: '/about',
										highlighted: false
									}
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft disabled:opacity-40"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as tier, idx (tier.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">Plan #{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove plan" onclick={() => patch({ items: block.items.filter((x) => x.id !== tier.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<div class="grid grid-cols-2 gap-1.5">
							<input type="text" value={tier.name} placeholder="Name" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, name: val } : x)) }); }} class={inputClass} />
							<input type="text" value={tier.badge} placeholder="Badge" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, badge: val } : x)) }); }} class={inputClass} />
						</div>
						<div class="grid grid-cols-2 gap-1.5">
							<input type="text" value={tier.price} placeholder="$19" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, price: val } : x)) }); }} class={inputClass} />
							<input type="text" value={tier.period} placeholder="/mo" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, period: val } : x)) }); }} class={inputClass} />
						</div>
						<input type="text" value={tier.description} placeholder="Description" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, description: val } : x)) }); }} class={inputClass} />
						<textarea
							rows={3}
							value={tier.features.join('\n')}
							placeholder="One feature per line"
							oninput={(e) => {
								const feats = e.currentTarget.value.split('\n').map((s) => s.trim()).filter(Boolean);
								patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, features: feats } : x)) });
							}}
							class={[monoInputClass, 'resize-y text-xs']}
						></textarea>
						<div class="grid grid-cols-2 gap-1.5">
							<input type="text" value={tier.ctaLabel} placeholder="Button label" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, ctaLabel: val } : x)) }); }} class={inputClass} />
							<input type="text" value={tier.ctaHref} placeholder="/about" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, ctaHref: val } : x)) }); }} class={monoInputClass} />
						</div>
						<label class="flex cursor-pointer items-center justify-between text-[11px] text-text">
							<span>Highlight featured tier</span>
							<Switch
								id={`blk-tier-hi-${tier.id}`}
								ariaLabel="Highlight tier"
								bind:checked={() => tier.highlighted, (v) => patch({ items: block.items.map((x) => (x.id === tier.id ? { ...x, highlighted: v } : x)) })}
							/>
						</label>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'testimonials'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-test-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-test-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-test-heading" class={labelClass}>Heading</label>
				<input id="blk-test-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Columns</span>
				<ToggleGroup
					value={String(block.columns)}
					options={[
						{ value: '2', label: '2 Columns' },
						{ value: '3', label: '3 Columns' }
					]}
					ariaLabel="Testimonial columns"
					onValueChange={(v) => patch({ columns: Number(v) === 2 ? 2 : 3 })}
					class="w-full"
				/>
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Quotes ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('test'), quote: 'Share a short customer quote.', author: 'Alex Rivera', role: 'Founder', avatarUrl: '' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove quote" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<textarea rows={3} value={item.quote} placeholder="Quote" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, quote: val } : x)) }); }} class={[inputClass, 'resize-y text-xs']}></textarea>
						<div class="grid grid-cols-2 gap-1.5">
							<input type="text" value={item.author} placeholder="Author" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, author: val } : x)) }); }} class={inputClass} />
							<input type="text" value={item.role} placeholder="Role" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, role: val } : x)) }); }} class={inputClass} />
						</div>
						<input type="text" value={item.avatarUrl} placeholder="Avatar URL (optional)" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, avatarUrl: val } : x)) }); }} class={monoInputClass} />
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'logo_cloud'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-logo-label" class={labelClass}>Label</label>
				<input id="blk-logo-label" type="text" value={block.label} oninput={(e) => patch({ label: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Logos ({block.items.length})</span>
					<button
						type="button"
						disabled={block.items.length >= 16}
						onclick={() =>
							patch({
								items: [...block.items, { id: makeBlockId('logo'), name: 'Partner', imageUrl: '', href: '' }]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft disabled:opacity-40"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as logo, idx (logo.id)}
					<div class="space-y-1.5 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove logo" onclick={() => patch({ items: block.items.filter((x) => x.id !== logo.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input type="text" value={logo.name} placeholder="Name" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === logo.id ? { ...x, name: val } : x)) }); }} class={inputClass} />
						<input type="text" value={logo.imageUrl} placeholder="Logo image URL (optional)" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === logo.id ? { ...x, imageUrl: val } : x)) }); }} class={monoInputClass} />
						<input type="text" value={logo.href} placeholder="Link URL (optional)" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === logo.id ? { ...x, href: val } : x)) }); }} class={monoInputClass} />
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'gallery'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-gal-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-gal-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-gal-heading" class={labelClass}>Heading</label>
				<input id="blk-gal-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<span class={labelClass}>Columns</span>
					<ToggleGroup
						value={String(block.columns)}
						options={[
							{ value: '2', label: '2' },
							{ value: '3', label: '3' },
							{ value: '4', label: '4' }
						]}
						ariaLabel="Gallery columns"
						onValueChange={(v) => patch({ columns: Number(v) as 2 | 3 | 4 })}
						class="w-full"
					/>
				</div>
				<div class="space-y-1">
					<span class={labelClass}>Aspect</span>
					<ToggleGroup
						value={block.aspect}
						options={[
							{ value: '16/9', label: '16:9' },
							{ value: '4/3', label: '4:3' },
							{ value: '1/1', label: '1:1' }
						]}
						ariaLabel="Gallery aspect"
						onValueChange={(v) => patch({ aspect: v as '16/9' | '4/3' | '1/1' })}
						class="w-full"
					/>
				</div>
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Images ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [...block.items, { id: makeBlockId('gal'), imageUrl: '', alt: 'Gallery image', caption: '' }]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-1.5 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove image" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input type="text" value={item.imageUrl} placeholder="https://..." oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, imageUrl: val } : x)) }); }} class={monoInputClass} />
						<input type="text" value={item.alt} placeholder="Alt text" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, alt: val } : x)) }); }} class={inputClass} />
						<input type="text" value={item.caption} placeholder="Caption" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, caption: val } : x)) }); }} class={inputClass} />
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'timeline'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-tl-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-tl-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-tl-heading" class={labelClass}>Heading</label>
				<input id="blk-tl-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-tl-sub" class={labelClass}>Subtitle</label>
				<textarea id="blk-tl-sub" rows={2} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Steps ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [...block.items, { id: makeBlockId('step'), label: `Step 0${block.items.length + 1}`, title: 'New milestone', description: 'Describe what happens here.' }]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as step, idx (step.id)}
					<div class="space-y-1.5 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove step" onclick={() => patch({ items: block.items.filter((x) => x.id !== step.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input type="text" value={step.label} placeholder="Step 01" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === step.id ? { ...x, label: val } : x)) }); }} class={monoInputClass} />
						<input type="text" value={step.title} placeholder="Title" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === step.id ? { ...x, title: val } : x)) }); }} class={inputClass} />
						<textarea rows={2} value={step.description} placeholder="Description" oninput={(e) => { const val = e.currentTarget.value; patch({ items: block.items.map((x) => (x.id === step.id ? { ...x, description: val } : x)) }); }} class={[inputClass, 'resize-y text-xs']}></textarea>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'media'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-media-url" class={labelClass}>Image URL</label>
				<input id="blk-media-url" type="text" value={block.imageUrl} oninput={(e) => patch({ imageUrl: e.currentTarget.value })} placeholder="https://... or /media/..." class={monoInputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-media-alt" class={labelClass}>Alt text</label>
				<input id="blk-media-alt" type="text" value={block.alt} oninput={(e) => patch({ alt: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-media-cap" class={labelClass}>Caption</label>
				<input id="blk-media-cap" type="text" value={block.caption} oninput={(e) => patch({ caption: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Aspect ratio</span>
				<ToggleGroup
					value={block.aspect}
					options={[
						{ value: '16/9', label: '16:9' },
						{ value: '4/3', label: '4:3' },
						{ value: 'auto', label: 'Auto' }
					]}
					ariaLabel="Image aspect ratio"
					onValueChange={(v) => patch({ aspect: v as '16/9' | '4/3' | 'auto' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Width</span>
				<ToggleGroup
					value={block.width}
					options={[
						{ value: 'normal', label: 'Normal' },
						{ value: 'wide', label: 'Wide' },
						{ value: 'full', label: 'Full' }
					]}
					ariaLabel="Image width"
					onValueChange={(v) => patch({ width: v as 'normal' | 'wide' | 'full' })}
					class="w-full"
				/>
			</div>
		</div>

	{:else if block.type === 'embed'}
		{const extracted = $derived(extractYouTubeId(block.youtubeUrl || block.youtubeId))}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-embed-url" class={labelClass}>YouTube URL or Video ID</label>
				<input
					id="blk-embed-url"
					type="text"
					value={block.youtubeUrl}
					oninput={(e) => {
						const url = e.currentTarget.value;
						const id = extractYouTubeId(url);
						patch({ youtubeUrl: url, youtubeId: id });
					}}
					placeholder="https://youtube.com/watch?v=..."
					class={monoInputClass}
				/>
				{#if block.youtubeUrl.trim()}
					{#if extracted}
						<p class="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
							<CheckCircle2 size={12} aria-hidden="true" />
							Video ID: <span class="font-mono">{extracted}</span>
						</p>
					{:else}
						<p class="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
							<AlertCircle size={12} aria-hidden="true" />
							Paste a valid YouTube URL or 11-character ID.
						</p>
					{/if}
				{/if}
			</div>
			<div class="space-y-1">
				<label for="blk-embed-title" class={labelClass}>Accessible title</label>
				<input id="blk-embed-title" type="text" value={block.title} oninput={(e) => patch({ title: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-embed-cap" class={labelClass}>Caption</label>
				<input id="blk-embed-cap" type="text" value={block.caption} oninput={(e) => patch({ caption: e.currentTarget.value })} class={inputClass} />
			</div>
		</div>

	{:else if block.type === 'spacer'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Height</span>
				<ToggleGroup
					value={block.size}
					options={[
						{ value: 'sm', label: 'Small' },
						{ value: 'md', label: 'Medium' },
						{ value: 'lg', label: 'Large' }
					]}
					ariaLabel="Spacer height"
					onValueChange={(v) => patch({ size: v as 'sm' | 'md' | 'lg' })}
					class="w-full"
				/>
			</div>
			<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
				<span>Show divider line</span>
				<Switch
					bind:checked={() => block.showDivider, (v) => patch({ showDivider: v })}
					ariaLabel="Show hairline divider line"
					id="blk-spacer-divider"
				/>
			</label>
		</div>

	{:else if block.type === 'form'}
		{const selectedForm = $derived(availableForms.find((f) => f.slug === block.formSlug) ?? null)}
		{const formOptions = $derived(
			availableForms.map((f) => ({
				value: f.slug,
				label: `${f.title} (${f.slug} · ${f.status})`
			}))
		)}
		<div class="space-y-3">
			{#if formOptions.length > 0}
				<div class="block">
					<span class={labelClass}>Choose form</span>
					<Select
						value={block.formSlug}
						options={formOptions}
						onValueChange={(v) => patch({ formSlug: v })}
					/>
					<div class="mt-1.5 flex items-center justify-between text-[11px] text-muted">
						{#if selectedForm}
							<a href="/web/forms/{selectedForm.id}" class="font-medium text-accent hover:underline">
								Edit “{selectedForm.title}” fields
							</a>
						{:else}
							<span>Pick a form created in Forms.</span>
						{/if}
						<a href="/web/forms" class="text-muted hover:text-text hover:underline">All forms</a>
					</div>
					{#if selectedForm && selectedForm.status !== 'published'}
						<p class="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
							This form is still <strong>{selectedForm.status}</strong> — it will show as unavailable on the live website until you
							<a href="/web/forms/{selectedForm.id}" class="font-semibold underline">publish it in Forms</a>.
						</p>
					{/if}
				</div>
			{:else}
				<div class="rounded-lg border border-dashed border-border bg-bg p-3 text-xs text-muted">
					No forms found yet. <a href="/web/forms" class="font-medium text-accent hover:underline">Create a form</a> first, then pick it here.
				</div>
			{/if}
			<label class="block">
				<span class={labelClass}>Heading override</span>
				<input
					type="text"
					value={block.heading}
					oninput={(e) => patch({ heading: (e.currentTarget as HTMLInputElement).value })}
					placeholder={selectedForm?.title || 'Uses form title'}
					class={inputClass}
				/>
			</label>
			<label class="block">
				<span class={labelClass}>Subheading override</span>
				<textarea
					rows="2"
					value={block.subheading}
					oninput={(e) => patch({ subheading: (e.currentTarget as HTMLTextAreaElement).value })}
					placeholder={selectedForm?.description || 'Uses form description'}
					class={inputClass}
				></textarea>
			</label>
			<label class="block">
				<span class={labelClass}>Layout</span>
				<Select
					value={block.layout}
					options={[
						{ value: 'card', label: 'Card' },
						{ value: 'stacked', label: 'Stacked (minimal)' },
						{ value: 'split', label: 'Split (side heading)' }
					]}
					onValueChange={(v) =>
						patch({ layout: (v === 'stacked' || v === 'split' ? v : 'card') })}
				/>
			</label>
			<label class="block">
				<span class={labelClass}>Submit button override</span>
				<input
					type="text"
					value={block.submitLabel}
					oninput={(e) => patch({ submitLabel: (e.currentTarget as HTMLInputElement).value })}
					placeholder={selectedForm?.settings.submitLabel || 'Uses form default'}
					class={inputClass}
				/>
			</label>
		</div>

	{:else if block.type === 'custom'}
		<div class="space-y-3">
			<div class="space-y-1">
				<div class="flex items-center justify-between gap-2">
					<label for="blk-custom-label" class={labelClass}>Block label</label>
					{#if block.source === 'mcp'}
						<span class="rounded-full bg-accent/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent">MCP</span>
					{/if}
				</div>
				<input
					id="blk-custom-label"
					type="text"
					value={block.label}
					oninput={(e) => patch({ label: e.currentTarget.value })}
					placeholder="Custom layout"
					class={inputClass}
				/>
			</div>

			<div class="space-y-1.5">
				<span class={labelClass}>Starter templates</span>
				<div class="flex flex-wrap gap-1.5">
					{#each CUSTOM_BLOCK_SNIPPETS as snippet (snippet.id)}
						<button
							type="button"
							onclick={() => loadCustomSnippet(snippet.id)}
							class="cursor-pointer rounded-lg border border-border bg-surface-alt/60 px-2.5 py-1 text-[11px] font-medium text-text transition-colors hover:border-accent/40 hover:bg-surface-alt"
						>
							{snippet.label}
						</button>
					{/each}
				</div>
			</div>

			<div class="flex items-center justify-between gap-2">
				<ToggleGroup
					value={customEditMode}
					options={[
						{ value: 'visual', label: 'Visual' },
						{ value: 'json', label: 'JSON' }
					]}
					ariaLabel="Custom block editor mode"
					onValueChange={(v) => (customEditMode = v as 'visual' | 'json')}
					class="w-full"
				/>
			</div>

			{#if customEditMode === 'visual'}
				<CustomNodeEditor
					nodes={block.nodes}
					selectedNodeId={selectedCustomNodeId}
					onSelectNode={onSelectCustomNode}
					onChange={(nextNodes) => {
						customJsonDraft = JSON.stringify(nextNodes, null, 2);
						patch({ nodes: nextNodes });
					}}
				/>
			{:else}
			<div class="space-y-1.5">
				<div class="flex items-center justify-between gap-2">
					<label for="blk-custom-json" class={labelClass}>Layout tree JSON</label>
					<span class="font-mono text-[10px] text-muted">{countCustomNodes(block.nodes)} nodes</span>
				</div>
				<textarea
					id="blk-custom-json"
					rows={14}
					bind:value={customJsonDraft}
					spellcheck="false"
					class={[monoInputClass, 'min-h-[240px] resize-y text-[11px] leading-relaxed']}
				></textarea>
				{#if customJsonError}
					<p class="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
						<AlertCircle size={13} class="mt-0.5 shrink-0" />
						<span>{customJsonError}</span>
					</p>
				{/if}
				{#if customJsonWarnings.length > 0}
					<ul class="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
						{#each customJsonWarnings as w, idx (`warn_${idx}`)}
							<li>{w}</li>
						{/each}
					</ul>
				{/if}
				<div class="flex items-center justify-end gap-2">
					<button
						type="button"
						onclick={() => {
							customJsonDraft = JSON.stringify(block.nodes, null, 2);
							customJsonError = '';
							customJsonWarnings = [];
						}}
						class="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-text"
					>
						Reset
					</button>
					<button
						type="button"
						onclick={applyCustomJson}
						class="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
					>
						Apply JSON
					</button>
				</div>
				<p class="text-[11px] leading-relaxed text-muted">
					CSP-safe declarative nodes only (no raw HTML/JS). Use MCP tools <code class="font-mono text-[10px]">site_pages_update</code> or <code class="font-mono text-[10px]">site_chrome_set</code> to build custom sections, headers, footers, video hubs, and blog feeds from an LLM.
				</p>
			</div>
			{/if}
		</div>
	{/if}
	</Tabs.Content>

	<Tabs.Content value="style" class="space-y-4 p-4 outline-none">
		{#if block.type !== 'spacer'}
			<div class="space-y-1.5">
				<span class={labelClass}>Top and bottom padding</span>
				<ToggleGroup
					value={block.spacing}
					options={spacingOptions}
					ariaLabel="Block vertical spacing"
					onValueChange={(v) => patch({ spacing: v as BlockSpacing })}
					class="w-full"
				/>
				<p class="text-xs leading-relaxed text-muted">{spacingLabels[block.spacing]} per side. Adjacent sections add their padding together.</p>
			</div>
		{/if}

		<div class="space-y-1.5">
			<span class={labelClass}>Section background</span>
			<div class="space-y-1.5">
				{#each surfaceOptions as opt (opt.value)}
					{const active = $derived((block.surface ?? 'default') === opt.value)}
					<button
						type="button"
						onclick={() => patch({ surface: opt.value })}
						class={[
							'flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors',
							active
								? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
								: 'border-border bg-surface hover:border-border-strong'
						]}
					>
						<span>
							<span class="block text-xs font-semibold text-text">{opt.label}</span>
							<span class="block text-[10.5px] text-muted">{opt.hint}</span>
						</span>
						<span
							class={[
								'size-4 rounded-full border border-border',
								opt.value === 'muted'
									? 'bg-surface-alt'
									: opt.value === 'elevated'
										? 'bg-surface shadow-xs'
										: opt.value === 'accent'
											? 'bg-accent-soft'
											: opt.value === 'transparent'
												? 'bg-transparent border-dashed'
												: 'bg-bg'
							]}
							aria-hidden="true"
						></span>
					</button>
				{/each}
			</div>
		</div>

		<div class="space-y-1.5 border-t border-border pt-4">
			<label for="blk-anchor-id" class={labelClass}>Section anchor ID</label>
			<div class="flex items-center overflow-hidden rounded-lg border border-border bg-surface focus-within:border-accent">
				<span class="border-r border-border bg-surface-alt px-2.5 py-2 text-muted">
					<Hash size={13} aria-hidden="true" />
				</span>
				<input
					id="blk-anchor-id"
					type="text"
					value={block.anchorId ?? ''}
					placeholder="pricing"
					oninput={(e) => patch({ anchorId: sanitizeAnchorId(e.currentTarget.value) })}
					class={[monoInputClass, 'rounded-none border-0 focus:border-0']}
				/>
			</div>
			{#if block.anchorId}
				<p class="font-mono text-[10.5px] text-accent">Link target: #{block.anchorId}</p>
			{:else}
				<p class="text-[10.5px] text-muted">Optional HTML id for deep-linking buttons or menus to this section.</p>
			{/if}
		</div>
	</Tabs.Content>

	<Tabs.Content value="visibility" class="space-y-3 p-4 outline-none">
		<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
			<span>
				<span class="block font-medium">Hide block on live site</span>
				<span class="block text-[10.5px] text-muted">Keep in editor without publishing</span>
			</span>
			<Switch
				bind:checked={() => block.hidden, (v) => patch({ hidden: v })}
				ariaLabel="Hide block on live site"
				id="blk-hidden"
			/>
		</label>

		<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
			<span>
				<span class="block font-medium">Hide on mobile</span>
				<span class="block text-[10.5px] text-muted">Hidden below 640px viewport width</span>
			</span>
			<Switch
				bind:checked={() => Boolean(block.hideOnMobile), (v) => patch({ hideOnMobile: v })}
				ariaLabel="Hide block on mobile screens"
				id="blk-hide-mobile"
			/>
		</label>

		<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
			<span>
				<span class="block font-medium">Hide on desktop</span>
				<span class="block text-[10.5px] text-muted">Visible only below 640px width</span>
			</span>
			<Switch
				bind:checked={() => Boolean(block.hideOnDesktop), (v) => patch({ hideOnDesktop: v })}
				ariaLabel="Hide block on desktop screens"
				id="blk-hide-desktop"
			/>
		</label>
	</Tabs.Content>
</Tabs.Root>
