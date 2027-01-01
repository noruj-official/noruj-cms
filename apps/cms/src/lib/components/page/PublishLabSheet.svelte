<script lang="ts">
	import { page } from '$app/state';
	import { ArrowRight, Database, ExternalLink, Eye, FileText, Globe, Images, Plus, RotateCcw, Trash2, X } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import { api, ApiError } from '#lib/api.js';
	import LabHistory from '#lib/components/page/LabHistory.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import {
		slugifyLabTitle,
		type LabCategory,
		type LabComponentItem,
		type LabEntryView,
		type SiteRouteView
	} from '#lib/lab.js';

	let {
		open = $bindable(false),
		pageId,
		rowId,
		pageTitle,
		onnotify
	}: {
		open: boolean;
		pageId?: string;
		rowId?: string;
		pageTitle: string;
		onnotify?: (msg: string) => void;
	} = $props();

	let loading = $state(false);
	let saving = $state(false);
	let previewing = $state(false);
	let errorMsg = $state('');
	let hasConflict = $state(false);
	let categories = $state<LabCategory[]>([]);
	let categoryLabel = $state('Category');
	let siteRoutes = $state<SiteRouteView[]>([]);
	let linkedEntry = $state<LabEntryView | null>(null);

	let title = $state('');
	let slug = $state('');
	let slugTouched = $state(false);
	let routeId = $state('studio');
	let category = $state('ai');
	let summary = $state('');
	let problem = $state('');
	let results = $state('');
	let youtubeUrl = $state('');
	let repoUrl = $state('');
	let coverUrl = $state('');
	let costInr = $state(0);
	let featured = $state(false);
	let status = $state<'draft' | 'published'>('draft');
	let nextUid = 1;
	let components = $state<(LabComponentItem & { uid: number })[]>([]);

	type LabMediaFile = {
		key: string;
		filename: string;
		content_type: string;
		size: number;
		created_at: number;
		url: string;
		isImage: boolean;
	};
	let mediaPickerOpen = $state(false);
	let mediaLoading = $state(false);
	let mediaError = $state('');
	let mediaFiles = $state<LabMediaFile[] | null>(null);

	const publishableRoutes = $derived(siteRoutes.filter((r) => r.kind === 'collection' || r.kind === 'page'));
	const routeOptions = $derived(
		publishableRoutes.map((r) => ({ value: r.id, label: `${r.label} (/${r.slug})` }))
	);
	const activeRouteSlug = $derived(
		siteRoutes.find((r) => r.id === routeId)?.slug ?? linkedEntry?.routeSlug ?? 'studio'
	);
	const categoryOptions = $derived(categories.map((c) => ({ value: c.id, label: c.label })));
	const livePath = $derived(
		linkedEntry && (linkedEntry.status === 'published' || linkedEntry.liveSlug)
			? `/${linkedEntry.liveRouteSlug ?? linkedEntry.routeSlug ?? 'studio'}/${linkedEntry.liveSlug ?? linkedEntry.slug}`
			: null
	);
	const liveUrl = $derived(livePath ? `${page.data.siteUrl}${livePath}` : null);
	const isRowSource = $derived(Boolean(rowId || linkedEntry?.sourceRowId));
	const shippingState = $derived(
		!linkedEntry
			? { label: 'Not synced', tone: 'muted' as const }
			: linkedEntry.liveSlug
				? { label: 'Live + draft', tone: 'amber' as const }
				: linkedEntry.status === 'published'
					? { label: 'Published', tone: 'accent' as const }
					: { label: 'Draft', tone: 'muted' as const }
	);

	async function openPreview() {
		if (!linkedEntry || previewing) return;
		previewing = true;
		errorMsg = '';
		try {
			const res = await api<{ previewPath: string }>('/api/web/preview-token', {
				method: 'POST',
				json: { slug: linkedEntry.slug, entryId: linkedEntry.id }
			});
			window.open(`${page.data.siteUrl}${res.previewPath}`, '_blank', 'noopener,noreferrer');
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not open preview';
		} finally {
			previewing = false;
		}
	}

	function applyEntry(e: LabEntryView) {
		linkedEntry = e;
		title = e.title;
		slug = e.slug;
		slugTouched = true;
		routeId = e.routeId || 'studio';
		category = e.category;
		summary = e.summary;
		problem = e.problem;
		results = e.results;
		youtubeUrl = e.youtubeUrl;
		repoUrl = e.repoUrl;
		coverUrl = e.coverUrl;
		costInr = e.costInr;
		featured = e.featured;
		status = e.status;
		components = e.components.map((c) => ({ ...c, uid: nextUid++ }));
	}

	async function loadState() {
		loading = true;
		errorMsg = '';
		hasConflict = false;
		mediaPickerOpen = false;
		try {
			const query = rowId
				? `sourceRowId=${encodeURIComponent(rowId)}`
				: `sourcePageId=${encodeURIComponent(pageId ?? '')}`;
			const [catRes, routeRes, entryRes] = await Promise.all([
				api<{ categories: LabCategory[]; categoryLabels?: { singular: string; plural: string } }>(
					'/api/studio/categories'
				),
				api<{ routes: SiteRouteView[] }>('/api/site/routes'),
				api<{ entry: LabEntryView | null }>(`/api/studio?${query}`)
			]);
			categories = catRes.categories;
			if (catRes.categoryLabels?.singular) {
				categoryLabel = catRes.categoryLabels.singular;
			}
			siteRoutes = routeRes.routes;
			linkedEntry = entryRes.entry;
			if (entryRes.entry) {
				applyEntry(entryRes.entry);
			} else {
				title = pageTitle || 'Untitled Page';
				slug = slugifyLabTitle(title);
				slugTouched = false;
				routeId = publishableRoutes[0]?.id ?? 'studio';
				category = categories[0]?.id ?? '';
				summary = '';
				problem = '';
				results = '';
				youtubeUrl = '';
				repoUrl = '';
				coverUrl = '';
				costInr = 0;
				featured = false;
				status = 'draft';
				components = [];
			}
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not load publishing info';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (open) {
			void loadState();
		}
	});

	async function toggleMediaPicker() {
		mediaPickerOpen = !mediaPickerOpen;
		if (!mediaPickerOpen || mediaFiles !== null || mediaLoading) return;
		mediaLoading = true;
		mediaError = '';
		try {
			const res = await api<{ files: LabMediaFile[] }>('/api/studio/media');
			mediaFiles = res.files.filter((f) => f.isImage);
		} catch (e) {
			mediaError = e instanceof Error ? e.message : 'Could not load media library';
		} finally {
			mediaLoading = false;
		}
	}

	function addComponent() {
		components = [...components, { uid: nextUid++, name: '', costInr: 0, note: '' }];
	}

	function removeComponent(uid: number) {
		components = components.filter((c) => c.uid !== uid);
	}

	async function save(targetStatus: 'draft' | 'published') {
		if (saving) return;
		saving = true;
		errorMsg = '';
		try {
			const cleanComponents = components
				.filter((c) => c.name.trim())
				.map((c) => ({
					name: c.name.trim(),
					costInr: Number(c.costInr) || 0,
					note: c.note?.trim() || undefined
				}));
			const res = await api<{ entry: LabEntryView }>('/api/studio', {
				method: 'POST',
				json: {
					sourcePageId: rowId ? undefined : pageId,
					sourceRowId: rowId,
					routeId,
					id: linkedEntry?.id,
					expectedUpdatedAt: linkedEntry?.updatedAt,
					layoutMode: linkedEntry?.layoutMode,
					title: title.trim(),
					slug: slug.trim() || slugifyLabTitle(title),
					category,
					summary,
					problem,
					results,
					youtubeUrl,
					repoUrl,
					coverUrl,
					costInr: Number(costInr) || 0,
					components: cleanComponents,
					featured,
					status: targetStatus
				}
			});
			linkedEntry = res.entry;
			status = res.entry.status;
			slug = res.entry.slug;
			const publishedSlug = res.entry.routeSlug ?? activeRouteSlug;
			onnotify?.(
				targetStatus === 'published'
					? `Published to ${page.data.siteHost}/${publishedSlug}/${res.entry.slug}`
					: 'Saved draft'
			);
		} catch (e) {
			hasConflict = e instanceof ApiError && e.status === 409;
			errorMsg = e instanceof Error ? e.message : 'Publish failed';
		} finally {
			saving = false;
		}
	}
</script>

<Sheet bind:open side="right" widthClass="w-[min(94vw,460px)]" ariaLabel="Publish to {page.data.siteHost}">
	<div class="flex items-center justify-between border-b border-border px-5 py-4">
		<div class="flex items-center gap-2">
			<Globe size={18} class="text-accent" aria-hidden="true" />
			<div>
				<h2 class="text-base font-semibold leading-tight">Publish to {page.data.siteHost}</h2>
				<p class="text-xs text-muted">Choose a site section and sync this {rowId ? 'project page' : 'document'}</p>
			</div>
		</div>
		<button
			type="button"
			class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt hover:text-text"
			aria-label="Close publish panel"
			onclick={() => (open = false)}
		>
			<X size={18} />
		</button>
	</div>

	<div class="flex-1 space-y-4 p-5">
		{#if loading}
			<p class="text-sm text-muted">Loading Studio metadata…</p>
		{:else}
			<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 px-3 py-2.5 text-xs" aria-label="Shipping path">
				<div class="flex items-center justify-between gap-2">
					<span class="text-[11px] font-semibold uppercase tracking-wide text-muted">Shipping path</span>
					<span
						class={[
							'rounded-full px-2 py-0.5 text-[10px] font-semibold',
							shippingState.tone === 'accent'
								? 'bg-accent-soft text-accent'
								: shippingState.tone === 'amber'
									? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
									: 'bg-surface-alt text-muted'
						]}
					>
						{shippingState.label}
					</span>
				</div>
				<div class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]">
					<span class="inline-flex max-w-[46%] items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 text-text">
						{#if isRowSource}
							<Database size={11} class="shrink-0 text-muted" aria-hidden="true" />
						{:else}
							<FileText size={11} class="shrink-0 text-muted" aria-hidden="true" />
						{/if}
						<span class="truncate" title={pageTitle || 'Untitled'}>
							{isRowSource ? 'Issue' : 'Doc'}: {pageTitle || 'Untitled'}
						</span>
					</span>
					<ArrowRight size={11} class="shrink-0 text-muted" aria-hidden="true" />
					{#if linkedEntry}
						<button
							type="button"
							disabled={previewing}
							class="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 font-medium text-text hover:bg-surface-alt disabled:opacity-50"
							onclick={() => void openPreview()}
						>
							<Eye size={11} class="shrink-0 text-muted" aria-hidden="true" />
							{previewing ? 'Opening…' : 'Preview'}
						</button>
					{:else}
						<span class="rounded-md border border-dashed border-border px-1.5 py-0.5 text-muted">
							Save draft to preview
						</span>
					{/if}
					<ArrowRight size={11} class="shrink-0 text-muted" aria-hidden="true" />
					{#if liveUrl && livePath}
						<a
							href={liveUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex min-w-0 items-center gap-1 rounded-md bg-accent-soft/70 px-1.5 py-0.5 font-mono text-accent hover:underline"
							title={liveUrl}
						>
							<span class="truncate">{livePath}</span>
							<ExternalLink size={11} class="shrink-0" aria-hidden="true" />
						</a>
					{:else}
						<span class="text-muted">Not live yet</span>
					{/if}
				</div>
			</div>

			{#if routeOptions.length > 0}
				<div class="space-y-1">
					<label for="lab-route" class="text-xs font-medium text-muted">Website section / route</label>
					<Select id="lab-route" bind:value={routeId} options={routeOptions} ariaLabel="Website section" />
				</div>
			{/if}

			<div class="space-y-1">
				<label for="lab-title" class="text-xs font-medium text-muted">Title</label>
				<input
					id="lab-title"
					type="text"
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
					value={title}
					oninput={(e) => {
						title = e.currentTarget.value;
						if (!slugTouched) slug = slugifyLabTitle(title);
					}}
				/>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="lab-category" class="text-xs font-medium text-muted">{categoryLabel}</label>
					<Select id="lab-category" bind:value={category} options={categoryOptions} ariaLabel={categoryLabel} />
				</div>
				<div class="space-y-1">
					<label for="lab-slug" class="text-xs font-medium text-muted">Slug</label>
					<div class="flex gap-1">
						<input
							id="lab-slug"
							type="text"
							class="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text"
							value={slug}
							oninput={(e) => {
								slugTouched = true;
								slug = e.currentTarget.value;
							}}
						/>
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border px-2 text-muted hover:bg-surface-alt hover:text-text"
							title="Regenerate slug"
							aria-label="Regenerate slug"
							onclick={() => {
								slugTouched = false;
								slug = slugifyLabTitle(title);
							}}
						>
							<RotateCcw size={13} />
						</button>
					</div>
				</div>
			</div>

			<div class="space-y-1">
				<label for="lab-summary" class="text-xs font-medium text-muted">Summary</label>
				<textarea
					id="lab-summary"
					rows="2"
					maxlength="500"
					bind:value={summary}
					placeholder="Short intro for the Studio feed…"
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				></textarea>
			</div>

			<div class="space-y-1.5">
				<label for="lab-cover" class="text-xs font-medium text-muted">Cover Image URL</label>
				<div class="flex gap-1.5">
					<input
						id="lab-cover"
						type="text"
						bind:value={coverUrl}
						placeholder="https://ik.imagekit.io/..."
						class="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					/>
					<button
						type="button"
						aria-expanded={mediaPickerOpen}
						class={[
							'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
							mediaPickerOpen ? 'bg-surface-alt text-text' : 'bg-surface text-muted hover:bg-surface-alt hover:text-text'
						]}
						onclick={() => void toggleMediaPicker()}
					>
						<Images size={13} aria-hidden="true" />
						Pick from Media
					</button>
				</div>
				{#if mediaPickerOpen}
					<div
						class="rounded-xl border border-border bg-surface-alt p-2.5"
						transition:slide={{ duration: 160, easing: cubicOut }}
					>
						{#if mediaLoading}
							<p class="py-3 text-center text-xs text-muted">Loading uploaded images…</p>
						{:else if mediaError}
							<p role="alert" class="py-2 text-center text-xs text-red-700 dark:text-red-400">{mediaError}</p>
						{:else if !mediaFiles || mediaFiles.length === 0}
							<p class="py-3 text-center text-xs text-muted">No uploaded images yet.</p>
						{:else}
							<div class="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto p-0.5">
								{#each mediaFiles as file (file.key)}
									<button
										type="button"
										title={file.filename}
										aria-label="Select cover image {file.filename}"
										class={[
											'group relative aspect-video cursor-pointer overflow-hidden rounded-lg border border-border bg-surface transition focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
											coverUrl === file.url ? 'ring-2 ring-accent' : 'hover:border-accent/60'
										]}
										onclick={() => {
											coverUrl = file.url;
											mediaPickerOpen = false;
										}}
									>
										<img
											src={file.url}
											alt={file.filename}
											loading="lazy"
											class="h-full w-full object-cover"
										/>
									</button>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="lab-yt" class="text-xs font-medium text-muted">YouTube URL</label>
					<input
						id="lab-yt"
						type="url"
						bind:value={youtubeUrl}
						placeholder="https://youtube.com/..."
						class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
					/>
				</div>
				<div class="space-y-1">
					<label for="lab-repo" class="text-xs font-medium text-muted">Repo URL</label>
					<input
						id="lab-repo"
						type="url"
						bind:value={repoUrl}
						placeholder="https://github.com/..."
						class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
					/>
				</div>
			</div>

			<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-3">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold uppercase tracking-wide text-muted">Components / BOM (₹)</span>
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium hover:bg-surface-alt"
						onclick={addComponent}
					>
						<Plus size={12} /> Add
					</button>
				</div>
				{#each components as item (item.uid)}
					<div class="grid grid-cols-[1fr_84px_auto] gap-1.5" transition:slide={{ duration: 160, easing: cubicOut }}>
						<input
							type="text"
							placeholder="Part name"
							bind:value={item.name}
							class="min-w-0 rounded-md border border-border bg-surface px-2 py-1 text-xs text-text"
						/>
						<input
							type="number"
							min="0"
							placeholder="₹"
							bind:value={item.costInr}
							class="rounded-md border border-border bg-surface px-2 py-1 text-xs text-text tabular-nums"
						/>
						<button
							type="button"
							class="cursor-pointer rounded-md p-1.5 text-muted hover:bg-red-500/12 hover:text-red-600"
							aria-label="Remove component"
							onclick={() => removeComponent(item.uid)}
						>
							<Trash2 size={13} />
						</button>
					</div>
				{/each}
				<div class="space-y-1 pt-1">
					<label for="lab-cost" class="text-[11px] text-muted">Total cost override (0 = sum parts)</label>
					<input
						id="lab-cost"
						type="number"
						min="0"
						bind:value={costInr}
						class="w-32 rounded-md border border-border bg-surface px-2 py-1 text-xs text-text tabular-nums"
					/>
				</div>
			</div>

			<div class="space-y-1">
				<label for="lab-problem" class="text-xs font-medium text-muted">Problem explored (optional)</label>
				<textarea
					id="lab-problem"
					rows="2"
					bind:value={problem}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				></textarea>
			</div>

			<div class="space-y-1">
				<label for="lab-results" class="text-xs font-medium text-muted">Results / outcome (optional)</label>
				<textarea
					id="lab-results"
					rows="2"
					bind:value={results}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				></textarea>
			</div>

			<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/40 px-3 py-2.5">
				<label for="lab-featured" class="cursor-pointer text-sm font-medium">Feature on {page.data.siteHost} home</label>
				<Switch id="lab-featured" bind:checked={featured} ariaLabel="Feature on home" />
			</div>

			{#if linkedEntry}
				<LabHistory
					entry={linkedEntry}
					busy={saving || loading}
					onEntryChange={(next, msg) => {
						applyEntry(next);
						errorMsg = '';
						hasConflict = false;
						onnotify?.(msg);
					}}
				/>
			{/if}

			{#if errorMsg}
				<div role="alert" class="space-y-2 rounded-lg bg-red-600/10 px-3 py-2 text-xs text-red-700 dark:text-red-400">
					<p>{errorMsg}</p>
					{#if hasConflict}
						<button
							type="button"
							class="cursor-pointer rounded-md border border-red-600/30 bg-surface px-2.5 py-1 text-[11px] font-medium text-text hover:bg-surface-alt"
							onclick={() => void loadState()}
						>
							Reload latest version
						</button>
					{/if}
				</div>
			{/if}
		{/if}
	</div>

	<div class="sticky bottom-0 flex items-center justify-end gap-2 border-t border-border bg-surface px-5 py-3.5">
		<button
			type="button"
			disabled={saving || loading}
			class="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm font-medium text-text hover:bg-surface-alt disabled:opacity-50"
			onclick={() => void save('draft')}
		>
			Save draft
		</button>
		<button
			type="button"
			disabled={saving || loading}
			class="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
			onclick={() => void save('published')}
		>
			{saving ? 'Syncing…' : status === 'published' || linkedEntry?.liveSlug ? 'Update Live Post' : 'Publish'}
		</button>
	</div>
</Sheet>
