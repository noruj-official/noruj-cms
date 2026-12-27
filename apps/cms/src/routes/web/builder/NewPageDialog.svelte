<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { Loader2, X } from '@lucide/svelte';
	import {
		createDefaultBlock,
		isValidPageSlug,
		RESERVED_PAGE_SLUGS,
		slugifyPageTitle,
		type PageBlock
	} from '#ui/blocks.js';
	import { inputClass, labelClass, monoInputClass } from '../content-editor/styles.js';

	type PresetId = 'blank' | 'landing' | 'pricing' | 'about' | 'showcase' | 'faq';

	interface PresetOption {
		id: PresetId;
		label: string;
		description: string;
	}

	const PRESETS: PresetOption[] = [
		{ id: 'blank', label: 'Blank', description: 'Start from a clean canvas' },
		{ id: 'landing', label: 'Landing Page', description: 'Hero, logos, features, stats & CTA' },
		{ id: 'pricing', label: 'Pricing Page', description: 'Hero, pricing tiers, FAQ & CTA' },
		{ id: 'about', label: 'About / Studio', description: 'Hero, split, timeline & quote' },
		{ id: 'showcase', label: 'Showcase', description: 'Hero, gallery, testimonials & CTA' },
		{ id: 'faq', label: 'FAQ Page', description: 'Minimal hero, FAQ accordion & CTA' }
	];

	function buildPresetBlocks(preset: PresetId, pageTitle: string): PageBlock[] {
		const cleanTitle = pageTitle.trim() || 'Welcome';
		switch (preset) {
			case 'landing': {
				const hero = createDefaultBlock('hero');
				if (hero.type === 'hero') {
					hero.headline = cleanTitle;
					hero.eyebrow = 'Overview';
				}
				return [
					hero,
					{ ...createDefaultBlock('logo_cloud'), surface: 'muted' },
					createDefaultBlock('features'),
					{ ...createDefaultBlock('stats'), surface: 'muted' },
					createDefaultBlock('testimonials'),
					createDefaultBlock('cta')
				];
			}
			case 'pricing': {
				const hero = createDefaultBlock('hero');
				if (hero.type === 'hero') {
					hero.variant = 'minimal';
					hero.headline = cleanTitle;
					hero.eyebrow = 'Plans';
					hero.primaryLabel = '';
					hero.secondaryLabel = '';
				}
				return [
					hero,
					{ ...createDefaultBlock('pricing'), anchorId: 'pricing' },
					{ ...createDefaultBlock('faq'), surface: 'muted', anchorId: 'faq' },
					createDefaultBlock('cta')
				];
			}
			case 'about': {
				const hero = createDefaultBlock('hero');
				if (hero.type === 'hero') {
					hero.variant = 'minimal';
					hero.headline = cleanTitle;
					hero.eyebrow = 'Studio';
				}
				return [
					hero,
					createDefaultBlock('split'),
					{ ...createDefaultBlock('timeline'), surface: 'muted' },
					createDefaultBlock('quote'),
					createDefaultBlock('cta')
				];
			}
			case 'showcase': {
				const hero = createDefaultBlock('hero');
				if (hero.type === 'hero') {
					hero.headline = cleanTitle;
					hero.eyebrow = 'Selected Work';
				}
				return [
					hero,
					createDefaultBlock('gallery'),
					{ ...createDefaultBlock('testimonials'), surface: 'muted' },
					createDefaultBlock('cta')
				];
			}
			case 'faq': {
				const hero = createDefaultBlock('hero');
				if (hero.type === 'hero') {
					hero.variant = 'minimal';
					hero.headline = cleanTitle;
					hero.eyebrow = 'Help';
					hero.primaryLabel = '';
					hero.secondaryLabel = '';
				}
				return [hero, createDefaultBlock('faq'), createDefaultBlock('cta')];
			}
			default:
				return [];
		}
	}

	interface Props {
		open: boolean;
		busy?: boolean;
		error?: string | null;
		onCreate: (payload: { title: string; slug: string; blocks: PageBlock[] }) => void;
	}

	let { open = $bindable(false), busy = false, error = null, onCreate }: Props = $props();

	let title = $state('');
	let slug = $state('');
	let slugTouched = $state(false);
	let preset = $state<PresetId>('landing');
	let localError = $state<string | null>(null);

	function resetForm() {
		title = '';
		slug = '';
		slugTouched = false;
		preset = 'landing';
		localError = null;
	}

	const liveSlugError = $derived.by(() => {
		const clean = slug.trim();
		if (!clean) return null;
		if (RESERVED_PAGE_SLUGS.has(clean)) {
			return `“${clean}” is a reserved route. Choose a different slug.`;
		}
		if (!isValidPageSlug(clean)) {
			return 'Slug must use lowercase letters, numbers, and single hyphens.';
		}
		return null;
	});

	function handleTitleInput(value: string) {
		title = value;
		if (!slugTouched) {
			slug = slugifyPageTitle(value);
		}
		localError = null;
		error = null;
	}

	function handleSlugInput(value: string) {
		slugTouched = true;
		slug = slugifyPageTitle(value);
		localError = null;
		error = null;
	}

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		const cleanTitle = title.trim();
		const cleanSlug = slug.trim();
		if (!cleanTitle) {
			localError = 'Please enter a page title.';
			return;
		}
		if (!cleanSlug) {
			localError = 'Please enter a URL slug.';
			return;
		}
		if (RESERVED_PAGE_SLUGS.has(cleanSlug)) {
			localError = `“${cleanSlug}” is a reserved route. Choose a different slug.`;
			return;
		}
		if (!isValidPageSlug(cleanSlug)) {
			localError = 'Slug must use lowercase letters, numbers, and single hyphens.';
			return;
		}
		localError = null;
		onCreate({
			title: cleanTitle,
			slug: cleanSlug,
			blocks: buildPresetBlocks(preset, cleanTitle)
		});
	}

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			resetForm();
		}
	}
</script>

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
		<Dialog.Content
			class="fixed top-1/2 left-1/2 z-50 w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface p-6 shadow-xl outline-none"
			data-testid="new-page-dialog"
		>
			<div class="flex items-start justify-between gap-4">
				<div>
					<Dialog.Title class="font-serif text-2xl leading-tight tracking-tight text-text">
						Create new page
					</Dialog.Title>
					<Dialog.Description class="mt-1 text-xs text-muted">
						Start blank or pick a structured block preset you can customize freely.
					</Dialog.Description>
				</div>
				<Dialog.Close
					class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text"
					aria-label="Close dialog"
				>
					<X size={16} aria-hidden="true" />
				</Dialog.Close>
			</div>

			<form onsubmit={handleSubmit} class="mt-5 space-y-4">
				<div class="space-y-1.5">
					<label for="new-page-title" class={labelClass}>Page title</label>
					<input
						id="new-page-title"
						type="text"
						value={title}
						oninput={(e) => handleTitleInput(e.currentTarget.value)}
						placeholder="e.g. Services, Pricing, Press Kit"
						class={inputClass}
						autocomplete="off"
					/>
				</div>

				<div class="space-y-1.5">
					<label for="new-page-slug" class={labelClass}>URL slug</label>
					<div class="flex items-center overflow-hidden rounded-lg border border-border bg-surface focus-within:border-accent">
						<span class="border-r border-border bg-surface-alt px-2.5 py-2 font-mono text-xs text-muted">/</span>
						<input
							id="new-page-slug"
							type="text"
							value={slug}
							oninput={(e) => handleSlugInput(e.currentTarget.value)}
							placeholder="services"
							class={[monoInputClass, 'rounded-none border-0 focus:border-0']}
							autocomplete="off"
						/>
					</div>
				</div>

				<div class="space-y-2">
					<span class={labelClass}>Starter preset</span>
					<div class="grid grid-cols-2 gap-2">
						{#each PRESETS as p (p.id)}
							{const active = $derived(preset === p.id)}
							<button
								type="button"
								onclick={() => (preset = p.id)}
								class={[
									'cursor-pointer rounded-xl border p-2.5 text-left transition-colors',
									active
										? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
										: 'border-border bg-surface hover:border-border-strong'
								]}
							>
								<span class="block text-xs font-semibold text-text">{p.label}</span>
								<span class="mt-0.5 block text-[11px] leading-snug text-muted">{p.description}</span>
							</button>
						{/each}
					</div>
				</div>

				{#if localError || liveSlugError || error}
					<p role="alert" class="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
						{localError ?? liveSlugError ?? error}
					</p>
				{/if}

				<div class="flex items-center justify-end gap-2 pt-2">
					<Dialog.Close
						type="button"
						disabled={busy}
						class="cursor-pointer rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-medium text-text transition-colors hover:bg-surface-alt disabled:opacity-50"
					>
						Cancel
					</Dialog.Close>
					<button
						type="submit"
						disabled={busy || Boolean(liveSlugError)}
						class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
						data-testid="new-page-submit"
					>
						{#if busy}
							<Loader2 size={13} class="animate-spin" aria-hidden="true" />
							Creating…
						{:else}
							Create page
						{/if}
					</button>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
