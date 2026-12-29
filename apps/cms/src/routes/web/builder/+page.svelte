<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { Tabs } from 'bits-ui';
	import {
		ArrowLeft,
		Check,
		Command,
		Copy,
		Eye,
		ExternalLink,
		Settings,
		Video,
		Keyboard,
		LayoutTemplate,
		Loader2,
		Lock,
		Moon,
		PanelLeft,
		PanelTop,
		Plus,
		Redo2,
		Save,
		Send,
		SlidersHorizontal,
		Sun,
		Trash2,
		Undo2,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import Tooltip from '#lib/components/ui/Tooltip.svelte';
	import {
		BLOCK_CATALOG,
		BLOCK_PRESETS,
		createDefaultBlock,
		DEFAULT_PAGE_SEO,
		makeBlockId,
		SYSTEM_PAGE_SLUGS,
		type BlockPreset,
		type BlockType,
		type BuilderDragPayload,
		type FooterBlock,
		type HeaderBlock,
		type PageBlock,
		type PageStatus,
		type SitePageRecord,
		type SitePageSeo
	} from '#ui/blocks.js';
	import { CUSTOM_BLOCK_SNIPPETS } from '#ui/custom-blocks.js';
	import PageBlocks from '#ui/components/PageBlocks.svelte';
	import { DEFAULT_SITE_TEMPLATE, getSiteTemplate } from '#ui/templates.js';
	import { DEFAULT_SITE_THEME, designTokensToStyle, getAccentOption, type SiteTheme } from '#ui/theme.js';
	import BlockCatalogPanel from './BlockCatalogPanel.svelte';
	import { CUSTOM_CHROME_SLUGS } from '#ui/custom-blocks.js';
	import { previewPath } from '#ui/preview-path.js';
	import { canCompact, compactSections, reviewPage } from '#ui/page-review.js';
	import PageHistory from './PageHistory.svelte';
	import BlockInspector from './BlockInspector.svelte';
	import BlocksOutlinePanel from './BlocksOutlinePanel.svelte';
	import BuilderCommandPalette from './BuilderCommandPalette.svelte';
	import CanvasChromeFrame from './CanvasChromeFrame.svelte';
	import NewPageDialog from './NewPageDialog.svelte';
	import PageSeoInspector from './PageSeoInspector.svelte';
	import PagesManagerPanel from './PagesManagerPanel.svelte';
	import ShortcutsDialog from './ShortcutsDialog.svelte';
	import ThemeCustomizerPanel from './ThemeCustomizerPanel.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function isSystemPage(pg: SitePageRecord | null | undefined): boolean {
		if (!pg) return false;
		return Boolean(pg.isSystem) || SYSTEM_PAGE_SLUGS.has(pg.slug);
	}

	function routePathFor(slug: string): string {
		return previewPath(slug, data.youtube.routeSlug);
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
		initialPanel === 'theme' ? 'site' : 'blocks'
	);
	let viewport = $state<'desktop' | 'tablet' | 'mobile'>('desktop');
	let previewDark = $state(untrack(() => (data.siteTheme?.defaultMode ?? 'system') === 'dark'));
	let showChrome = $state(false);
	let inspectorOpen = $state(false);
	let mobileRailOpen = $state(false);
	let emptyDropActive = $state(false);
	let activeDrag = $state<BuilderDragPayload | null>(null);
	let insertAtIndex = $state<number | null>(null);
	let commandOpen = $state(false);
	let shortcutsOpen = $state(false);
	let pendingSwitchPageId = $state<string | null>(null);
	let discardConfirmOpen = $state(false);
	let selectedBlockId = $state<string | null>(null);
	let selectedCustomNodeId = $state<string | null>(null);
	const youtube = $derived(data.youtube);
	const content = $derived(data.siteContent);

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
	let openingPreview = $state(false);
	let beforeEdits: SitePageRecord | null = null;

	// Undo / Redo snapshot stack for blocks
	let undoStack = $state<PageBlock[][]>([]);
	let redoStack = $state<PageBlock[][]>([]);
	let pendingEditSnapshot: PageBlock[] | null = null;
	let editSnapshotTimer: ReturnType<typeof setTimeout> | null = null;
	const MAX_HISTORY = 50;

	// Guard navigation away when there are unsaved changes
	beforeNavigate(({ cancel }) => {
		if (dirty || saving) {
			if (!confirm('You have unsaved changes on this page. Leave without saving?')) {
				cancel();
			}
		}
	});

	function handleBeforeUnload(e: BeforeUnloadEvent) {
		if (dirty || saving) {
			e.preventDefault();
		}
	}

	// Derived active page & properties
	const activePage = $derived(pages.find((p) => p.id === activePageId) ?? null);
	const activeIsSystem = $derived(isSystemPage(activePage));
	const deleteTargetPage = $derived(
		deleteTargetId ? pages.find((p) => p.id === deleteTargetId) ?? null : activePage
	);
	const currentBlocks = $derived(activePage?.blocks ?? []);
	const findings = $derived(reviewPage(currentBlocks));
	const roomyCount = $derived(currentBlocks.filter(canCompact).length);
	const selectedBlock = $derived(
		selectedBlockId ? currentBlocks.find((b) => b.id === selectedBlockId) ?? null : null
	);

	const pageOptions = $derived(
		pages.map((p) => ({
			value: p.id,
			label: `${p.status === 'published' ? '●' : p.liveSlug ? '◐' : '○'} ${p.title}`
		}))
	);

	const viewportWidthLabel = $derived(
		viewport === 'mobile' ? '390px' : viewport === 'tablet' ? '768px' : '100%'
	);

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
		const accentInk = previewDark ? '#111112' : '#ffffff';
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
			`--accent-ink:${accentInk}`,
			`--radius:${radius}`,
			`--max-w:1220px`,
			designTokensToStyle(siteTheme.designTokens)
		].filter(Boolean).join(';');
	});

	const previewSiteData = $derived.by(() => {
		const navLinks = pages
			.filter((p) => (p.status === 'published' || p.liveSlug) && p.showInNav && !p.slug.startsWith('_'))
			.map((p) => ({
				label: p.title,
				href: p.slug === 'home' ? '/' : `/${p.slug}`
			}));
		const social = content?.social;
		const socialItems = [
			social?.github ? { label: 'GitHub', href: social.github, external: true } : null,
			social?.youtube ? { label: 'YouTube', href: social.youtube, external: true } : null,
			social?.linkedin ? { label: 'LinkedIn', href: social.linkedin, external: true } : null,
			social?.x ? { label: 'X', href: social.x, external: true } : null,
			social?.email ? { label: 'Email', href: `mailto:${social.email}`, external: false } : null
		].filter((it): it is { label: string; href: string; external: boolean } => Boolean(it));
		return {
			brand: {
				name: content?.brand?.name || data.siteHost,
				logoUrl: content?.brand?.logoUrl || undefined,
				logoDarkUrl: content?.brand?.logoDarkUrl || undefined,
				logoAlt: content?.brand?.logoAlt || undefined,
				logoMode: content?.brand?.logoMode || 'monogram',
				logoVariant: content?.brand?.logoVariant || 'n',
				logoTone: content?.brand?.logoTone || 'accent'
			},
			navLinks: navLinks.length > 0 ? navLinks : [{ label: 'Home', href: '/' }, { label: 'About', href: '/about' }],
			socialItems,
			currentPath: activePage ? (activePage.slug === 'home' ? '/' : `/${activePage.slug}`) : '/',
			forms: Object.fromEntries(
				(data.forms ?? []).map((f) => [
					f.slug,
					{
						slug: f.slug,
						title: f.title,
						description: f.description,
						fields: f.fields,
						submitLabel: f.settings.submitLabel,
						successMessage: f.settings.successMessage,
						redirectUrl: f.settings.redirectUrl,
						closedMessage: f.settings.closedMessage,
						honeypotEnabled: f.settings.honeypotEnabled,
						accepting: true
					}
				])
			)
		};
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

	function performSwitchPage(nextId: string) {
		if (dirty && beforeEdits) {
			const original = beforeEdits;
			pages = pages.map(p => p.id === original.id ? original : p);
		}
		beforeEdits = null;
		activePageId = nextId;
		selectedBlockId = null;
		insertAtIndex = null;
		undoStack = [];
		redoStack = [];
		if (editSnapshotTimer) {
			clearTimeout(editSnapshotTimer);
			editSnapshotTimer = null;
		}
		pendingEditSnapshot = null;
		dirty = false;
		statusMsg = null;
		errorMsg = null;
	}

	function switchPage(nextId: string) {
		if (nextId === activePageId) return;
		if (saving) return flashStatus('Wait for the current save to finish.');
		if (dirty) {
			pendingSwitchPageId = nextId;
			discardConfirmOpen = true;
			return;
		}
		performSwitchPage(nextId);
	}

	function clonePlain<T>(value: T): T {
		return structuredClone($state.snapshot(value)) as T;
	}

	function pushUndoSnapshot(snapshot: PageBlock[]) {
		if (editSnapshotTimer) {
			clearTimeout(editSnapshotTimer);
			editSnapshotTimer = null;
		}
		if (pendingEditSnapshot) {
			undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), pendingEditSnapshot];
			pendingEditSnapshot = null;
		}
		undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), clonePlain(snapshot)];
		redoStack = [];
	}

	function scheduleEditUndoSnapshot(beforeBlocks: PageBlock[]) {
		if (!pendingEditSnapshot) {
			pendingEditSnapshot = clonePlain(beforeBlocks);
		}
		if (editSnapshotTimer) clearTimeout(editSnapshotTimer);
		editSnapshotTimer = setTimeout(() => {
			if (pendingEditSnapshot) {
				undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), pendingEditSnapshot];
				redoStack = [];
				pendingEditSnapshot = null;
			}
			editSnapshotTimer = null;
		}, 500);
	}

	function mutateActivePage(updater: (p: SitePageRecord) => SitePageRecord, recordUndo = false) {
		if (!activePageId) return;
		const idx = pages.findIndex((p) => p.id === activePageId);
		if (idx < 0) return;
		if (recordUndo) {
			pushUndoSnapshot(pages[idx].blocks);
		}
		if (!dirty) beforeEdits = clonePlain(pages[idx]);
		const updated = updater(pages[idx]);
		pages = pages.map((p, i) => (i === idx ? updated : p));
		dirty = true;
	}

	let creatingGlobalSlot = $state<'_header' | '_footer' | null>(null);

	function buildGlobalFooterBlock(): PageBlock {
		return createDefaultBlock('footer');
	}

	async function openOrCreateGlobalChrome(slot: '_header' | '_footer', chromeBlock?: HeaderBlock | FooterBlock) {
		const existing = pages.find((p) => p.slug === slot);
		const targetType = slot === '_header' ? 'header' : 'footer';
		const label = slot === '_header' ? 'Site Header' : 'Site Footer';
		if (existing) {
			if (activePageId !== existing.id) {
				switchPage(existing.id);
			}
			if (chromeBlock) {
				mutateActivePage(
					(p) => {
						const others = p.blocks.filter((b) => b.type !== targetType);
						const next = [chromeBlock, ...others];
						return { ...p, blocks: next, blockCount: next.length };
					},
					true
				);
				selectedBlockId = chromeBlock.id;
				inspectorOpen = true;
				flashStatus(`Applied to Global ${label} (${slot}). Publish to update every page.`);
			} else {
				const firstId = existing.blocks[0]?.id ?? null;
				if (firstId) selectedBlockId = firstId;
				flashStatus(`Editing global ${label} (${slot}).`);
			}
			return;
		}

		creatingGlobalSlot = slot;
		try {
			const initialBlock =
				chromeBlock ??
				(slot === '_header' ? (createDefaultBlock('header') as HeaderBlock) : buildGlobalFooterBlock());
			const res = await fetch('/api/site/pages', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					title: label,
					slug: slot,
					description: `Global ${slot === '_header' ? 'header' : 'footer'} rendered across every page of the website.`,
					showInNav: false,
					blocks: [initialBlock]
				})
			});
			const payload = (await res.json().catch(() => ({}))) as { page?: SitePageRecord; error?: string };
			if (!res.ok || !payload.page) {
				flashStatus(payload.error || `Could not create global ${slot}.`);
				return;
			}
			pages = [...pages, payload.page];
			activePageId = payload.page.id;
			selectedBlockId = payload.page.blocks[0]?.id ?? null;
			dirty = false;
			inspectorOpen = true;
			flashStatus(`Created Global ${label} (${slot}). Publish to replace the default on every page.`);
		} catch {
			flashStatus(`Network error creating global ${slot}.`);
		} finally {
			creatingGlobalSlot = null;
		}
	}

	function movePageHeaderToGlobal(blockId: string) {
		if (!activePage || activePage.slug === '_header') return;
		const hdr = activePage.blocks.find((b) => b.id === blockId && b.type === 'header') as HeaderBlock | undefined;
		if (!hdr) return;
		mutateActivePage(
			(p) => {
				const next = p.blocks.filter((b) => b.id !== blockId);
				return { ...p, blocks: next, blockCount: next.length };
			},
			true
		);
		void openOrCreateGlobalChrome('_header', hdr);
	}

	function movePageFooterToGlobal(blockId: string) {
		if (!activePage || activePage.slug === '_footer') return;
		const ftr = activePage.blocks.find((b) => b.id === blockId && b.type === 'footer') as FooterBlock | undefined;
		if (!ftr) return;
		mutateActivePage(
			(p) => {
				const next = p.blocks.filter((b) => b.id !== blockId);
				return { ...p, blocks: next, blockCount: next.length };
			},
			true
		);
		void openOrCreateGlobalChrome('_footer', ftr);
	}

	function addBlockAt(type: BlockType, index: number | null = null) {
		if (!activePage) return;
		const blk = createDefaultBlock(type);
		if (type === 'header') {
			if (activePage.slug !== '_header') {
				void openOrCreateGlobalChrome('_header', blk as HeaderBlock);
				return;
			}
			mutateActivePage(
				(p) => {
					const others = p.blocks.filter((b) => b.type !== 'header');
					const next = [blk, ...others];
					return { ...p, blocks: next, blockCount: next.length };
				},
				true
			);
			insertAtIndex = null;
			selectedBlockId = blk.id;
			flashStatus('Updated Global Site Header.');
			return;
		}
		if (type === 'footer') {
			if (activePage.slug !== '_footer') {
				void openOrCreateGlobalChrome('_footer', blk as FooterBlock);
				return;
			}
			mutateActivePage(
				(p) => {
					const others = p.blocks.filter((b) => b.type !== 'footer');
					const next = [blk, ...others];
					return { ...p, blocks: next, blockCount: next.length };
				},
				true
			);
			insertAtIndex = null;
			selectedBlockId = blk.id;
			flashStatus('Updated Global Site Footer.');
			return;
		}
		const at = index ?? insertAtIndex;
		mutateActivePage(
			(p) => {
				const next = p.blocks.slice();
				if (at !== null && at >= 0 && at <= next.length) {
					next.splice(at, 0, blk);
				} else {
					next.push(blk);
				}
				return { ...p, blocks: next, blockCount: next.length };
			},
			true
		);
		insertAtIndex = null;
		selectedBlockId = blk.id;
		flashStatus(`Added ${blockLabel(type)}.`);
		requestAnimationFrame(() => {
			const el = document.querySelector(`[data-block-id="${CSS.escape(blk.id)}"]`);
			el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		});
	}

	function addBlock(type: BlockType) {
		addBlockAt(type, insertAtIndex);
	}

	function addPresetAt(preset: BlockPreset, index: number | null = null) {
		if (!activePage) return;
		const newBlocks = preset.build();
		if (newBlocks.length === 0) return;
		if (newBlocks.every((b) => b.type === 'header')) {
			void openOrCreateGlobalChrome('_header', newBlocks[0] as HeaderBlock);
			return;
		}
		if (newBlocks.every((b) => b.type === 'footer')) {
			void openOrCreateGlobalChrome('_footer', newBlocks[0] as FooterBlock);
			return;
		}
		const at = index ?? insertAtIndex;
		mutateActivePage(
			(p) => {
				const next = p.blocks.slice();
				if (at !== null && at >= 0 && at <= next.length) {
					next.splice(at, 0, ...newBlocks);
				} else {
					next.push(...newBlocks);
				}
				return { ...p, blocks: next, blockCount: next.length };
			},
			true
		);
		insertAtIndex = null;
		selectedBlockId = newBlocks[0].id;
		flashStatus(`Inserted “${preset.label}”.`);
		requestAnimationFrame(() => {
			const el = document.querySelector(`[data-block-id="${CSS.escape(newBlocks[0].id)}"]`);
			el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		});
	}

	function addPreset(preset: BlockPreset) {
		addPresetAt(preset, insertAtIndex);
	}

	function dropPresetById(presetId: string, index: number) {
		const preset = BLOCK_PRESETS.find((p) => p.id === presetId);
		if (preset) addPresetAt(preset, index);
	}

	function selectAndScrollToBlock(id: string) {
		selectedBlockId = id;
		const el = document.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
		el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}

	function handleEmptyCanvasDrop(e: DragEvent) {
		e.preventDefault();
		emptyDropActive = false;
		const drag = activeDrag;
		activeDrag = null;
		if (drag) {
			if (drag.kind === 'preset') {
				dropPresetById(drag.presetId, currentBlocks.length);
				return;
			}
			if (drag.kind === 'block') {
				addBlockAt(drag.type, currentBlocks.length);
				return;
			}
		}
		const dt = e.dataTransfer;
		if (!dt) return;
		const presetId = dt.getData('application/x-noruj-preset');
		if (presetId) {
			dropPresetById(presetId, currentBlocks.length);
			return;
		}
		const blockType = dt.getData('application/x-noruj-block');
		if (blockType) {
			addBlockAt(blockType as BlockType, currentBlocks.length);
			return;
		}
		const plain = dt.getData('text/plain');
		if (plain.startsWith('preset:')) {
			dropPresetById(plain.slice('preset:'.length), currentBlocks.length);
		} else if (plain.startsWith('block:')) {
			addBlockAt(plain.slice('block:'.length) as BlockType, currentBlocks.length);
		}
	}

	function openInsertAt(index: number) {
		insertAtIndex = index;
		commandOpen = true;
	}

	function updateBlock(next: PageBlock) {
		if (activePage) {
			scheduleEditUndoSnapshot(activePage.blocks);
		}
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

	function compactPage() {
		if (!roomyCount) return;
		mutateActivePage(p => ({ ...p, blocks: compactSections(p.blocks) }), true);
		flashStatus('Spacing changed locally. Use Undo to revert.');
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
		const copy = clonePlain(activePage.blocks[idx]);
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
		redoStack = [...redoStack, clonePlain(activePage.blocks)];
		mutateActivePage((p) => ({ ...p, blocks: prev, blockCount: prev.length }), false);
	}

	function redo() {
		if (!activePage || redoStack.length === 0) return;
		const next = redoStack[redoStack.length - 1];
		redoStack = redoStack.slice(0, -1);
		undoStack = [...undoStack, clonePlain(activePage.blocks)];
		mutateActivePage((p) => ({ ...p, blocks: next, blockCount: next.length }), false);
	}

	function handleKeydown(e: KeyboardEvent) {
		const mod = e.metaKey || e.ctrlKey;
		if (mod && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			commandOpen = !commandOpen;
			return;
		}
		if (mod && e.key.toLowerCase() === 's') {
			e.preventDefault();
			if (activePage && dirty) void savePage('draft');
			return;
		}

		const target = e.target as HTMLElement | null;
		const isInput =
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable);
		if (isInput) return;

		if (mod && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			if (e.shiftKey) {
				redo();
			} else {
				undo();
			}
		} else if (mod && e.key.toLowerCase() === 'd' && selectedBlockId) {
			e.preventDefault();
			duplicateBlock(selectedBlockId);
		} else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && selectedBlockId && activePage) {
			const idx = activePage.blocks.findIndex((b) => b.id === selectedBlockId);
			if (idx >= 0) {
				e.preventDefault();
				moveBlock(idx, e.key === 'ArrowUp' ? -1 : 1);
			}
		} else if ((e.key === 'Backspace' || e.key === 'Delete') && selectedBlockId) {
			e.preventDefault();
			deleteBlock(selectedBlockId);
		} else if (e.key === 'Escape' && selectedBlockId && !commandOpen && !shortcutsOpen && !newPageOpen) {
			selectedBlockId = null;
		} else if (e.key === '?' && !mod) {
			e.preventDefault();
			shortcutsOpen = !shortcutsOpen;
		}
	}

	async function createPage(payload: { title: string; slug: string; blocks: PageBlock[] }) {
		if (creatingPage || saving) return;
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
			switchPage(created.id);
			newPageOpen = false;
			flashStatus(`Created “${created.title}”.`);
		} catch (e) {
			createError = e instanceof Error ? e.message : 'Failed to create page.';
		} finally {
			creatingPage = false;
		}
	}

	async function openSavedPreview() {
		if (!activePage || openingPreview || dirty || saving) return;
		const tab = window.open('about:blank', '_blank');
		if (!tab) return flashError('Allow pop-ups to open a preview.');
		tab.opener = null;
		openingPreview = true;
		try {
			const result = await api<{ previewPath: string }>('/api/web/preview-token', {
				method: 'POST',
				json: {
					slug: activePage.slug,
					pageId: activePage.id,
					kind: CUSTOM_CHROME_SLUGS.has(activePage.slug) ? 'chrome' : 'page'
				}
			});
			tab.location.replace(data.siteUrl + result.previewPath);
		} catch (cause) {
			tab.close();
			flashError(cause instanceof Error ? cause.message : 'Could not open preview.');
		} finally {
			openingPreview = false;
		}
	}

	async function restoreVersion(revision: number) {
		if (!activePage || dirty || saving || creatingPage || deletingPage) return;
		const original = activePage;
		saving = true;
		try {
			const { page: restored } = await api<{ page: SitePageRecord }>(`/api/site/pages/${original.id}/revisions`, {
				method: 'POST', json: { revision, expectedUpdatedAt: original.updatedAt }
			});
			if (activePage !== original) {
				beforeEdits = restored;
				pages = pages.map(p => p.id === restored.id ? { ...p, updatedAt: restored.updatedAt, status: restored.status } : p);
				flashStatus('Restored the draft. Your later edits are still unsaved.');
				return;
			}
			pages = pages.map(p => p.id === restored.id ? restored : p);
			performSwitchPage(restored.id);
			flashStatus('Restored as a draft. Preview before publishing.');
		} catch (cause) {
			flashError(cause instanceof Error ? cause.message : 'Could not restore version.');
		} finally {
			saving = false;
		}
	}

	async function savePage(targetStatus: PageStatus) {
		if (!activePage || saving || creatingPage || deletingPage) return;
		if (activePage.status === 'published' && !dirty && targetStatus === 'draft') return;
		saving = true;
		errorMsg = null;
		const submitted = activePage;
		const nextStatus = targetStatus;
		try {
			const res = await api<{ page: SitePageRecord }>(`/api/site/pages/${activePage.id}`, {
				method: 'PATCH',
				json: {
					expectedUpdatedAt: activePage.updatedAt,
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
			const changed = activePage !== submitted;
			pages = pages.map((p) => p.id !== saved.id ? p : p === submitted ? saved :
				{ ...p, status: saved.status, liveSlug: saved.liveSlug, updatedAt: saved.updatedAt, publishedAt: saved.publishedAt });
			beforeEdits = changed ? saved : null;
			if (changed) {
				flashStatus('Saved the earlier version. Later edits are still unsaved.');
				return;
			}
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
		if (creatingPage || saving || isSystemPage(source)) return;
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
			const copiedBlocks = clonePlain(source.blocks).map((b) => ({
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
			switchPage(created.id);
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
		if (!target || isSystemPage(target) || deletingPage || saving) return;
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

<svelte:head><title>Studio · Website</title></svelte:head>
<svelte:window onkeydown={handleKeydown} onbeforeunload={handleBeforeUnload} ondragend={() => (activeDrag = null)} />

<div class="flex h-[calc(100dvh-5.75rem)] min-h-[520px] flex-col bg-bg md:h-[calc(100dvh-3.75rem)]" data-testid="builder-studio">
	<!-- Top Studio Bar -->
	<header class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2">
		<!-- Left: Page switcher & New -->
		<div class="flex min-w-0 items-center gap-2">
			<button
				type="button"
				onclick={() => (mobileRailOpen = !mobileRailOpen)}
				aria-label={mobileRailOpen ? 'Close studio panel' : 'Open studio panel'}
				aria-expanded={mobileRailOpen}
				class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text lg:hidden"
			>
				<PanelLeft size={14} aria-hidden="true" />
			</button>
			{#if pages.length > 0 && activePageId}
				<Select
					value={activePageId}
					options={pageOptions}
					ariaLabel="Select page"
					size="sm"
					onValueChange={switchPage}
					class="w-36 sm:w-56"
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
					{activePage.status === 'published' ? 'Published' : activePage.liveSlug ? 'Live + draft' : 'Draft'}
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
			<div class="hidden items-center gap-1.5 md:flex">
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
				<span class="hidden rounded-md bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-muted xl:inline-block">
					{viewportWidthLabel}
				</span>
			</div>
			<Tooltip text={showChrome ? 'Hide header & footer chrome' : 'Preview header & footer chrome'}>
				<button
					type="button"
					onclick={() => (showChrome = !showChrome)}
					aria-label={showChrome ? 'Hide site header and footer preview' : 'Show site header and footer preview'}
					aria-pressed={showChrome}
					class={[
						'grid size-8 cursor-pointer place-items-center rounded-lg border transition-colors',
						showChrome
							? 'border-accent bg-accent-soft text-accent'
							: 'border-border bg-surface text-muted hover:border-border-strong hover:text-text'
					]}
					data-testid="builder-chrome-toggle-btn"
				>
					<PanelTop size={14} aria-hidden="true" />
				</button>
			</Tooltip>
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
				<Tooltip text="Command palette (⌘K)">
					<button
						type="button"
						onclick={() => (commandOpen = true)}
						aria-label="Open command palette"
						class="grid size-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text"
						data-testid="builder-command-btn"
					>
						<Command size={14} aria-hidden="true" />
					</button>
				</Tooltip>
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
				<Tooltip text="Keyboard shortcuts (?)">
					<button
						type="button"
						onclick={() => (shortcutsOpen = true)}
						aria-label="Show keyboard shortcuts"
						class="hidden size-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text sm:grid"
					>
						<Keyboard size={14} aria-hidden="true" />
					</button>
				</Tooltip>
			</div>
		</div>

		<!-- Right: Status & Actions -->
		<div class="flex min-w-0 flex-wrap items-center gap-1.5">
			{#if statusMsg}
				<span role="status" class="hidden items-center gap-1 text-xs font-medium text-emerald-700 lg:inline-flex dark:text-emerald-300">
					<Check size={13} aria-hidden="true" />
					{statusMsg}
				</span>
			{:else if errorMsg}
				<span role="alert" class="hidden max-w-xs text-xs font-medium text-red-600 lg:inline-flex dark:text-red-400">
					{errorMsg}
				</span>
			{/if}

			{#if activePage}
				<Tooltip text={inspectorOpen ? 'Hide style & SEO inspector' : 'Show style & SEO inspector'}>
					<button
						type="button"
						onclick={() => (inspectorOpen = !inspectorOpen)}
						aria-pressed={inspectorOpen}
						class={[
							'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
							inspectorOpen
								? 'border-accent bg-accent-soft text-accent'
								: 'border-border bg-surface text-text hover:border-border-strong hover:bg-surface-alt'
						]}
						data-testid="builder-inspector-toggle-btn"
					>
						<SlidersHorizontal size={13} aria-hidden="true" />
						<span class="hidden sm:inline">Inspector</span>
					</button>
				</Tooltip>

				{#if activePage.liveSlug}
					<Tooltip text="Open live page">
						<a
							href={`${data.siteUrl}${routePathFor(activePage.liveSlug)}`}
							target="_blank"
							rel="noopener noreferrer"
							aria-label="Open live page"
							class="grid size-8 place-items-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text"
						>
							<ExternalLink size={14} aria-hidden="true" />
						</a>
					</Tooltip>
				{/if}

				{#if activePage.status === 'draft' && data.canManage}
					<Tooltip text={dirty ? 'Save your draft before previewing' : 'Preview saved draft in a new tab'}>
						<button
							type="button"
							disabled={dirty || openingPreview || saving}
							onclick={openSavedPreview}
							aria-label="Preview saved draft in a new tab"
							data-testid="builder-preview-draft-btn"
							class="grid size-8 cursor-pointer place-items-center rounded-lg border border-border text-muted hover:bg-surface-alt disabled:opacity-50"
						>
							<Eye size={14} aria-hidden="true" />
						</button>
					</Tooltip>
				{/if}
				<button
					type="button"
					disabled={saving || !dirty}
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
					<span>{activePage.liveSlug ? 'Update live' : 'Publish'}</span>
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
	{:else if statusMsg}
		<p role="status" class="border-b border-border bg-surface-alt px-4 py-2 text-xs text-text lg:hidden">{statusMsg}</p>
	{/if}

	<!-- 3-Pane Studio Workspace -->
	<div class="relative flex min-h-0 flex-1 overflow-hidden">
		{#if mobileRailOpen}
			<button
				type="button"
				aria-label="Close studio panel"
				onclick={() => (mobileRailOpen = false)}
				class="fixed inset-0 z-30 bg-black/35 lg:hidden"
			></button>
		{/if}
		<!-- Left Rail -->
		<aside
			class={[
				'flex w-72 shrink-0 flex-col border-r border-border bg-surface',
				mobileRailOpen
					? 'fixed inset-y-0 left-0 z-40 shadow-xl lg:static lg:z-auto lg:shadow-none'
					: 'hidden lg:flex'
			]}
		>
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
						Hierarchy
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
						{creatingGlobalSlot}
						onSelect={switchPage}
						onCreateGlobalSlot={(slot) => void openOrCreateGlobalChrome(slot)}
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
					<BlocksOutlinePanel
						hasActivePage={Boolean(activePage)}
						blocks={currentBlocks}
						{selectedBlockId}
						{activeDrag}
						onSelect={selectAndScrollToBlock}
						onMove={moveBlock}
						onReorder={reorderBlock}
						onDropNewBlock={addBlockAt}
						onDropNewPreset={dropPresetById}
						onDragStartPayload={(p) => (activeDrag = p)}
						onDragEndPayload={() => (activeDrag = null)}
						onToggleHidden={toggleBlockHidden}
						onDuplicate={duplicateBlock}
						onDelete={deleteBlock}
						onUpdateBlock={updateBlock}
						onSelectCustomNode={(blockId, nodeId) => {
							selectAndScrollToBlock(blockId);
							selectedCustomNodeId = nodeId;
						}}
						onOpenAdd={() => {
							insertAtIndex = null;
							leftTab = 'add';
						}}
					/>
				</Tabs.Content>

				<!-- Add Block Catalog & Section Presets Tab -->
				<Tabs.Content value="add" class="flex min-h-0 flex-1 flex-col outline-none">
					<BlockCatalogPanel
						disabled={!activePage}
						{insertAtIndex}
						onAddBlock={addBlock}
						onAddPreset={addPreset}
						onCancelInsertAt={() => (insertAtIndex = null)}
						onDragStartPayload={(p) => (activeDrag = p)}
						onDragEndPayload={() => (activeDrag = null)}
					/>
				</Tabs.Content>

				<!-- Site Theme & Brand Settings Tab -->
				<Tabs.Content value="site" class="min-h-0 flex-1 overflow-y-auto outline-none">
					<div class="space-y-2 border-b border-border p-3">
						<a href="/web/settings" data-testid="builder-open-site-settings-btn"
							class="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text hover:bg-surface-alt">
							<Settings size={14} aria-hidden="true" /> Site settings
						</a>
						<a href="/web/integrations" data-testid="builder-open-youtube"
							class="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-left text-text hover:bg-surface-alt">
							<Video size={14} class="shrink-0 text-accent" aria-hidden="true" />
							<span class="min-w-0 text-xs font-medium">YouTube integration
								<span class="block truncate text-[11px] font-normal text-muted">{!youtube.enabled ? 'Disabled' : youtube.channelHandle || 'Set up channel'}</span>
							</span>
						</a>
					</div>
					<ThemeCustomizerPanel
						theme={siteTheme}
						{previewDark}
						onChange={(next) => {
							siteTheme = next;
							previewDark = next.defaultMode === 'dark';
						}}
						onSaved={flashStatus}
						onError={flashError}
					/>
				</Tabs.Content>
			</Tabs.Root>
		</aside>

		<!-- Center Canvas -->
		<section
			aria-label="Page canvas"
			class="relative min-w-0 flex-1 overflow-y-auto bg-surface-alt/60 p-6 studio-dot-grid"
			ondragover={(e) => {
				if (!activePage) return;
				e.preventDefault();
				if (e.dataTransfer) {
					e.dataTransfer.dropEffect = activeDrag?.kind === 'move' ? 'move' : 'copy';
				}
			}}
			ondrop={(e) => {
				if (!activePage) return;
				handleEmptyCanvasDrop(e);
			}}
		>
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
					style:container="studio / inline-size"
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
						<div
							role="region"
							aria-label="Drop a block or preset to start building"
							ondragover={(e) => {
								e.preventDefault();
								emptyDropActive = true;
							}}
							ondragleave={() => (emptyDropActive = false)}
							ondrop={handleEmptyCanvasDrop}
							class={[
								'flex min-h-[480px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors',
								emptyDropActive
									? 'border-[var(--accent)] bg-[var(--accent-soft)]/30'
									: 'border-transparent'
							]}
						>
							<LayoutTemplate size={28} class="text-[var(--text-muted)]/60" aria-hidden="true" />
							<h2 class="font-serif text-2xl text-[var(--text)]">
								{emptyDropActive ? 'Drop to add section' : 'Empty canvas'}
							</h2>
							<p class="max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
								Drag a block or preset from the Add tab right onto this canvas, or click below to browse.
							</p>
							<button
								type="button"
								onclick={() => {
									insertAtIndex = null;
									leftTab = 'add';
								}}
								class="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
							>
								<Plus size={13} aria-hidden="true" />
								Add a block or preset
							</button>
						</div>
					{:else if showChrome}
						<CanvasChromeFrame
							siteName={content?.brand?.name || data.siteHost}
							{pages}
							activeSlug={activePage.slug}
							headerVariant={content?.header?.variant ?? 'classic'}
							footerVariant={content?.footer?.variant ?? 'classic'}
							siteData={previewSiteData}
							announcement={content?.header?.announcementEnabled
								? content?.header?.announcementText || ''
								: ''}
						>
							{#if activePage.slug !== '_header' && currentBlocks.some((b) => b.type === 'header')}
								{const duplicateHeader = $derived(currentBlocks.find((b) => b.type === 'header'))}
								<div class="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200">
									<span>
										This page contains a local header block, which duplicates the global header.
									</span>
									{#if duplicateHeader}
										<button
											type="button"
											onclick={() => movePageHeaderToGlobal(duplicateHeader.id)}
											class="cursor-pointer rounded-lg border border-amber-600/35 bg-surface px-2.5 py-1 text-[11px] font-semibold text-text hover:bg-surface-alt"
										>
											Move to Global Header
										</button>
									{/if}
								</div>
							{/if}
							{#if activePage.slug !== '_footer' && currentBlocks.some((b) => b.type === 'footer')}
								{const duplicateFooter = $derived(currentBlocks.find((b) => b.type === 'footer'))}
								<div class="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200">
									<span>
										This page contains a local footer block, which duplicates the global footer.
									</span>
									{#if duplicateFooter}
										<button
											type="button"
											onclick={() => movePageFooterToGlobal(duplicateFooter.id)}
											class="cursor-pointer rounded-lg border border-amber-600/35 bg-surface px-2.5 py-1 text-[11px] font-semibold text-text hover:bg-surface-alt"
										>
											Move to Global Footer
										</button>
									{/if}
								</div>
							{/if}
							<div class={viewport === 'mobile' ? 'p-2' : 'p-4 sm:p-6'}>
								<PageBlocks
									blocks={currentBlocks}
									siteData={previewSiteData}
									previewMode
									{selectedBlockId}
									{activeDrag}
									onSelectBlock={(id) => (selectedBlockId = id)}
									onUpdateBlock={updateBlock}
									onOpenInspector={(id) => {
										selectedBlockId = id;
										inspectorOpen = true;
									}}
									onInsertAt={openInsertAt}
									onDropNewBlock={addBlockAt}
									onDropNewPreset={dropPresetById}
									onReorderBlock={reorderBlock}
									onDragStartPayload={(p) => (activeDrag = p)}
									onDragEndPayload={() => (activeDrag = null)}
									onMoveBlock={moveBlock}
									onDuplicateBlock={duplicateBlock}
									onToggleHidden={toggleBlockHidden}
									onDeleteBlock={deleteBlock}
								/>
							</div>
						</CanvasChromeFrame>
					{:else}
						<div class={viewport === 'mobile' ? 'p-2' : 'p-4 sm:p-6'}>
							<PageBlocks
								blocks={currentBlocks}
								siteData={previewSiteData}
								previewMode
								{selectedBlockId}
								{activeDrag}
								onSelectBlock={(id) => (selectedBlockId = id)}
								onUpdateBlock={updateBlock}
								onOpenInspector={(id) => {
									selectedBlockId = id;
									inspectorOpen = true;
								}}
								onInsertAt={openInsertAt}
								onDropNewBlock={addBlockAt}
								onDropNewPreset={dropPresetById}
								onReorderBlock={reorderBlock}
								onDragStartPayload={(p) => (activeDrag = p)}
								onDragEndPayload={() => (activeDrag = null)}
								onMoveBlock={moveBlock}
								onDuplicateBlock={duplicateBlock}
								onToggleHidden={toggleBlockHidden}
								onDeleteBlock={deleteBlock}
							/>
						</div>
					{/if}
				</div>
			{/if}
		</section>

		<!-- Collapsible Right Inspector (closed by default for full live canvas) -->
		{#if inspectorOpen}
			<aside class="fixed inset-y-0 right-0 z-40 flex w-[min(92vw,20rem)] shrink-0 flex-col border-l border-border bg-surface shadow-xl lg:static lg:z-auto lg:w-80 lg:shadow-none">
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
							<Tooltip text="Close inspector">
								<button
									type="button"
									aria-label="Close inspector"
									onclick={() => (inspectorOpen = false)}
									class="grid size-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-text"
								>
									<X size={13} aria-hidden="true" />
								</button>
							</Tooltip>
						</div>
					</div>
					<div class="min-h-0 flex-1 overflow-y-auto">
						{#key selectedBlock.id}
							{#each findings.filter(item => item.blockId === selectedBlock?.id) as finding, i (i)}
								<p class="border-b border-border bg-surface-alt px-4 py-2 text-xs leading-relaxed text-text">{finding.message}</p>
							{/each}
							<BlockInspector
								block={selectedBlock}
								availableForms={data.forms ?? []}
								siteNavLinks={previewSiteData.navLinks ?? []}
								{selectedCustomNodeId}
								onSelectCustomNode={(nodeId) => (selectedCustomNodeId = nodeId)}
								onUpdate={updateBlock}
							/>
						{/key}
					</div>
				{:else}
					<div class="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
						<span class="text-xs font-semibold text-text">Page &amp; SEO</span>
						<button
							type="button"
							aria-label="Close inspector"
							onclick={() => (inspectorOpen = false)}
							class="grid size-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-text"
						>
							<X size={13} aria-hidden="true" />
						</button>
					</div>
					<div class="min-h-0 flex-1 overflow-y-auto">
						{#key activePage.id + ':' + activePage.updatedAt}
							<PageHistory page={activePage} {dirty} {saving} onRestore={restoreVersion} />
						{/key}
						{#if roomyCount || findings.length}
							<section class="space-y-2 border-b border-border p-4 text-xs" aria-label="Page review">
								<h3 class="font-semibold text-text">Page review</h3>
								{#if roomyCount}
									<p class="leading-relaxed text-muted">Reduce outer padding on {roomyCount} {roomyCount === 1 ? 'section' : 'sections'} to 12px per side on mobile and 20px on larger screens.</p>
									<button type="button" onclick={compactPage} data-testid="builder-compact-spacing"
										class="w-full cursor-pointer rounded-md border border-border px-3 py-2 font-medium text-text hover:bg-surface-alt">
										Use compact spacing
									</button>
								{/if}
								{#if findings.length}
									<details>
										<summary class="cursor-pointer py-1 text-muted">{findings.length} {findings.length === 1 ? 'suggestion' : 'suggestions'}</summary>
										{#each findings as finding, i (i)}
											<button
												type="button"
												onclick={() => selectAndScrollToBlock(finding.blockId)}
												class="block w-full cursor-pointer border-t border-border py-2 text-left leading-relaxed text-text hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
											>
												<strong>Block {finding.index + 1}</strong> · {finding.message}
											</button>
										{/each}
									</details>
								{/if}
							</section>
						{/if}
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
		{/if}
	</div>
</div>

<!-- Create New Page Dialog -->
<NewPageDialog
	bind:open={newPageOpen}
	busy={creatingPage}
	error={createError}
	onCreate={(payload) => void createPage(payload)}
/>

<!-- Unsaved Changes Switch Guard -->
<ConfirmDialog
	bind:open={discardConfirmOpen}
	title="Discard unsaved changes?"
	message="You have unsaved edits on this page. Switching pages will discard them."
	confirmLabel="Discard & switch"
	danger
	onconfirm={() => {
		const target = pendingSwitchPageId;
		discardConfirmOpen = false;
		pendingSwitchPageId = null;
		if (target) performSwitchPage(target);
	}}
	oncancel={() => {
		discardConfirmOpen = false;
		pendingSwitchPageId = null;
	}}
/>

<!-- Command Palette (⌘K) -->
<BuilderCommandPalette
	bind:open={commandOpen}
	{pages}
	{previewDark}
	{showChrome}
	onSelectPage={switchPage}
	onAddBlock={addBlock}
	onAddPreset={addPreset}
	onSetViewport={(vp) => (viewport = vp)}
	onToggleDark={() => (previewDark = !previewDark)}
	onToggleChrome={() => (showChrome = !showChrome)}
	published={Boolean(activePage?.liveSlug)}
	onSaveDraft={() => { if (activePage && dirty) void savePage('draft'); }}
	onPublish={() => { if (activePage) void savePage('published'); }}
/>

<!-- Keyboard Shortcuts Cheatsheet (?) -->
<ShortcutsDialog bind:open={shortcutsOpen} />

<!-- Delete Page Confirm Dialog -->
<ConfirmDialog
	bind:open={deleteConfirmOpen}
	title="Delete page?"
	message={deleteTargetPage
		? `Permanently delete “${deleteTargetPage.title}” (${routePathFor(deleteTargetPage.slug)}) including its draft and publication history?`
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
