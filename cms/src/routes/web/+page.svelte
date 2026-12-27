<script lang="ts">
	import {
		ExternalLink,
		Eye,
		EyeOff,
		Globe,
		Layers,
		Pencil,
		Plus,
		Trash2,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { slugifyLabTitle, type SiteRouteKind, type SiteRouteView } from '#lib/lab.js';
	import type { PageProps } from './$types';
	import RedirectsEditor from './RedirectsEditor.svelte';
	import SiteContentEditor from './SiteContentEditor.svelte';

	const KIND_OPTIONS = [
		{ value: 'collection', label: 'Collection (feed of published pages)' },
		{ value: 'page', label: 'Standalone page' },
		{ value: 'builtin', label: 'Built-in route' }
	] as const;

	const ICON_OPTIONS = [
		{ value: 'globe', label: 'Globe' },
		{ value: 'book-open', label: 'Book / Blog' },
		{ value: 'flask-conical', label: 'Lab / Experiments' },
		{ value: 'file-text', label: 'Notes / Docs' },
		{ value: 'folder-kanban', label: 'Projects' },
		{ value: 'video', label: 'Videos' },
		{ value: 'user', label: 'About' }
	] as const;

	const BUILTIN_IDS = new Set(['lab', 'videos', 'about']);

	let { data }: PageProps = $props();

	let routes = $state<SiteRouteView[]>(untrack(() => data.routes));
	let sheetOpen = $state(false);
	let editId = $state<string | null>(null);
	let slug = $state('');
	let slugTouched = $state(false);
	let label = $state('');
	let description = $state('');
	let kind = $state<SiteRouteKind>('collection');
	let icon = $state('globe');
	let sortOrder = $state(1);
	let visibleInNav = $state(true);
	let saving = $state(false);
	let errorMsg = $state('');
	let pendingDelete = $state<SiteRouteView | null>(null);
	let busy = $state(false);

	// YouTube configuration state
	let ytEnabled = $state(untrack(() => data.youtube.enabled));
	let ytHandle = $state(untrack(() => data.youtube.channelHandle));
	let ytRouteSlug = $state(untrack(() => data.youtube.routeSlug));
	let ytApiKey = $state('');
	let ytHasApiKey = $state(untrack(() => data.youtube.hasApiKey));
	let ytSaving = $state(false);
	let ytStatus = $state('');
	let ytError = $state('');

	async function saveYouTube(e: SubmitEvent) {
		e.preventDefault();
		ytSaving = true;
		ytStatus = '';
		ytError = '';
		try {
			const res = await api<{ enabled: boolean; channelHandle: string; routeSlug: string; hasApiKey: boolean }>('/api/site/youtube', {
				method: 'PUT',
				body: JSON.stringify({
					enabled: ytEnabled,
					channelHandle: ytHandle,
					routeSlug: ytRouteSlug,
					...(ytApiKey.trim() ? { apiKey: ytApiKey.trim() } : {})
				})
			});
			ytEnabled = res.enabled;
			ytHandle = res.channelHandle;
			ytRouteSlug = res.routeSlug;
			ytHasApiKey = res.hasApiKey;
			ytApiKey = '';
			ytStatus = res.enabled
				? `Saved YouTube integration (live at /${res.routeSlug}).`
				: 'YouTube integration disabled and hidden from your site.';
		} catch (err) {
			ytError = err instanceof Error ? err.message : 'Could not save YouTube settings';
		} finally {
			ytSaving = false;
		}
	}

	async function clearYouTubeKey() {
		ytSaving = true;
		ytStatus = '';
		ytError = '';
		try {
			const res = await api<{ enabled: boolean; channelHandle: string; routeSlug: string; hasApiKey: boolean }>('/api/site/youtube', {
				method: 'PUT',
				body: JSON.stringify({ enabled: ytEnabled, channelHandle: ytHandle, routeSlug: ytRouteSlug, clearApiKey: true })
			});
			ytEnabled = res.enabled;
			ytRouteSlug = res.routeSlug;
			ytHasApiKey = res.hasApiKey;
			ytApiKey = '';
			ytStatus = 'Removed stored YouTube API key.';
		} catch (err) {
			ytError = err instanceof Error ? err.message : 'Could not clear YouTube API key';
		} finally {
			ytSaving = false;
		}
	}

	async function load() {
		errorMsg = '';
		try {
			const res = await api<{ routes: SiteRouteView[] }>('/api/site/routes');
			routes = res.routes;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to load site routes';
		}
	}

	function openNew() {
		editId = null;
		label = '';
		slug = '';
		slugTouched = false;
		description = '';
		kind = 'collection';
		icon = 'globe';
		sortOrder = routes.length + 1;
		visibleInNav = true;
		errorMsg = '';
		sheetOpen = true;
	}

	function openEdit(route: SiteRouteView) {
		editId = route.id;
		label = route.label;
		slug = route.slug;
		slugTouched = true;
		description = route.description;
		kind = route.kind;
		icon = route.icon;
		sortOrder = route.sortOrder;
		visibleInNav = route.visibleInNav;
		errorMsg = '';
		sheetOpen = true;
	}

	async function toggleNav(route: SiteRouteView) {
		errorMsg = '';
		try {
			const next = !route.visibleInNav;
			await api('/api/site/routes', {
				method: 'PATCH',
				json: {
					id: route.id,
					slug: route.slug,
					label: route.label,
					description: route.description,
					kind: route.kind,
					icon: route.icon,
					sortOrder: route.sortOrder,
					visibleInNav: next
				}
			});
			routes = routes.map((r) => (r.id === route.id ? { ...r, visibleInNav: next } : r));
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not update navigation visibility';
		}
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		saving = true;
		errorMsg = '';
		try {
			await api('/api/site/routes', {
				method: editId ? 'PATCH' : 'POST',
				json: {
					id: editId ?? undefined,
					slug: slug.trim().toLowerCase(),
					label: label.trim(),
					description: description.trim(),
					kind,
					icon,
					sortOrder: Number(sortOrder) || 0,
					visibleInNav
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
			errorMsg = err instanceof Error ? err.message : 'Could not delete route';
			pendingDelete = null;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Site &amp; Routes — {data.appName}</title></svelte:head>

<div class="mx-auto max-w-5xl px-6 pt-1 pb-8">
	<div class="mb-6 flex flex-wrap items-start justify-between gap-4">
		<div>
			<p class="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">{data.siteHost} CMS</p>
			<h1 class="mt-1 font-serif text-3xl font-normal tracking-tight sm:text-4xl">Site &amp; Routes</h1>
			<p class="mt-1 max-w-xl text-sm text-muted">
				Control every section and navigation link on <span class="font-mono text-text">{data.siteHost}</span>. Rename <span class="font-mono text-text">/lab</span> to <span class="font-mono text-text">/blog</span>, add new sections, or hide routes from the navbar without redeploying.
			</p>
		</div>
		<button
			type="button"
			class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-text px-3.5 py-2 text-sm font-medium text-bg shadow-xs transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
			onclick={openNew}
			data-testid="route-add-button"
		>
			<Plus size={15} aria-hidden="true" />
			Add route
		</button>
	</div>

	{#if errorMsg && !sheetOpen}
		<p role="alert" class="mb-4 rounded-xl bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	<div class="mb-6 rounded-2xl border border-border bg-surface-alt/50 p-4">
		<p class="mb-2 text-[10.5px] font-medium uppercase tracking-[0.06em] text-muted">Live navbar preview</p>
		<div class="flex flex-wrap items-center gap-2">
			<span class="rounded-lg border border-border bg-surface px-3 py-1 text-xs font-medium text-text">Home</span>
			{#each routes.filter((r) => r.visibleInNav) as r (r.id)}
				<span class="inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent-soft/50 px-3 py-1 text-xs font-medium text-accent">
					{r.label}
					<span class="font-mono text-[10px] opacity-75">/{r.slug}</span>
				</span>
			{/each}
		</div>
	</div>

	<div class="grid gap-2.5">
		{#each routes as route (route.id)}
			<div
				animate:flip={{ duration: 240, easing: cubicOut }}
				class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3.5 shadow-xs transition-colors hover:border-border-strong"
				data-testid="site-route-card"
				data-route-id={route.id}
			>
				<div class="flex min-w-0 items-center gap-3">
					<span class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
						{#if route.kind === 'collection'}
							<Layers size={16} aria-hidden="true" />
						{:else}
							<Globe size={16} aria-hidden="true" />
						{/if}
					</span>
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<p class="text-sm font-semibold text-text">{route.label}</p>
							<span class="rounded-md border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-[11px] text-muted">
								/{route.slug}
							</span>
							<span class="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
								{route.kind}
							</span>
							{#if !route.visibleInNav}
								<span class="rounded-full bg-surface-alt px-2 py-0.5 text-[10px] font-medium text-muted">
									Hidden
								</span>
							{/if}
						</div>
						<p class="mt-0.5 truncate text-xs text-muted">
							{route.description || 'No description'} · order {route.sortOrder}{#if route.kind === 'collection'} · {route.postCount ?? 0} published{/if}
						</p>
					</div>
				</div>

				<div class="flex items-center gap-1.5">
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-alt hover:text-text"
						title={route.visibleInNav ? 'Hide from navbar' : 'Show in navbar'}
						onclick={() => void toggleNav(route)}
					>
						{#if route.visibleInNav}
							<Eye size={12} aria-hidden="true" /> Shown
						{:else}
							<EyeOff size={12} aria-hidden="true" /> Hidden
						{/if}
					</button>
					<a
						href="{data.siteUrl}/{route.slug}"
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center justify-center rounded-lg border border-border p-1.5 text-muted hover:bg-surface-alt hover:text-text"
						aria-label="Open /{route.slug} on {data.siteHost}"
					>
						<ExternalLink size={13} aria-hidden="true" />
					</a>
					<button
						type="button"
						class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
						onclick={() => openEdit(route)}
					>
						<Pencil size={12} aria-hidden="true" /> Edit
					</button>
					{#if !BUILTIN_IDS.has(route.id)}
						<button
							type="button"
							disabled={(route.postCount ?? 0) > 0}
							title={(route.postCount ?? 0) > 0 ? 'Move published pages before deleting' : 'Delete route'}
							class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
							aria-label="Delete route"
							onclick={() => (pendingDelete = route)}
						>
							<Trash2 size={13} aria-hidden="true" />
						</button>
					{/if}
				</div>
			</div>
		{/each}
	</div>

	<SiteContentEditor
		initialContent={data.siteContent}
		siteHost={data.siteHost}
		siteUrl={data.siteUrl}
		youtubeHandle={ytHandle}
	/>

	<RedirectsEditor initialRedirects={data.redirects} siteHost={data.siteHost} />

	<section
		aria-labelledby="youtube-config-title"
		class="mt-8 rounded-2xl border border-border bg-surface p-5 shadow-xs"
	>
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<div class="flex flex-wrap items-center gap-2">
					<h2 id="youtube-config-title" class="text-sm font-semibold tracking-tight text-text">
						YouTube Integration
					</h2>
					<span class="rounded-full bg-surface-alt px-2 py-0.5 text-[10.5px] font-medium text-muted">
						Social feature
					</span>
				</div>
				<p class="mt-0.5 text-xs text-muted">
					Optionally show your YouTube videos at a custom route on <span class="font-mono text-text">{data.siteHost}</span>. Disable to hide the Videos link and homepage feed.
				</p>
			</div>
			<div class="flex items-center gap-3">
				{#if ytHasApiKey}
					<span class="rounded-full bg-emerald-600/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
						API key saved
					</span>
				{/if}
				<label for="yt-enabled" class="flex cursor-pointer items-center gap-2 text-xs font-medium text-text">
					<span>{ytEnabled ? 'Enabled' : 'Disabled'}</span>
					<Switch id="yt-enabled" bind:checked={ytEnabled} ariaLabel="Enable YouTube integration" />
				</label>
			</div>
		</div>

		<form class="mt-4 grid gap-3 sm:grid-cols-3" onsubmit={saveYouTube}>
			<div class={['space-y-1', !ytEnabled && 'opacity-60']}>
				<label for="yt-handle" class="text-xs font-medium text-muted">Channel handle</label>
				<input
					id="yt-handle"
					type="text"
					maxlength="120"
					placeholder="@your-channel"
					bind:value={ytHandle}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				/>
			</div>
			<div class={['space-y-1', !ytEnabled && 'opacity-60']}>
				<label for="yt-route-slug" class="text-xs font-medium text-muted">Videos route path</label>
				<div class="flex items-center rounded-lg border border-border bg-surface focus-within:border-accent">
					<span class="select-none pl-3 font-mono text-sm text-muted">/</span>
					<input
						id="yt-route-slug"
						type="text"
						maxlength="50"
						placeholder="videos"
						bind:value={ytRouteSlug}
						class="min-w-0 flex-1 border-0 bg-transparent px-1.5 py-2 font-mono text-sm text-text focus:ring-0"
					/>
				</div>
			</div>
			<div class={['space-y-1', !ytEnabled && 'opacity-60']}>
				<label for="yt-api-key" class="text-xs font-medium text-muted">
					YouTube Data API key {ytHasApiKey ? '(leave blank to keep)' : '(optional)'}
				</label>
				<input
					id="yt-api-key"
					type="password"
					autocomplete="off"
					maxlength="300"
					placeholder={ytHasApiKey ? '••••••••••••••••' : 'AIza...'}
					bind:value={ytApiKey}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-text"
				/>
			</div>

			{#if ytError}
				<p role="alert" class="rounded-lg bg-red-600/10 px-3 py-2 text-xs text-red-700 sm:col-span-3 dark:text-red-400">
					{ytError}
				</p>
			{/if}
			{#if ytStatus}
				<p class="rounded-lg bg-emerald-600/10 px-3 py-2 text-xs text-emerald-700 sm:col-span-3 dark:text-emerald-400">
					{ytStatus}
				</p>
			{/if}

			<div class="flex flex-wrap items-center justify-end gap-2 pt-1 sm:col-span-3">
				{#if ytHasApiKey}
					<button
						type="button"
						disabled={ytSaving}
						class="cursor-pointer rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted hover:text-red-600 disabled:opacity-50"
						onclick={() => void clearYouTubeKey()}
					>
						Clear API key
					</button>
				{/if}
				<button
					type="submit"
					disabled={ytSaving}
					class="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
				>
					{ytSaving ? 'Saving…' : 'Save YouTube settings'}
				</button>
			</div>
		</form>
	</section>
</div>

<Sheet bind:open={sheetOpen} side="right" widthClass="w-[min(92vw,440px)]" ariaLabel="Site route editor">
	<div class="flex items-center justify-between border-b border-border px-5 py-4">
		<h2 class="text-base font-semibold">{editId ? `Edit “${label || editId}”` : 'New site route'}</h2>
		<button
			type="button"
			class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt"
			aria-label="Close"
			onclick={() => (sheetOpen = false)}
		>
			<X size={18} aria-hidden="true" />
		</button>
	</div>
	<form class="space-y-4 p-5" onsubmit={save}>
		<div class="space-y-1">
			<label for="route-label" class="text-xs font-medium text-muted">Navigation label</label>
			<input
				id="route-label"
				type="text"
				required
				maxlength="60"
				placeholder="e.g. Blog, Guides, Notes"
				value={label}
				oninput={(e) => {
					label = e.currentTarget.value;
					if (!slugTouched) slug = slugifyLabTitle(label).slice(0, 50);
				}}
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
			/>
		</div>
		<div class="space-y-1">
			<label for="route-slug" class="text-xs font-medium text-muted">URL path slug</label>
			<div class="flex items-center overflow-hidden rounded-lg border border-border bg-surface">
				<span class="border-r border-border bg-surface-alt px-2.5 py-2 font-mono text-xs text-muted">{data.siteHost}/</span>
				<input
					id="route-slug"
					type="text"
					required
					pattern="[a-z0-9\-]+"
					placeholder="blog"
					value={slug}
					oninput={(e) => {
						slugTouched = true;
						slug = e.currentTarget.value.toLowerCase();
					}}
					class="min-w-0 flex-1 border-0 bg-transparent px-2.5 py-2 font-mono text-sm text-text focus:ring-0"
				/>
			</div>
			{#if editId === 'lab'}
				<p class="text-[11px] text-muted">Renaming this slug moves all Lab posts to the new URL (e.g. <span class="font-mono">/blog/[post]</span>).</p>
			{/if}
		</div>
		<div class="space-y-1">
			<label for="route-description" class="text-xs font-medium text-muted">Section description</label>
			<textarea
				id="route-description"
				rows="2"
				maxlength="300"
				bind:value={description}
				placeholder="Shown at the top of this section on {data.siteHost}…"
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
			></textarea>
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div class="space-y-1">
				<label for="route-kind" class="text-xs font-medium text-muted">Type</label>
				<Select
					id="route-kind"
					bind:value={kind}
					options={KIND_OPTIONS}
					ariaLabel="Route type"
					disabled={editId !== null && BUILTIN_IDS.has(editId)}
				/>
			</div>
			<div class="space-y-1">
				<label for="route-order" class="text-xs font-medium text-muted">Nav order</label>
				<input
					id="route-order"
					type="number"
					min="0"
					bind:value={sortOrder}
					class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
				/>
			</div>
		</div>
		<div class="space-y-1">
			<label for="route-icon" class="text-xs font-medium text-muted">Icon</label>
			<Select id="route-icon" bind:value={icon} options={ICON_OPTIONS} ariaLabel="Route icon" />
		</div>
		<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/40 px-3 py-2.5">
			<label for="route-nav" class="cursor-pointer text-sm font-medium">Show in top navigation</label>
			<Switch id="route-nav" bind:checked={visibleInNav} ariaLabel="Show in top navigation" />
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
			>
				{saving ? 'Saving…' : editId ? 'Update route' : 'Create route'}
			</button>
		</div>
	</form>
</Sheet>

<ConfirmDialog
	open={Boolean(pendingDelete)}
	title="Delete route?"
	message={pendingDelete ? `Remove “/${pendingDelete.slug}” from ${data.siteHost}?` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
