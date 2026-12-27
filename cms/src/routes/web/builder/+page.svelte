<script lang="ts">
	import { page } from '$app/state';
	import { Tabs } from 'bits-ui';
	import {
		ArrowDown,
		ArrowLeft,
		ArrowUp,
		Check,
		Copy,
		ExternalLink,
		Eye,
		EyeOff,
		Globe,
		GripVertical,
		LayoutTemplate,
		Loader2,
		Lock,
		Moon,
		Plus,
		Redo2,
		Save,
		Search,
		Send,
		Sun,
		Trash2,
		Undo2,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import Tooltip from '#lib/components/ui/Tooltip.svelte';
	import {
		BLOCK_CATALOG,
		BLOCK_CATEGORIES,
		createDefaultBlock,
		DEFAULT_PAGE_SEO,
		makeBlockId,
		SYSTEM_PAGE_SLUGS,
		type BlockType,
		type PageBlock,
		type PageStatus,
		type SitePageRecord,
		type SitePageSeo
	} from '#ui/blocks.js';
	import PageBlocks from '#ui/components/PageBlocks.svelte';
	import { DEFAULT_SITE_TEMPLATE, getSiteTemplate } from '#ui/templates.js';
	import { DEFAULT_SITE_THEME, getAccentOption, type SiteTheme } from '#ui/theme.js';
	import RedirectsEditor from '../RedirectsEditor.svelte';
	import SiteContentEditor from '../SiteContentEditor.svelte';
	import BlockInspector from './BlockInspector.svelte';
	import NewPageDialog from './NewPageDialog.svelte';
	import PageSeoInspector from './PageSeoInspector.svelte';
	import PagesManagerPanel from './PagesManagerPanel.svelte';
	import ThemeCustomizerPanel from './ThemeCustomizerPanel.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function isSystemPage(pg: SitePageRecord | null | undefined): boolean {
		if (!pg) return false;
		return Boolean(pg.isSystem) || SYSTEM_PAGE_SLUGS.has(pg.slug);
	}

	function routePathFor(slug: string): string {
		if (slug === 'home') return '/';
		return `/${slug}`;
	}

	function resolveInitialPageId(list: SitePageRecord[], param: string | null): string | null {
		if (list.length === 0) return null;
		if (param) {
			const bySlugOrId = list.find((p) => p.slug === param || p.id === param);
			if (bySlugOrId) return bySlugOrId.id;
		}
		const homePage = list.find((p) => p.slug === 'home');
		if (homePage) return homePage.id;
		return list[0].id;
	}

	// State initialized from server load
	let pages = $state<SitePageRecord[]>(untrack(() => structuredClone(data.sitePages ?? [])));
	let activePageId = $state<string | null>(
		untrack(() => resolveInitialPageId(data.sitePages ?? [], data.initialPageParam ?? null))
	);
	let siteTheme = $state<SiteTheme>(untrack(() => ({ ...(data.siteTheme ?? DEFAULT_SITE_THEME) })));

	// Studio UI state
	const initialPanel = untrack(() => page.url.searchParams.get('panel'));
	let leftTab = $state<'pages' | 'blocks' | 'add' | 'site'>(
		initialPanel === 'theme' ? 'site' : 'pages'
	);
	let searchQuery = $state('');
	let viewport = $state<'desktop' | 'tablet' | 'mobile'>('desktop');
	let previewDark = $state(untrack(() => (data.siteTheme?.defaultMode ?? 'system') === 'dark'));
	let selectedBlockId = $state<string | null>(null);
	let siteSettingsOpen = $state(initialPanel === 'settings');

	// YouTube integration state (unified inside Site Settings sheet)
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
				json: {
					enabled: ytEnabled,
					channelHandle: ytHandle,
					routeSlug: ytRouteSlug,
					...(ytApiKey.trim() ? { apiKey: ytApiKey.trim() } : {})
				}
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
				json: { enabled: ytEnabled, channelHandle: ytHandle, routeSlug: ytRouteSlug, clearApiKey: true }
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

	// Dialog & feedback state
	let newPageOpen = $state(false);
	let creatingPage = $state(false);
	let createError = $state<string | null>(null);
	let deleteConfirmOpen = $state(false);
	let deleteTargetId = $state<string | null>(null);
	let deletingPage = $state(false);
	let saving = $state(false);
	let statusMsg = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);
	let dirty = $state(false);

	// Undo / Redo snapshot stack for blocks
	let undoStack = $state<PageBlock[][]>([]);
	let redoStack = $state<PageBlock[][]>([]);
	const MAX_HISTORY = 40;

	// Drag-and-drop state
	let dragIndex = $state<number | null>(null);
	let dropIndex = $state<number | null>(null);

	// Derived active page & properties
	const activePage = $derived(pages.find((p) => p.id === activePageId) ?? null);
	const activeIsSystem = $derived(isSystemPage(activePage));
	const deleteTargetPage = $derived(
		deleteTargetId ? pages.find((p) => p.id === deleteTargetId) ?? null : activePage
	);
	const currentBlocks = $derived(activePage?.blocks ?? []);
	const selectedBlock = $derived(
		selectedBlockId ? currentBlocks.find((b) => b.id === selectedBlockId) ?? null : null
	);

	const pageOptions = $derived(
		pages.map((p) => ({
			value: p.id,
			label: `${p.status === 'published' ? '●' : '○'} ${p.title}`
		}))
	);

	const filteredCatalog = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return BLOCK_CATALOG;
		return BLOCK_CATALOG.filter(
			(b) =>
				b.label.toLowerCase().includes(q) ||
				b.description.toLowerCase().includes(q) ||
				b.category.toLowerCase().includes(q)
		);
	});

	// Scoped preview CSS custom properties (never mutates document.documentElement)
	const activeTplObj = $derived(getSiteTemplate(siteTheme.template ?? DEFAULT_SITE_TEMPLATE));
	const activeAccentObj = $derived(getAccentOption(siteTheme.accent));
	const previewStyleVars = $derived.by(() => {
		const bg = previewDark ? activeTplObj.preview.darkBg : activeTplObj.preview.lightBg;
		const surf = previewDark ? activeTplObj.preview.darkSurface : activeTplObj.preview.lightSurface;
		const surfAlt = previewDark ? '#1e1e23' : '#f2f0ea';
		const fg = previewDark ? '#f3f2ee' : '#161615';
		const muted = previewDark ? '#9e9d97' : '#5c5b56';
		const border = previewDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.09)';
		const borderStrong = previewDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.18)';
		const accent = previewDark ? activeAccentObj.dark : activeAccentObj.light;
		const accentSoft = previewDark ? activeAccentObj.softDark : activeAccentObj.softLight;
		const radius = activeTplObj.preview.radius;
		return [
			`--bg:${bg}`,
			`--surface:${surf}`,
			`--surface-alt:${surfAlt}`,
			`--text:${fg}`,
			`--text-muted:${muted}`,
			`--border:${border}`,
			`--border-strong:${borderStrong}`,
			`--accent:${accent}`,
			`--accent-bright:${previewDark ? activeAccentObj.dark : activeAccentObj.bright}`,
			`--accent-soft:${accentSoft}`,
			`--radius:${radius}`,
			`--max-w:1200px`
		].join(';');
	});

	const viewportWidthClass = $derived(
		viewport === 'mobile'
			? 'max-w-[390px]'
			: viewport === 'tablet'
				? 'max-w-[768px]'
				: 'max-w-full'
	);

	function blockLabel(type: BlockType): string {
		return BLOCK_CATALOG.find((b) => b.type === type)?.label ?? type;
	}

	function blockSummary(block: PageBlock): string {
		switch (block.type) {
			case 'hero':
				return block.headline || block.eyebrow || 'Hero section';
			case 'rich_text':
				return block.heading || block.body.slice(0, 40) || 'Markdown text';
			case 'features':
				return block.heading || `${block.items.length} features`;
			case 'cards':
				return block.heading || `${block.items.length} cards`;
			case 'split':
				return block.heading || 'Split feature';
			case 'cta':
				return block.heading || 'Call to action';
			case 'stats':
				return block.heading || `${block.items.length} metrics`;
			case 'quote':
				return block.author || block.text.slice(0, 36) || 'Pull quote';
			case 'faq':
				return block.heading || `${block.items.length} questions`;
			case 'media':
				return block.caption || block.alt || 'Image block';
			case 'embed':
				return block.title || block.youtubeId || 'YouTube embed';
			case 'spacer':
				return block.showDivider ? `Divider (${block.size})` : `Spacer (${block.size})`;
		}
	}

	function flashStatus(msg: string) {
		errorMsg = null;
		statusMsg = msg;
		setTimeout(() => {
			if (statusMsg === msg) statusMsg = null;
		}, 2600);
	}

	function flashError(msg: string) {
		statusMsg = null;
		errorMsg = msg;
	}

	function switchPage(nextId: string) {
		if (nextId === activePageId) return;
		activePageId = nextId;
		selectedBlockId = null;
		undoStack = [];
		redoStack = [];
		dirty = false;
		statusMsg = null;
		errorMsg = null;
	}

	function pushUndoSnapshot(snapshot: PageBlock[]) {
		undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), structuredClone(snapshot)];
		redoStack = [];
	}

	function mutateActivePage(updater: (p: SitePageRecord) => SitePageRecord, recordUndo = false) {
		if (!activePageId) return;
		const idx = pages.findIndex((p) => p.id === activePageId);
		if (idx < 0) return;
		if (recordUndo) {
			pushUndoSnapshot(pages[idx].blocks);
		}
		const updated = updater(pages[idx]);
		pages = pages.map((p, i) => (i === idx ? updated : p));
		dirty = true;
	}

	function addBlock(type: BlockType) {
		if (!activePage) return;
		const blk = createDefaultBlock(type);
		mutateActivePage(
			(p) => ({
				...p,
				blocks: [...p.blocks, blk],
				blockCount: p.blocks.length + 1
			}),
			true
		);
		selectedBlockId = blk.id;
		leftTab = 'blocks';
	}

	function updateBlock(next: PageBlock) {
		mutateActivePage(
			(p) => ({
				...p,
				blocks: p.blocks.map((b) => (b.id === next.id ? next : b))
			}),
			false
		);
	}

	function moveBlock(index: number, dir: -1 | 1) {
		if (!activePage) return;
		const target = index + dir;
		if (target < 0 || target >= activePage.blocks.length) return;
		mutateActivePage((p) => {
			const next = p.blocks.slice();
			const [item] = next.splice(index, 1);
			next.splice(target, 0, item);
			return { ...p, blocks: next };
		}, true);
	}

	function reorderBlock(from: number, to: number) {
		if (!activePage || from === to || from < 0 || to < 0) return;
		if (from >= activePage.blocks.length || to >= activePage.blocks.length) return;
		mutateActivePage((p) => {
			const next = p.blocks.slice();
			const [item] = next.splice(from, 1);
			next.splice(to, 0, item);
			return { ...p, blocks: next };
		}, true);
	}

	function toggleBlockHidden(id: string) {
		mutateActivePage(
			(p) => ({
				...p,
				blocks: p.blocks.map((b) => (b.id === id ? { ...b, hidden: !b.hidden } : b))
			}),
			true
		);
	}

	function duplicateBlock(id: string) {
		if (!activePage) return;
		const idx = activePage.blocks.findIndex((b) => b.id === id);
		if (idx < 0) return;
		const copy = structuredClone(activePage.blocks[idx]);
		copy.id = makeBlockId(copy.type.slice(0, 4));
		mutateActivePage((p) => {
			const next = p.blocks.slice();
			next.splice(idx + 1, 0, copy);
			return { ...p, blocks: next, blockCount: next.length };
		}, true);
		selectedBlockId = copy.id;
	}

	function deleteBlock(id: string) {
		mutateActivePage(
			(p) => {
				const next = p.blocks.filter((b) => b.id !== id);
				return { ...p, blocks: next, blockCount: next.length };
			},
			true
		);
		if (selectedBlockId === id) {
			selectedBlockId = null;
		}
	}

	function undo() {
		if (!activePage || undoStack.length === 0) return;
		const prev = undoStack[undoStack.length - 1];
		undoStack = undoStack.slice(0, -1);
		redoStack = [...redoStack, structuredClone(activePage.blocks)];
		mutateActivePage((p) => ({ ...p, blocks: prev, blockCount: prev.length }), false);
	}

	function redo() {
		if (!activePage || redoStack.length === 0) return;
		const next = redoStack[redoStack.length - 1];
		redoStack = redoStack.slice(0, -1);
		undoStack = [...undoStack, structuredClone(activePage.blocks)];
		mutateActivePage((p) => ({ ...p, blocks: next, blockCount: next.length }), false);
	}

	function handleKeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		const isInput =
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable);
		if (isInput) return;

		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			if (e.shiftKey) {
				redo();
			} else {
				undo();
			}
		} else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
			e.preventDefault();
			if (activePage) void savePage(activePage.status);
		}
	}

	async function createPage(payload: { title: string; slug: string; blocks: PageBlock[] }) {
		if (creatingPage) return;
		creatingPage = true;
		createError = null;
		try {
			const res = await api<{ page: SitePageRecord }>('/api/site/pages', {
				method: 'POST',
				json: {
					title: payload.title,
					slug: payload.slug,
					description: '',
					status: 'draft',
					showInNav: false,
					sortOrder: pages.length,
					seo: DEFAULT_PAGE_SEO,
					blocks: payload.blocks
				}
			});
			const created = res.page;
			pages = [...pages, created];
			activePageId = created.id;
			selectedBlockId = created.blocks[0]?.id ?? null;
			undoStack = [];
			redoStack = [];
			dirty = false;
			newPageOpen = false;
			flashStatus(`Created “${created.title}”.`);
		} catch (e) {
			createError = e instanceof Error ? e.message : 'Failed to create page.';
		} finally {
			creatingPage = false;
		}
	}

	async function savePage(targetStatus?: PageStatus) {
		if (!activePage || saving) return;
		saving = true;
		errorMsg = null;
		const nextStatus: PageStatus = targetStatus ?? activePage.status;
		try {
			const res = await api<{ page: SitePageRecord }>(`/api/site/pages/${activePage.id}`, {
				method: 'PATCH',
				json: {
					title: activePage.title,
					slug: activePage.slug,
					description: activePage.description,
					status: nextStatus,
					showInNav: activePage.showInNav,
					sortOrder: activePage.sortOrder,
					seo: activePage.seo,
					blocks: activePage.blocks
				}
			});
			const saved = res.page;
			pages = pages.map((p) => (p.id === saved.id ? saved : p));
			dirty = false;
			flashStatus(
				nextStatus === 'published'
					? `Published “${saved.title}”.`
					: `Saved draft “${saved.title}”.`
			);
		} catch (e) {
			flashError(e instanceof Error ? e.message : 'Failed to save page.');
		} finally {
			saving = false;
		}
	}

	async function duplicatePage(source: SitePageRecord) {
		if (creatingPage || isSystemPage(source)) return;
		creatingPage = true;
		try {
			const baseSlug = `${source.slug}-copy`.slice(0, 56);
			const existingSlugs = new Set(pages.map((p) => p.slug));
			let nextSlug = baseSlug;
			let n = 2;
			while (existingSlugs.has(nextSlug)) {
				nextSlug = `${baseSlug}-${n}`.slice(0, 64);
				n += 1;
			}
			const copiedBlocks = structuredClone(source.blocks).map((b) => ({
				...b,
				id: makeBlockId(b.type.slice(0, 4))
			}));
			const res = await api<{ page: SitePageRecord }>('/api/site/pages', {
				method: 'POST',
				json: {
					title: `${source.title} (Copy)`,
					slug: nextSlug,
					description: source.description,
					status: 'draft',
					showInNav: false,
					sortOrder: pages.length,
					seo: { ...source.seo, canonical: '' },
					blocks: copiedBlocks
				}
			});
			const created = res.page;
			pages = [...pages, created];
			activePageId = created.id;
			selectedBlockId = null;
			undoStack = [];
			redoStack = [];
			dirty = false;
			flashStatus(`Duplicated “${source.title}”.`);
		} catch (e) {
			flashError(e instanceof Error ? e.message : 'Failed to duplicate page.');
		} finally {
			creatingPage = false;
		}
	}

	function requestDeletePage(pg: SitePageRecord) {
		if (isSystemPage(pg)) return;
		deleteTargetId = pg.id;
		deleteConfirmOpen = true;
	}

	async function deleteActivePage() {
		const target = deleteTargetPage;
		if (!target || isSystemPage(target) || deletingPage) return;
		deletingPage = true;
		const deletedTitle = target.title;
		const deletedId = target.id;
		try {
			await api<void>(`/api/site/pages/${deletedId}`, { method: 'DELETE' });
			pages = pages.filter((p) => p.id !== deletedId);
			if (activePageId === deletedId) {
				activePageId = resolveInitialPageId(pages, null);
				selectedBlockId = null;
				undoStack = [];
				redoStack = [];
				dirty = false;
			}
			deleteTargetId = null;
			deleteConfirmOpen = false;
			flashStatus(`Deleted “${deletedTitle}”.`);
		} catch (e) {
			flashError(e instanceof Error ? e.message : 'Failed to delete page.');
		} finally {
			deletingPage = false;
		}
	}

	function updatePageMeta(patch: {
		title?: string;
		slug?: string;
		description?: string;
		showInNav?: boolean;
		sortOrder?: number;
		seo?: SitePageSeo;
	}) {
		mutateActivePage((p) => ({
			...p,
			title: patch.title ?? p.title,
			slug: patch.slug ?? p.slug,
			description: patch.description ?? p.description,
			showInNav: patch.showInNav ?? p.showInNav,
			sortOrder: patch.sortOrder ?? p.sortOrder,
			seo: patch.seo ?? p.seo
		}));
	}
</script>

<svelte:head><title>Builder · Web</title></svelte:head>
<svelte:window onkeydown={handleKeydown} />

<div class="flex h-[calc(100vh-2.75rem)] min-h-[600px] flex-col bg-bg" data-testid="builder-studio">
	<!-- Top Studio Bar -->
	<header class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2">
		<!-- Left: Page switcher & New -->
		<div class="flex min-w-0 items-center gap-2">
			{#if pages.length > 0 && activePageId}
				<Select
					value={activePageId}
					options={pageOptions}
					ariaLabel="Select page"
					size="sm"
					onValueChange={switchPage}
					class="w-48 sm:w-56"
					testId="builder-page-select"
				/>
			{:else}
				<span class="px-2 text-xs font-medium text-muted">No pages yet</span>
			{/if}
			<button
				type="button"
				onclick={() => {
					createError = null;
					newPageOpen = true;
				}}
				class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
				data-testid="builder-new-page-btn"
			>
				<Plus size={13} aria-hidden="true" />
				<span>New page</span>
			</button>

			{#if activePage}
				<span
					class="hidden items-center gap-1 rounded-md border border-border bg-surface-alt px-2 py-0.5 font-mono text-[11px] text-muted sm:inline-flex"
					data-testid="builder-active-route-path"
				>
					{routePathFor(activePage.slug)}
				</span>
				{#if activeIsSystem}
					<span
						class="hidden items-center gap-1 rounded-full border border-border bg-surface-alt px-2 py-0.5 text-[10px] font-medium text-muted lg:inline-flex"
						title="Protected system page managed by the Website project"
						data-testid="builder-protected-badge"
					>
						<Lock size={10} aria-hidden="true" />
						Protected
					</span>
				{/if}
				<span
					class={[
						'hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex',
						activePage.status === 'published'
							? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
							: 'bg-surface-alt text-muted'
					]}
				>
					<span
						class={[
							'size-1.5 rounded-full',
							activePage.status === 'published' ? 'bg-emerald-500' : 'bg-muted/60'
						]}
						aria-hidden="true"
					></span>
					{activePage.status === 'published' ? 'Published' : 'Draft'}
				</span>
				{#if dirty}
					<Tooltip text="Unsaved changes">
						<span class="inline-flex size-2 rounded-full bg-amber-500" aria-label="Unsaved changes"></span>
					</Tooltip>
				{/if}
			{/if}
		</div>

		<!-- Center: Viewport & Preview Mode -->
		<div class="flex items-center gap-2">
			<div class="hidden md:flex">
				<ToggleGroup
					value={viewport}
					options={[
						{ value: 'desktop', label: 'Desktop' },
						{ value: 'tablet', label: 'Tablet' },
						{ value: 'mobile', label: 'Mobile' }
					]}
					ariaLabel="Preview viewport"
					onValueChange={(v) => (viewport = v as 'desktop' | 'tablet' | 'mobile')}
					testId="builder-viewport-toggle"
				/>
			</div>
			<Tooltip text={previewDark ? 'Switch preview to light' : 'Switch preview to dark'}>
				<button
					type="button"
					onclick={() => (previewDark = !previewDark)}
					aria-label={previewDark ? 'Switch preview to light mode' : 'Switch preview to dark mode'}
					class="grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text"
					data-testid="builder-preview-mode-btn"
				>
					{#if previewDark}
						<Sun size={14} aria-hidden="true" />
					{:else}
						<Moon size={14} aria-hidden="true" />
					{/if}
				</button>
			</Tooltip>

			<div class="flex items-center gap-0.5 border-l border-border pl-2">
				<Tooltip text="Undo (⌘Z)">
					<button
						type="button"
						disabled={undoStack.length === 0}
						onclick={undo}
						aria-label="Undo"
						class="grid size-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
					>
						<Undo2 size={14} aria-hidden="true" />
					</button>
				</Tooltip>
				<Tooltip text="Redo (⇧⌘Z)">
					<button
						type="button"
						disabled={redoStack.length === 0}
						onclick={redo}
						aria-label="Redo"
						class="grid size-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
					>
						<Redo2 size={14} aria-hidden="true" />
					</button>
				</Tooltip>
			</div>
		</div>

		<!-- Right: Status & Actions -->
		<div class="flex items-center gap-2">
			{#if statusMsg}
				<span role="status" class="hidden items-center gap-1 text-xs font-medium text-emerald-700 lg:inline-flex dark:text-emerald-300">
					<Check size={13} aria-hidden="true" />
					{statusMsg}
				</span>
			{:else if errorMsg}
				<span role="alert" class="hidden max-w-[200px] truncate text-xs font-medium text-red-600 lg:inline-flex dark:text-red-400">
					{errorMsg}
				</span>
			{/if}

			{#if activePage}
				{#if activePage.status === 'published' && activePage.slug}
					<Tooltip text="Open live page">
						<a
							href={`${data.siteUrl}${routePathFor(activePage.slug)}`}
							target="_blank"
							rel="noopener noreferrer"
							aria-label="Open live page"
							class="grid size-8 place-items-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text"
						>
							<ExternalLink size={14} aria-hidden="true" />
						</a>
					</Tooltip>
				{/if}

				<button
					type="button"
					disabled={saving}
					onclick={() => void savePage('draft')}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt disabled:opacity-60"
					data-testid="builder-save-draft-btn"
				>
					{#if saving}
						<Loader2 size={13} class="animate-spin" aria-hidden="true" />
					{:else}
						<Save size={13} aria-hidden="true" />
					{/if}
					<span>Save draft</span>
				</button>

				<button
					type="button"
					disabled={saving}
					onclick={() => void savePage('published')}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
					data-testid="builder-publish-btn"
				>
					<Send size={13} aria-hidden="true" />
					<span>Publish</span>
				</button>

				{#if !activeIsSystem}
					<Tooltip text="Delete page">
						<button
							type="button"
							onclick={() => requestDeletePage(activePage)}
							aria-label="Delete page"
							class="grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600"
							data-testid="builder-delete-page-btn"
						>
							<Trash2 size={14} aria-hidden="true" />
						</button>
					</Tooltip>
				{/if}
			{/if}
		</div>
	</header>

	<!-- Mobile inline feedback banner -->
	{#if errorMsg}
		<p role="alert" class="border-b border-red-500/30 bg-red-500/10 px-4 py-1.5 text-xs font-medium text-red-700 lg:hidden dark:text-red-300">
			{errorMsg}
		</p>
	{/if}

	<!-- 3-Pane Studio Workspace -->
	<div class="flex min-h-0 flex-1 overflow-hidden">
		<!-- Left Rail -->
		<aside class="flex w-72 shrink-0 flex-col border-r border-border bg-surface">
			<Tabs.Root bind:value={leftTab} class="flex min-h-0 flex-1 flex-col">
				<Tabs.List class="grid shrink-0 grid-cols-4 border-b border-border px-2 pt-2">
					<Tabs.Trigger
						value="pages"
						class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
						data-testid="builder-tab-pages"
					>
						Pages
					</Tabs.Trigger>
					<Tabs.Trigger
						value="blocks"
						class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
						data-testid="builder-tab-blocks"
					>
						Blocks
					</Tabs.Trigger>
					<Tabs.Trigger
						value="add"
						class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
						data-testid="builder-tab-add"
					>
						Add
					</Tabs.Trigger>
					<Tabs.Trigger
						value="site"
						class="cursor-pointer border-b-2 border-transparent py-2 text-xs font-medium text-muted transition-colors outline-none hover:text-text data-[state=active]:border-accent data-[state=active]:text-text"
						data-testid="builder-tab-site"
					>
						Site
					</Tabs.Trigger>
				</Tabs.List>

				<!-- Pages Manager Tab -->
				<Tabs.Content value="pages" class="flex min-h-0 flex-1 flex-col outline-none">
					<PagesManagerPanel
						{pages}
						{activePageId}
						webProjectId={data.webProjectId}
						onSelect={switchPage}
						onNewPage={() => {
							createError = null;
							newPageOpen = true;
						}}
						onDuplicate={(pg) => void duplicatePage(pg)}
						onDelete={requestDeletePage}
					/>
				</Tabs.Content>

				<!-- Blocks Outline Tab -->
				<Tabs.Content value="blocks" class="flex min-h-0 flex-1 flex-col outline-none">
					<div class="flex-1 overflow-y-auto p-3">
						{#if !activePage}
							<p class="py-8 text-center text-xs text-muted">Create a page to start adding blocks.</p>
						{:else if currentBlocks.length === 0}
							<div class="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-10 text-center">
								<LayoutTemplate size={20} class="text-muted/60" aria-hidden="true" />
								<p class="text-xs text-muted">This page has no blocks yet.</p>
							</div>
						{:else}
							<ul class="space-y-1.5" aria-label="Page blocks">
								{#each currentBlocks as block, idx (block.id)}
									{const isSelected = $derived(selectedBlockId === block.id)}
									<li
										draggable={true}
										ondragstart={(e) => {
											dragIndex = idx;
											if (e.dataTransfer) {
												e.dataTransfer.effectAllowed = 'move';
												e.dataTransfer.setData('text/plain', String(idx));
											}
										}}
										ondragover={(e) => {
											e.preventDefault();
											dropIndex = idx;
										}}
										ondragleave={() => {
											if (dropIndex === idx) dropIndex = null;
										}}
										ondrop={(e) => {
											e.preventDefault();
											if (dragIndex !== null && dragIndex !== idx) {
												reorderBlock(dragIndex, idx);
											}
											dragIndex = null;
											dropIndex = null;
										}}
										ondragend={() => {
											dragIndex = null;
											dropIndex = null;
										}}
										class={[
											'group flex items-center gap-1.5 rounded-xl border p-2 transition-all',
											isSelected
												? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
												: 'border-border bg-surface hover:border-border-strong',
											dropIndex === idx && dragIndex !== idx && 'border-dashed border-accent',
											block.hidden && 'opacity-55'
										]}
									>
										<span class="cursor-grab text-muted/50 hover:text-muted" aria-hidden="true">
											<GripVertical size={13} />
										</span>
										<button
											type="button"
											onclick={() => (selectedBlockId = block.id)}
											class="min-w-0 flex-1 cursor-pointer text-left"
										>
											<span class="block truncate text-xs font-semibold text-text">
												{blockLabel(block.type)}
											</span>
											<span class="block truncate text-[10px] text-muted">
												{blockSummary(block)}
											</span>
										</button>
										<div class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
											<button
												type="button"
												aria-label="Move block up"
												disabled={idx === 0}
												onclick={() => moveBlock(idx, -1)}
												class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text disabled:opacity-30"
											>
												<ArrowUp size={11} aria-hidden="true" />
											</button>
											<button
												type="button"
												aria-label="Move block down"
												disabled={idx === currentBlocks.length - 1}
												onclick={() => moveBlock(idx, 1)}
												class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text disabled:opacity-30"
											>
												<ArrowDown size={11} aria-hidden="true" />
											</button>
											<button
												type="button"
												aria-label={block.hidden ? 'Show block' : 'Hide block'}
												onclick={() => toggleBlockHidden(block.id)}
												class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text"
											>
												{#if block.hidden}
													<EyeOff size={11} aria-hidden="true" />
												{:else}
													<Eye size={11} aria-hidden="true" />
												{/if}
											</button>
											<button
												type="button"
												aria-label="Duplicate block"
												onclick={() => duplicateBlock(block.id)}
												class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text"
											>
												<Copy size={11} aria-hidden="true" />
											</button>
											<button
												type="button"
												aria-label="Delete block"
												onclick={() => deleteBlock(block.id)}
												class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"
											>
												<Trash2 size={11} aria-hidden="true" />
											</button>
										</div>
									</li>
								{/each}
							</ul>
						{/if}
					</div>
					<div class="shrink-0 border-t border-border p-3">
						<button
							type="button"
							disabled={!activePage}
							onclick={() => (leftTab = 'add')}
							class="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong bg-surface-alt/50 py-2 text-xs font-medium text-text transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
						>
							<Plus size={14} aria-hidden="true" />
							Add block
						</button>
					</div>
				</Tabs.Content>

				<!-- Add Block Catalog Tab -->
				<Tabs.Content value="add" class="flex min-h-0 flex-1 flex-col outline-none">
					<div class="shrink-0 border-b border-border p-3">
						<div class="relative">
							<Search size={13} class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" aria-hidden="true" />
							<input
								type="search"
								bind:value={searchQuery}
								placeholder="Search blocks…"
								class="w-full rounded-lg border border-border bg-surface py-1.5 pr-3 pl-8 text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none"
							/>
						</div>
					</div>
					<div class="flex-1 space-y-4 overflow-y-auto p-3">
						{#each BLOCK_CATEGORIES as category (category)}
							{const entries = $derived(filteredCatalog.filter((b) => b.category === category))}
							{#if entries.length > 0}
								<div class="space-y-1.5">
									<span class="block px-1 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
										{category}
									</span>
									<div class="space-y-1">
										{#each entries as entry (entry.type)}
											<button
												type="button"
												disabled={!activePage}
												onclick={() => addBlock(entry.type)}
												data-testid="add-block-{entry.type}"
												class="flex w-full cursor-pointer flex-col rounded-xl border border-border bg-surface p-2.5 text-left transition-all hover:border-accent hover:bg-accent-soft/30 disabled:cursor-not-allowed disabled:opacity-45"
											>
												<span class="text-xs font-semibold text-text">{entry.label}</span>
												<span class="mt-0.5 text-[11px] leading-snug text-muted">{entry.description}</span>
											</button>
										{/each}
									</div>
								</div>
							{/if}
						{/each}
						{#if filteredCatalog.length === 0}
							<p class="py-8 text-center text-xs text-muted">No blocks match “{searchQuery}”.</p>
						{/if}
					</div>
				</Tabs.Content>

				<!-- Site Theme & Brand Settings Tab -->
				<Tabs.Content value="site" class="min-h-0 flex-1 overflow-y-auto outline-none">
					<ThemeCustomizerPanel
						theme={siteTheme}
						{previewDark}
						onChange={(next) => {
							siteTheme = next;
							previewDark = next.defaultMode === 'dark';
						}}
						onSaved={flashStatus}
						onError={flashError}
						onOpenSettings={() => (siteSettingsOpen = true)}
					/>
					<div class="border-t border-border p-4">
						<div class="rounded-xl border border-border bg-surface-alt/55 p-3.5">
							<div class="flex items-start gap-2.5">
								<span class="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
									<Globe size={14} aria-hidden="true" />
								</span>
								<div class="min-w-0">
									<h3 class="text-xs font-semibold text-text">Brand, Header, Footer &amp; SEO</h3>
									<p class="mt-0.5 text-[11px] leading-snug text-muted">
										Edit logo, navigation chrome, social links, SEO defaults, and URL redirects in one drawer.
									</p>
								</div>
							</div>
							<button
								type="button"
								onclick={() => (siteSettingsOpen = true)}
								class="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
								data-testid="builder-open-site-settings-btn"
							>
								<span>Open Site Settings</span>
							</button>
						</div>
					</div>
				</Tabs.Content>
			</Tabs.Root>
		</aside>

		<!-- Center Canvas -->
		<main class="relative min-w-0 flex-1 overflow-y-auto bg-surface-alt/60 p-6 studio-dot-grid">
			{#if !activePage}
				<div class="flex h-full items-center justify-center">
					<div class="max-w-sm rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
						<div class="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
							<LayoutTemplate size={22} aria-hidden="true" />
						</div>
						<h2 class="font-serif text-2xl tracking-tight text-text">Create your first page</h2>
						<p class="mt-2 text-xs leading-relaxed text-muted">
							Build fast, theme-aware pages with structured blocks, live preview, and full SEO controls.
						</p>
						<button
							type="button"
							onclick={() => {
								createError = null;
								newPageOpen = true;
							}}
							class="mt-5 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
						>
							<Plus size={14} aria-hidden="true" />
							Create page
						</button>
					</div>
				</div>
			{:else}
				<div
					data-template={siteTheme.template ?? DEFAULT_SITE_TEMPLATE}
					data-accent={siteTheme.accent}
					data-theme-mode={previewDark ? 'dark' : 'light'}
					style={previewStyleVars}
					class={[
						'mx-auto min-h-[540px] w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] shadow-sm transition-all duration-300',
						viewportWidthClass
					]}
					data-testid="builder-preview-canvas"
				>
					{#if currentBlocks.length === 0}
						<div class="flex min-h-[480px] flex-col items-center justify-center gap-3 p-10 text-center">
							<LayoutTemplate size={28} class="text-[var(--text-muted)]/60" aria-hidden="true" />
							<h2 class="font-serif text-2xl text-[var(--text)]">Empty canvas</h2>
							<p class="max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
								Pick a block from the catalog to start composing “{activePage.title}”.
							</p>
							<button
								type="button"
								onclick={() => (leftTab = 'add')}
								class="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
							>
								<Plus size={13} aria-hidden="true" />
								Add a block
							</button>
						</div>
					{:else}
						<div class="p-4 sm:p-6">
							<PageBlocks
								blocks={currentBlocks}
								previewMode
								{selectedBlockId}
								onSelectBlock={(id) => (selectedBlockId = id)}
							/>
						</div>
					{/if}
				</div>
			{/if}
		</main>

		<!-- Right Inspector -->
		<aside class="flex w-80 shrink-0 flex-col border-l border-border bg-surface">
			{#if !activePage}
				<div class="flex h-full items-center justify-center p-6 text-center text-xs text-muted">
					Select or create a page to inspect its settings.
				</div>
			{:else if selectedBlock}
				<div class="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
					<button
						type="button"
						onclick={() => (selectedBlockId = null)}
						class="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-text"
					>
						<ArrowLeft size={13} aria-hidden="true" />
						<span>{blockLabel(selectedBlock.type)}</span>
					</button>
					<div class="flex items-center gap-1">
						<Tooltip text="Duplicate block">
							<button
								type="button"
								aria-label="Duplicate block"
								onclick={() => duplicateBlock(selectedBlock.id)}
								class="grid size-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-text"
							>
								<Copy size={13} aria-hidden="true" />
							</button>
						</Tooltip>
						<Tooltip text="Delete block">
							<button
								type="button"
								aria-label="Delete block"
								onclick={() => deleteBlock(selectedBlock.id)}
								class="grid size-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-red-500/10 hover:text-red-600"
							>
								<Trash2 size={13} aria-hidden="true" />
							</button>
						</Tooltip>
					</div>
				</div>
				<div class="min-h-0 flex-1 overflow-y-auto">
					<BlockInspector block={selectedBlock} onUpdate={updateBlock} />
				</div>
			{:else}
				<div class="min-h-0 flex-1 overflow-y-auto">
					<PageSeoInspector
						title={activePage.title}
						slug={activePage.slug}
						description={activePage.description}
						showInNav={activePage.showInNav}
						sortOrder={activePage.sortOrder}
						seo={activePage.seo}
						isSystem={activeIsSystem}
						siteHost={data.siteHost}
						onUpdate={updatePageMeta}
					/>
				</div>
			{/if}
		</aside>
	</div>
</div>

<!-- Create New Page Dialog -->
<NewPageDialog
	bind:open={newPageOpen}
	busy={creatingPage}
	error={createError}
	onCreate={(payload) => void createPage(payload)}
/>

<!-- Site Settings Sheet (Brand, Header, Footer, SEO & Redirects) -->
<Sheet bind:open={siteSettingsOpen} side="right" widthClass="w-[min(96vw,780px)]" ariaLabel="Brand, Header, Footer & SEO settings">
	<div class="flex shrink-0 items-center justify-between border-b border-border bg-surface px-6 py-4">
		<div>
			<h2 class="text-base font-semibold text-text">Brand, Header, Footer &amp; SEO</h2>
			<p class="text-xs text-muted">Shared site identity and redirect rules for <span class="font-mono text-text">{data.siteHost}</span>.</p>
		</div>
		<button
			type="button"
			onclick={() => (siteSettingsOpen = false)}
			aria-label="Close site settings"
			class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt hover:text-text"
		>
			<X size={18} aria-hidden="true" />
		</button>
	</div>
	<div class="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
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
</Sheet>

<!-- Delete Page Confirm Dialog -->
<ConfirmDialog
	bind:open={deleteConfirmOpen}
	title="Delete page?"
	message={deleteTargetPage
		? `Permanently delete “${deleteTargetPage.title}” (${routePathFor(deleteTargetPage.slug)}) and all of its blocks?`
		: ''}
	confirmLabel="Delete page"
	danger
	busy={deletingPage}
	testid="builder-delete-confirm"
	onconfirm={() => void deleteActivePage()}
	oncancel={() => {
		deleteConfirmOpen = false;
		deleteTargetId = null;
	}}
/>
