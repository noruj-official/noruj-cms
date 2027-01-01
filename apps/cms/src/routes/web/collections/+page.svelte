<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ArrowLeft, ExternalLink, FolderKanban, LayoutGrid, List, Pencil, Plus, Trash2, X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import {
		slugifyLabTitle,
		type SiteRouteLayout,
		type SiteRouteView
	} from '#lib/lab.js';
	import type { PageProps } from './$types';

	const BUILTIN_IDS = new Set(['studio', 'videos', 'about']);

	const LAYOUT_OPTIONS: { value: SiteRouteLayout; label: string }[] = [
		{ value: 'grid', label: 'Grid' },
		{ value: 'list', label: 'List' }
	];

	let { data }: PageProps = $props();

	let routes = $state<SiteRouteView[]>(untrack(() => data.routes.filter((r) => r.kind === 'collection')));
	let sheetOpen = $state(false);
	let editId = $state<string | null>(null);
	let routeLabel = $state('');
	let routeSlug = $state('');
	let routeSlugTouched = $state(false);
	let routeDescription = $state('');
	let routeIcon = $state('globe');
	let routeSortOrder = $state(0);
	let routeVisibleInNav = $state(true);
	let routeLayout = $state<SiteRouteLayout>('grid');
	let routeShowCategoryFilters = $state(true);
	let routePreviousSlugs = $state('');
	let saving = $state(false);
	let errorMsg = $state('');
	let pendingDelete = $state<SiteRouteView | null>(null);
	let busy = $state(false);

	function canDelete(route: SiteRouteView): boolean {
		return !BUILTIN_IDS.has(route.id) && (route.postCount ?? 0) === 0;
	}

	async function load() {
		errorMsg = '';
		try {
			const res = await api<{ routes: SiteRouteView[] }>('/api/site/routes');
			routes = res.routes.filter((r) => r.kind === 'collection');
			await invalidateAll();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to load collections';
		}
	}

	function openNew() {
		editId = null;
		routeLabel = '';
		routeSlug = '';
		routeSlugTouched = false;
		routeDescription = '';
		routeIcon = 'globe';
		routeSortOrder = routes.length + 1;
		routeVisibleInNav = true;
		routeLayout = 'grid';
		routeShowCategoryFilters = true;
		routePreviousSlugs = '';
		errorMsg = '';
		sheetOpen = true;
	}

	function openEdit(route: SiteRouteView) {
		editId = route.id;
		routeLabel = route.label;
		routeSlug = route.slug;
		routeSlugTouched = true;
		routeDescription = route.description;
		routeIcon = route.icon || 'globe';
		routeSortOrder = route.sortOrder;
		routeVisibleInNav = route.visibleInNav;
		routeLayout = route.layout ?? 'grid';
		routeShowCategoryFilters = route.showCategoryFilters !== false;
		routePreviousSlugs = (route.previousSlugs ?? []).join(', ');
		errorMsg = '';
		sheetOpen = true;
	}

	function parsePreviousSlugs(raw: string): string[] {
		return Array.from(
			new Set(
				raw
					.split(',')
					.map((s) => s.trim().toLowerCase().replace(/^\/+|\/+$/g, ''))
					.filter(Boolean)
			)
		);
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (saving) return;
		saving = true;
		errorMsg = '';
		try {
			await api('/api/site/routes', {
				method: editId ? 'PATCH' : 'POST',
				json: {
					...(editId ? { id: editId } : {}),
					slug: routeSlug.trim().toLowerCase(),
					label: routeLabel.trim(),
					description: routeDescription.trim(),
					kind: 'collection',
					icon: routeIcon.trim() || 'globe',
					sortOrder: Number(routeSortOrder) || 0,
					visibleInNav: routeVisibleInNav,
					layout: routeLayout,
					showCategoryFilters: routeShowCategoryFilters,
					previousSlugs: parsePreviousSlugs(routePreviousSlugs)
				}
			});
			sheetOpen = false;
			await load();
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Save failed';
		} finally {
			saving = false;
		}
	}

	async function confirmDelete() {
		if (!pendingDelete) return;
		busy = true;
		errorMsg = '';
		try {
			await api(`/api/site/routes?id=${encodeURIComponent(pendingDelete.id)}`, {
				method: 'DELETE'
			});
			pendingDelete = null;
			await load();
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Could not delete collection';
			pendingDelete = null;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Collections · Website</title></svelte:head>

<div class="pb-8">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-4">
		<div>
			<div class="flex items-center gap-2">
				<a
					href="/web/content"
					class="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-text"
				>
					<ArrowLeft size={13} aria-hidden="true" />
					Posts
				</a>
				<span class="text-xs text-muted">/</span>
				<p class="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
					{data.siteHost}
				</p>
			</div>
			<h1 class="mt-1 font-serif text-3xl font-normal tracking-tight sm:text-4xl">Collections & Routes</h1>
			<p class="mt-1 max-w-2xl text-xs text-muted">
				Create, rename, and configure public collection routes, listing layouts, category filter controls, and previous slug aliases.
			</p>
		</div>
		<button
			type="button"
			class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-text px-3.5 py-2 text-sm font-medium text-bg shadow-xs transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
			onclick={openNew}
			data-testid="new-collection-btn"
		>
			<Plus size={15} aria-hidden="true" /> New collection
		</button>
	</div>

	{#if errorMsg && !sheetOpen}
		<p role="alert" class="mb-4 rounded-lg bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	<div class="grid gap-2.5">
		{#each routes as route (route.id)}
			<div
				animate:flip={{ duration: 240, easing: cubicOut }}
				class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3.5 shadow-xs transition-colors hover:border-border-strong"
				data-testid="collection-row-{route.id}"
			>
				<div class="flex min-w-0 items-start gap-3">
					<span class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
						{#if route.layout === 'list'}
							<List size={15} aria-hidden="true" />
						{:else if route.kind === 'collection'}
							<LayoutGrid size={15} aria-hidden="true" />
						{:else}
							<FolderKanban size={15} aria-hidden="true" />
						{/if}
					</span>
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<p class="text-sm font-semibold text-text">{route.label}</p>
							<span class="rounded-full border border-border bg-surface-alt px-2 py-0.5 font-mono text-[10.5px] text-muted">
								/{route.slug}
							</span>
							<span class="rounded-full bg-surface-alt px-2 py-0.5 text-[10.5px] font-medium capitalize text-muted">
								{route.kind}
							</span>
							{#if route.kind === 'collection'}
								<span class="rounded-full border border-border px-2 py-0.5 text-[10.5px] capitalize text-muted">
									{route.layout ?? 'grid'}
								</span>
								<span
									class={[
										'rounded-full px-2 py-0.5 text-[10.5px] font-medium',
										route.showCategoryFilters === false
											? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
											: 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-400'
									]}
								>
									{route.showCategoryFilters === false ? 'Filters off' : 'Filters on'}
								</span>
							{/if}
							{#if !route.visibleInNav}
								<span class="rounded-full border border-border px-2 py-0.5 text-[10.5px] text-muted">
									Hidden in nav
								</span>
							{/if}
						</div>
						{#if route.description}
							<p class="mt-0.5 text-xs text-muted">{route.description}</p>
						{/if}
						<p class="mt-1 font-mono text-[11px] text-muted">
							ID: {route.id} · order {route.sortOrder} · {route.postCount ?? 0} posts
							{#if route.previousSlugs?.length}
								· aliases: {route.previousSlugs.map((s) => `/${s}`).join(', ')}
							{/if}
						</p>
					</div>
				</div>
				<div class="flex items-center gap-1.5">
					<a
						href="{data.siteUrl}/{route.slug}"
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs font-medium text-muted hover:bg-surface-alt hover:text-text"
						aria-label="Open /{route.slug}"
					>
						<ExternalLink size={12} aria-hidden="true" />
					</a>
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
						onclick={() => openEdit(route)}
						data-testid="edit-collection-{route.id}"
					>
						<Pencil size={12} aria-hidden="true" /> Edit
					</button>
					<button
						type="button"
						disabled={!canDelete(route)}
						title={BUILTIN_IDS.has(route.id)
							? 'Built-in routes can be renamed but not deleted'
							: (route.postCount ?? 0) > 0
								? 'Reassign posts before deleting'
								: 'Delete collection'}
						class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
						aria-label="Delete collection"
						onclick={() => (pendingDelete = route)}
					>
						<Trash2 size={13} aria-hidden="true" />
					</button>
				</div>
			</div>
		{:else}
			<p class="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-8 text-center text-sm text-muted">
				No routes yet. Click “New collection” to create one.
			</p>
		{/each}
	</div>
</div>

<Sheet bind:open={sheetOpen} side="right" widthClass="w-[min(92vw,460px)]" ariaLabel="Collection editor">
	<div class="flex items-center justify-between border-b border-border px-5 py-4">
		<h2 class="text-base font-semibold">
			{editId ? `Edit “${routeLabel || editId}”` : 'New collection'}
		</h2>
		<button
			type="button"
			class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt"
			aria-label="Close"
			onclick={() => (sheetOpen = false)}
		>
			<X size={18} aria-hidden="true" />
		</button>
	</div>
	<form class="space-y-4 overflow-y-auto p-5" onsubmit={save}>
		<div class="space-y-1">
			<label for="route-label" class="text-xs font-medium text-muted">Display name</label>
			<input
				id="route-label"
				type="text"
				required
				maxlength="60"
				value={routeLabel}
				oninput={(e) => {
					routeLabel = e.currentTarget.value;
					if (!editId && !routeSlugTouched) {
						routeSlug = slugifyLabTitle(routeLabel).slice(0, 50);
					}
				}}
				placeholder="e.g. Journal"
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
			/>
		</div>
		<div class="space-y-1">
			<label for="route-slug" class="text-xs font-medium text-muted">URL slug</label>
			<input
				id="route-slug"
				type="text"
				required
				maxlength="50"
				pattern="[a-z0-9\-]+"
				value={routeSlug}
				oninput={(e) => {
					routeSlugTouched = true;
					routeSlug = e.currentTarget.value.toLowerCase();
				}}
				placeholder="e.g. journal"
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-text"
			/>
			<p class="text-[11px] text-muted">
				Renaming the slug keeps the stable route ID and automatically records the previous slug as a redirect alias.
			</p>
		</div>
		<div class="space-y-1">
			<label for="route-description" class="text-xs font-medium text-muted">Description</label>
			<textarea
				id="route-description"
				rows="2"
				maxlength="300"
				bind:value={routeDescription}
				placeholder="Shown in the collection header and SEO metadata."
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
			></textarea>
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div class="space-y-1">
				<label for="route-layout" class="text-xs font-medium text-muted">Listing layout</label>
				<Select
					id="route-layout"
					bind:value={routeLayout}
					options={LAYOUT_OPTIONS}
					ariaLabel="Listing layout"
				/>
			</div>
			<div class="space-y-1">
				<label for="route-order" class="text-xs font-medium text-muted">Sort order</label>
				<input
					id="route-order"
					type="number"
					min="0"
					bind:value={routeSortOrder}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				/>
			</div>
		</div>
		<div class="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-alt/40 px-3.5 py-2.5">
			<div>
				<p class="text-xs font-medium text-text">Show category filters</p>
				<p class="text-[11px] text-muted">Display category filter pills above posts on this collection page.</p>
			</div>
			<Switch bind:checked={routeShowCategoryFilters} ariaLabel="Show category filters" />
		</div>
		<div class="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-alt/40 px-3.5 py-2.5">
			<div>
				<p class="text-xs font-medium text-text">Visible in navigation</p>
				<p class="text-[11px] text-muted">Expose this route in sitemap and route discovery lists.</p>
			</div>
			<Switch bind:checked={routeVisibleInNav} ariaLabel="Visible in navigation" />
		</div>
		<div class="space-y-1">
			<label for="route-aliases" class="text-xs font-medium text-muted">Previous slug aliases</label>
			<input
				id="route-aliases"
				type="text"
				bind:value={routePreviousSlugs}
				placeholder="e.g. studio, blog"
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-text"
			/>
			<p class="text-[11px] text-muted">
				Comma-separated old slugs that permanently redirect (308) to /{routeSlug || 'slug'} and update CMS nav/CTA links.
			</p>
		</div>
		{#if errorMsg && sheetOpen}
			<p role="alert" class="rounded-lg bg-red-600/10 px-3 py-2 text-xs text-red-700 dark:text-red-400">
				{errorMsg}
			</p>
		{/if}
		<div class="flex justify-end gap-2 pt-2">
			<button
				type="button"
				class="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-alt"
				onclick={() => (sheetOpen = false)}
			>
				Cancel
			</button>
			<button
				type="submit"
				disabled={saving}
				class="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
				data-testid="save-collection-btn"
			>
				{saving ? 'Saving…' : editId ? 'Update' : 'Create'}
			</button>
		</div>
	</form>
</Sheet>

<ConfirmDialog
	open={Boolean(pendingDelete)}
	title="Delete collection?"
	message={pendingDelete ? `Remove “${pendingDelete.label}” (/${pendingDelete.slug}) from ${data.siteHost}?` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
