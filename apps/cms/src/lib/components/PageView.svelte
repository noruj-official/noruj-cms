<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { api, ApiError, uploadImage } from '#lib/api.js';
	import { createAutosave, type SaveState } from '#lib/autosave.js';
	import { docStats, headingsOf, type Heading } from '#lib/page-doc.js';
	import { docCharacters, type PageInfo } from '#lib/page-info.js';
	import { DEFAULT_PAGE_SETTINGS, type CoverPreset, type PageSettings } from '#lib/page-settings.js';
	import { relativeTime } from '#lib/relative-time.js';
	import type { Page, Row } from '#lib/schemas.js';
	import type { VersionSummary } from '#lib/versions.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import DatabaseView from './DatabaseView.svelte';
	import Breadcrumbs from './page/Breadcrumbs.svelte';
	import CoverMenu from './page/CoverMenu.svelte';
	import { COVER_CLASS } from './page/covers.js';
	import { loadedEditor, loadEditor, type EditorComponent } from './page/editor-loader.js';
	import EmojiPicker from './page/EmojiPicker.svelte';
	import { fadeQuick } from './page/motion.js';
	import Outline from './page/Outline.svelte';
	import PageIcon from './page/PageIcon.svelte';
	import { Globe, ImagePlus, LayoutTemplate, Lock, Maximize2, Minimize2, Share2, Star, Trash2 } from '@lucide/svelte';
	import PageOptionsMenu from './page/PageOptionsMenu.svelte';
	import PublishLabSheet from './page/PublishLabSheet.svelte';
	import VersionHistory from './page/VersionHistory.svelte';
	import Backlinks from './page/Backlinks.svelte';

	let {
		page,
		rows,
		settings: initialSettings = DEFAULT_PAGE_SETTINGS,
		initialBacklinks
	}: {
		page: Page;
		rows: Row[];
		settings?: PageSettings;
		initialBacklinks?: { id: string; title: string; icon: string | null; kind: 'doc' }[];
	} = $props();

	// The parent remounts this component per page ({#key}), so capturing initial values is intentional.
	let title = $state(untrack(() => page.title));
	let icon = $state<string | null>(untrack(() => page.icon));
	let cover = $state<string | null>(untrack(() => page.cover_key));
	let favorite = $state(untrack(() => page.favorite));
	let trashed = $state(untrack(() => page.trashed_at !== null));
	let settings = $state<PageSettings>(untrack(() => ({ ...initialSettings })));
	// A locked page is read-only like a trashed one: title, body and database cells cannot change and nothing autosaves.
	// The server refuses every write to it as well (423), so this is the courtesy, not the protection.
	const locked = $derived(settings.locked);
	const readOnly = $derived(trashed || locked);
	let updatedAt = $state(untrack(() => page.updated_at));
	let saveState = $state<SaveState>('saved');
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let popover = $state<'icon' | 'menu' | 'cover' | null>(null);
	let historyOpen = $state(false);
	let mounted = $state(false);
	let now = $state(Date.now());
	let editor = $state<{ focus: () => void } | null>(null);
	let editorHost = $state<HTMLElement>();
	let titleEl = $state<HTMLTextAreaElement>();
	let coverInput: HTMLInputElement;
	let pageMenu = $state<{ focus: () => void }>();
	// A short message that fixes itself ("Link copied"), shown in a live region at the bottom of the screen.
	let toast = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	// The editor is a separate chunk (see editor-loader.ts). If it is already loaded we render it right away; otherwise
	// a skeleton shows until it arrives.
	let EditorComp = $state.raw<EditorComponent | undefined>(untrack(() => loadedEditor()));
	let editorFailed = $state(false);
	// Bumped to remount the editor with new content (after restoring a version).
	let editorKey = $state(0);
	let editorContent = $state.raw<unknown>(untrack(() => page.content));
	// The live document, kept for the outline and the word count.
	let docJson = $state.raw<unknown>(untrack(() => page.content));
	let headings = $state.raw<Heading[]>(untrack(() => (page.kind === 'doc' ? headingsOf(page.content) : [])));
	let stats = $state(untrack(() => (page.kind === 'doc' ? docStats(page.content) : { words: 0, minutes: 0 })));
	let characters = $state(untrack(() => (page.kind === 'doc' ? docCharacters(page.content) : 0)));

	const isLockedError = (e: unknown) => e instanceof ApiError && e.status === 423;
	/** The server says the page is locked (it was locked in another window): follow it, so the page stops offering edits. */
	function lockedElsewhere() {
		if (settings.locked) return;
		settings = { ...settings, locked: true };
		workspace.patchLocal(page.id, { locked: true });
		error = 'This page was locked in another window, so your last change was not saved. Unlock the page to edit it.';
	}
	async function patch(data: object): Promise<Page> {
		try {
			return await api<Page>(`/api/pages/${page.id}`, { method: 'PATCH', json: data });
		} catch (e) {
			if (isLockedError(e)) lockedElsewhere();
			throw e;
		}
	}
	const saved = (p: Page) => void (updatedAt = p.updated_at);
	// Saves that are on their way. A flush has to wait for them too: the autosave helper's own flush returns at once when
	// the latest value has already been handed to the server (e.g. by the debounce) but the answer is still outstanding.
	const inflight = new Set<Promise<unknown>>();
	function tracked<T>(p: Promise<T>): Promise<T> {
		inflight.add(p);
		const done = () => void inflight.delete(p);
		p.then(done, done);
		return p;
	}
	// A save refused with 423 is not retried (that would hit the lock again every few seconds): the message above says what happened.
	const dropIfLocked = (e: unknown) => {
		if (!isLockedError(e)) throw e;
	};
	const titleSave = createAutosave<string>(
		(t) => tracked(patch({ title: t }).then(saved, dropIfLocked)),
		(s) => (saveState = s),
		500
	);
	const contentSave = createAutosave<unknown>(
		(c) => tracked(patch({ content: c }).then(saved, dropIfLocked)),
		(s) => (saveState = s),
		800
	);

	// A rename from the sidebar changes the store, not this component's copy: follow it (the sidebar already saved it).
	$effect(() => {
		const t = workspace.byId(page.id)?.title;
		if (t !== undefined && t !== untrack(() => title)) title = t;
	});

	function onTitleInput() {
		if (/[\r\n]/.test(title)) title = title.replace(/\s*[\r\n]+\s*/g, ' '); // a title is one line, even when pasted with line breaks
		if (readOnly) return;
		workspace.patchLocal(page.id, { title });
		titleSave.schedule(title);
	}
	// The title is a textarea so a long one wraps. Browsers with `field-sizing: content` size it themselves; elsewhere do it by hand.
	const sizesItself = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
	function fitTitle() {
		if (!titleEl || sizesItself) return;
		titleEl.style.height = 'auto';
		titleEl.style.height = `${titleEl.scrollHeight}px`;
	}
	$effect(() => {
		void title;
		fitTitle();
	});
	async function flushAll() {
		await Promise.all([titleSave.flush(), contentSave.flush()]);
		await Promise.allSettled([...inflight]);
	}

	// Enter in the title moves into the editor; if the editor is still loading, it gets focus as soon as it exists.
	let focusWhenReady = false;
	function focusEditor() {
		if (editor) editor.focus();
		else focusWhenReady = true;
	}
	$effect(() => {
		if (editor && focusWhenReady) {
			focusWhenReady = false;
			editor.focus();
		}
	});

	async function ensureEditor() {
		if (EditorComp || page.kind !== 'doc' || trashed) return;
		try {
			EditorComp = await loadEditor();
			editorFailed = false;
		} catch {
			editorFailed = true;
		}
	}

	beforeNavigate(() => void flushAll());
	onMount(() => {
		mounted = true;
		if (page.kind === 'doc' && !trashed && pageState.url.searchParams.get('publish') === '1') {
			publishOpen = true;
		}
		if (page.kind === 'doc' && !readOnly) {
			void (async () => {
				try {
					const res = await api<{ entries?: { source_page_id?: string | null; status?: string }[] }>('/api/studio');
					isLive = Boolean(res.entries?.some((e) => e.source_page_id === page.id && e.status === 'published'));
				} catch {
					/* ignore if offline or not published */
				}
			})();
		}
		void ensureEditor();
		const hide = () => document.visibilityState === 'hidden' && void flushAll();
		document.addEventListener('visibilitychange', hide);
		window.addEventListener('pagehide', hide);
		workspace.flushers.add(flushAll);
		const tick = setInterval(() => (now = Date.now()), 30_000);
		return () => {
			clearInterval(tick);
			clearTimeout(toastTimer);
			workspace.flushers.delete(flushAll);
			document.removeEventListener('visibilitychange', hide);
			window.removeEventListener('pagehide', hide);
		};
	});
	onDestroy(() => void flushAll());

	// Outline and statistics follow the document while typing (debounced: they walk the whole document).
	$effect(() => {
		const doc = docJson;
		if (page.kind !== 'doc') return;
		const t = setTimeout(() => {
			headings = headingsOf(doc);
			stats = docStats(doc);
			characters = docCharacters(doc);
		}, 200);
		return () => clearTimeout(t);
	});

	async function guarded(fn: () => Promise<unknown>) {
		error = null;
		try {
			await fn();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Something went wrong';
		}
	}

	const togglePopover = (name: 'icon' | 'menu' | 'cover') => (popover = popover === name ? null : name);

	function showToast(message: string, ms = 3000) {
		toast = message;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = null), ms);
	}

	const setIcon = (v: string | null) =>
		guarded(async () => {
			const before = icon;
			icon = v;
			popover = null;
			try {
				await patch({ icon: v });
			} catch (e) {
				icon = before; // the server did not take it (locked, image too large, ...): show what is really there
				throw e;
			}
			workspace.patchLocal(page.id, { icon: v });
		});

	// ---- settings (full width, small text, font, cover preset) -------------------------------------------------
	let settingsSeq = 0;
	async function changeSettings(change: Partial<PageSettings>) {
		if (locked && Object.keys(change).some((k) => k !== 'locked')) return; // frozen until unlocked (the server would refuse too)
		const before = settings;
		const seq = ++settingsSeq;
		settings = { ...settings, ...change }; // optimistic
		try {
			const saved = await api<PageSettings>(`/api/pages/${page.id}/settings`, { method: 'PUT', json: change });
			if (seq === settingsSeq) settings = saved;
		} catch (e) {
			if (seq === settingsSeq) settings = before;
			error = e instanceof Error ? e.message : 'Could not save the page settings';
		}
	}

	// ---- cover: an uploaded image OR one of the colour presets, never both ---------------------------------------
	const uploadCover = (file: File | undefined) =>
		file &&
		guarded(async () => {
			const { key } = await uploadImage(file);
			await patch({ cover_key: key });
			cover = key;
			if (settings.coverPreset) await changeSettings({ coverPreset: null });
		});
	const chooseCoverPreset = (p: CoverPreset) =>
		guarded(async () => {
			popover = null;
			if (cover) {
				await patch({ cover_key: null });
				cover = null;
			}
			await changeSettings({ coverPreset: p });
		});
	const removeCover = () =>
		guarded(async () => {
			if (cover) {
				await patch({ cover_key: null });
				cover = null;
			}
			if (settings.coverPreset) await changeSettings({ coverPreset: null });
		});

	// ---- lock ---------------------------------------------------------------------------------------------------------
	// Lock / unlock requests run one after the other, so a quick second click is carried out after the first, never dropped.
	let lockQueue: Promise<void> = Promise.resolve();
	const setLocked = (next: boolean) => void (lockQueue = lockQueue.then(() => applyLock(next)));
	/**
	 * Locks or unlocks the page. Locking makes the page read-only at once (so nothing more can be typed), then saves what
	 * was typed so far (the server refuses saves once it is locked), and only then asks the server. If either fails the
	 * page goes back to what it was.
	 */
	async function applyLock(next: boolean) {
		if (next === settings.locked || trashed) return;
		error = null;
		const before = settings;
		const seq = ++settingsSeq;
		// Locking takes effect at once; unlocking waits for the server (an edit sent before it agrees would be refused).
		if (next) settings = { ...settings, locked: true };
		try {
			if (next) {
				await flushAll();
				if (titleSave.hasPending || contentSave.hasPending) throw new Error('Your latest changes could not be saved yet, so the page was not locked. Try again in a moment.');
			}
			const result = await api<PageSettings>(`/api/pages/${page.id}/settings`, { method: 'PUT', json: { locked: next } });
			if (seq === settingsSeq) settings = result;
			workspace.patchLocal(page.id, { locked: result.locked });
			showToast(result.locked ? 'Page locked' : 'Page unlocked');
		} catch (e) {
			if (seq === settingsSeq) settings = before;
			error = e instanceof Error ? e.message : 'Could not change the lock';
		}
	}

	// ---- opt-in public sharing (read-only link) -------------------------------------------------------------------
	let publishOpen = $state(false);
	let isLive = $state(false);
	let shareUrl = $state<string | null>(null);
	let shareOpen = $state(false);
	let shareBusy = $state(false);

	async function toggleSharePanel() {
		shareOpen = !shareOpen;
		if (!shareOpen || page.kind !== 'doc') return;
		try {
			const res = await api<{ share: { url: string } | null }>(`/api/pages/${page.id}/share`);
			shareUrl = res.share ? new URL(res.share.url, location.origin).href : null;
		} catch {
			/* ignore */
		}
	}
	async function enableShare() {
		shareBusy = true;
		try {
			const res = await api<{ share: { url: string } }>(`/api/pages/${page.id}/share`, { method: 'POST' });
			shareUrl = new URL(res.share.url, location.origin).href;
			showToast('Public read-only link created');
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not enable sharing';
		} finally {
			shareBusy = false;
		}
	}
	async function revokeShare() {
		shareBusy = true;
		try {
			await api(`/api/pages/${page.id}/share`, { method: 'DELETE' });
			shareUrl = null;
			showToast('Public link revoked');
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not revoke sharing';
		} finally {
			shareBusy = false;
		}
	}

	// ---- menu actions ---------------------------------------------------------------------------------------------------
	/** Copies the page's address. Falls back to the old copy command, then to showing the address, where there is no clipboard API. */
	async function copyLink() {
		const url = new URL(`/p/${page.id}`, location.origin).href;
		try {
			await navigator.clipboard.writeText(url);
			return showToast('Link copied');
		} catch {
			/* no clipboard permission, or an insecure page: try the old way */
		}
		const field = document.createElement('textarea');
		field.value = url;
		field.readOnly = true;
		field.setAttribute('aria-hidden', 'true');
		field.style.position = 'fixed';
		field.style.left = '-9999px';
		document.body.appendChild(field);
		field.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch {
			/* not allowed either */
		}
		field.remove();
		showToast(ok ? 'Link copied' : `Copy this link: ${url}`, ok ? 3000 : 12_000);
	}
	const duplicate = () =>
		guarded(async () => {
			await flushAll(); // the copy is made on the server: it must see what is on screen
			const copy = await workspace.duplicate(page.id);
			await goto(`/p/${copy.id}`);
		});

	const toggleFavorite = () =>
		guarded(async () => {
			favorite = !favorite;
			await patch({ favorite });
			workspace.patchLocal(page.id, { favorite });
		});
	const moveToTrash = () => guarded(() => (locked ? Promise.reject(new Error('This page is locked. Unlock it to move it to the trash.')) : workspace.trash(page.id, page.id)));
	const restore = () =>
		guarded(async () => {
			await api(`/api/pages/${page.id}/restore`, { method: 'POST' });
			trashed = false;
			await workspace.refresh();
			location.reload();
		});

	// ---- version history -----------------------------------------------------------------------------------------
	function openHistory() {
		popover = null;
		historyOpen = true;
	}
	function closeHistory() {
		historyOpen = false;
		// The sheet was opened from the page menu, which is gone by now: hand focus back to its button.
		queueMicrotask(() => pageMenu?.focus());
	}
	function onRestored(restored: Page, snapshot: VersionSummary | null) {
		closeHistory();
		title = restored.title;
		updatedAt = restored.updated_at;
		workspace.patchLocal(page.id, { title: restored.title });
		editorContent = restored.content;
		docJson = restored.content;
		headings = headingsOf(restored.content);
		stats = docStats(restored.content);
		characters = docCharacters(restored.content);
		editorKey++; // new editor instance on the restored content
		notice = snapshot ? 'Version restored. What was on the page before is saved in the history.' : 'Version restored.';
	}

	// ---- outline: scroll to a heading and put the caret in it -------------------------------------------------------
	// Tiptap keeps its instance on the editor element (`dom.editor`); used to put the caret where ProseMirror will keep it.
	type EditorDom = HTMLElement & {
		editor?: {
			isEditable: boolean;
			setEditable(editable: boolean, emitUpdate?: boolean): void;
			view: { posAtDOM(node: Node, offset: number): number };
			commands: { focus(position: number, options?: { scrollIntoView?: boolean }): boolean };
		};
	};

	// The editor is told when the page becomes read-only (locked) or editable again. The editor component stays as it is;
	// its Tiptap instance is reached from its element, like the outline does. It exists a moment after the component
	// mounts, hence the few retries. `false` keeps Tiptap from reporting the switch as an edit (which would autosave).
	$effect(() => {
		const host = editorHost;
		const editable = !readOnly;
		void editor;
		void EditorComp;
		void editorKey;
		if (!host) return;
		let frame = 0;
		let tries = 0;
		const apply = () => {
			const ed = host.querySelector<EditorDom>('.tiptap')?.editor;
			if (ed) {
				if (ed.isEditable !== editable) ed.setEditable(editable, false);
			} else if (tries++ < 60) frame = requestAnimationFrame(apply);
		};
		apply();
		return () => cancelAnimationFrame(frame);
	});

	function gotoHeading(index: number) {
		const el = document.querySelectorAll<HTMLElement>('.tiptap h1, .tiptap h2, .tiptap h3')[index];
		if (!el) return;
		const dom = document.querySelector<EditorDom>('.tiptap');
		try {
			// A ProseMirror selection (not a raw DOM one: ProseMirror would put its own caret back and scroll to it).
			dom?.editor?.commands.focus(dom.editor.view.posAtDOM(el, 0), { scrollIntoView: false });
		} catch {
			dom?.focus({ preventScroll: true });
		}
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
	}

	const stateLabel: Record<SaveState, string> = { saved: 'Saved', dirty: 'Unsaved changes…', saving: 'Saving…', error: 'Save failed, will retry' };
	const stateBadgeClass: Record<SaveState, string> = {
		saved: 'bg-surface-alt/70 text-muted',
		dirty: 'bg-accent-soft/80 text-accent',
		saving: 'bg-accent-soft/80 text-accent',
		error: 'bg-red-50 text-red-700 dark:bg-red-950/70 dark:text-red-300'
	};
	const stateDotClass: Record<SaveState, string> = {
		saved: 'bg-emerald-500/80',
		dirty: 'bg-accent',
		saving: 'bg-accent animate-pulse motion-reduce:animate-none',
		error: 'bg-red-500'
	};
	const FONT_CLASS = { sans: 'font-sans', serif: 'font-serif', mono: 'font-mono' } as const;
	const bodyClass = $derived(
		`${FONT_CLASS[settings.font]} ${settings.smallText ? 'text-sm [&_.tiptap]:text-sm [&_.tiptap]:leading-6' : ''}`
	);
	const btn =
		'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-9 max-sm:px-2.5';
	const btnActive = 'bg-accent-soft text-accent hover:bg-accent-soft/80 hover:text-accent';
	const btnDanger = 'hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400';
	const info = $derived<PageInfo>({ createdAt: page.created_at, updatedAt, words: stats.words, characters, minutes: stats.minutes });
	const coverRemoveButton =
		'absolute right-3 bottom-3 rounded-lg border border-border/80 bg-surface/90 px-2.5 py-1 text-xs font-medium text-text opacity-0 shadow-sm backdrop-blur-sm transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none [@media(hover:none)]:opacity-100';
</script>

<svelte:head><title>{title || 'Untitled'}</title></svelte:head>
<svelte:window onresize={fitTitle} />

{#if trashed}
	<div class="flex items-center gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" data-testid="trashed-banner">
		This page is in the trash.
		<button type="button" class="underline" onclick={restore}>Restore</button>
	</div>
{:else if locked}
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sky-50 px-4 py-2 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100" role="status" data-testid="locked-banner">
		<Lock size={14} class="shrink-0" aria-hidden="true" />
		<span class="font-semibold">Locked</span>
		<span class="min-w-0 flex-1">This page is read-only. Unlock it to make changes.</span>
		<button type="button" class="rounded-md border border-sky-300 bg-white px-2.5 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100 focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:outline-none dark:border-sky-700 dark:bg-sky-900 dark:text-sky-50 dark:hover:bg-sky-800" onclick={() => setLocked(false)} data-testid="unlock">Unlock</button>
	</div>
{/if}

{#if cover}
	<div class="group relative">
		<img src="/api/files/{cover}" alt="" class="h-40 w-full object-cover sm:h-48" data-testid="cover" />
		{#if !readOnly}
			<button type="button" class={coverRemoveButton} onclick={removeCover} data-testid="remove-cover">Remove cover</button>
		{/if}
	</div>
{:else if settings.coverPreset}
	<div class="group relative">
		<div class="h-40 w-full sm:h-48 {COVER_CLASS[settings.coverPreset]}" data-testid="cover-preset" data-preset={settings.coverPreset} role="img" aria-label="Cover"></div>
		{#if !readOnly}
			<button type="button" class={coverRemoveButton} onclick={removeCover} data-testid="remove-cover">Remove cover</button>
		{/if}
	</div>
{/if}

<div
	class="mx-auto px-4 pt-8 pb-24 transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-6 {bodyClass}"
	style:max-width={settings.fullWidth ? '100%' : '56rem'}
	data-testid="page-body"
	data-width={settings.fullWidth ? 'full' : 'normal'}
	data-font={settings.font}
	data-text={settings.smallText ? 'small' : 'normal'}
	data-locked={locked ? '' : undefined}
>
	<Breadcrumbs pageId={page.id} parentId={page.parent_id} />

	<!-- The menus below are positioned against this row (not against their buttons), so on a phone, where the row wraps, they can never hang off the screen. -->
	<div class="relative mb-4 flex flex-wrap items-center justify-end gap-1 border-b border-border/80 bg-bg/90 pb-2.5 text-xs text-muted backdrop-blur-sm max-sm:gap-1.5">
		<span
			class="mr-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors {stateBadgeClass[saveState]}"
			data-testid="save-state"
		>
			<span class="size-1.5 shrink-0 rounded-full {stateDotClass[saveState]}" aria-hidden="true"></span>
			{stateLabel[saveState]}
		</span>
		{#if !readOnly}
			<a
				href="/templates?parent={page.kind === 'project' ? page.id : (page.parent_id ?? page.id)}"
				class={btn}
				aria-label="Browse templates"
				data-testid="page-templates-link"
			>
				<LayoutTemplate size={14} aria-hidden="true" />
				<span class="hidden sm:inline">Templates</span>
			</a>
			<CoverMenu
				open={popover === 'cover'}
				preset={settings.coverPreset}
				hasCover={!!(cover || settings.coverPreset)}
				ontoggle={() => togglePopover('cover')}
				onpreset={chooseCoverPreset}
				onupload={() => coverInput.click()}
				onremove={() => {
					popover = null;
					void removeCover();
				}}
				onclose={() => (popover = null)}
			>
				{#snippet trigger({ props })}
					<button type="button" {...props} class="{btn} {popover === 'cover' ? btnActive : ''}" data-testid="add-cover">
						<ImagePlus size={13} class="shrink-0" aria-hidden="true" />
						<span class="max-sm:sr-only">{cover || settings.coverPreset ? 'Change cover' : 'Add cover'}</span>
					</button>
				{/snippet}
			</CoverMenu>
		{/if}
		<input bind:this={coverInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" class="hidden" data-testid="cover-input" onchange={(e) => { popover = null; void uploadCover(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
		{#if !trashed}
			{#if page.kind === 'doc'}
				<button type="button" class={btn} title={isLive ? `Live on ${pageState.data.siteHost}/lab - click to update` : `Publish publicly to ${pageState.data.siteHost}/lab`} onclick={() => (publishOpen = true)} data-testid="publish-lab-button">
					<Globe size={13} class="shrink-0" aria-hidden="true" />
					<span>Publish</span>
					{#if isLive}
						<span class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300" data-testid="publish-live-badge">
							<span class="size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true"></span>
							Live
						</span>
					{/if}
				</button>
				<button type="button" class="{btn} {shareOpen ? btnActive : ''}" title="Create an unlisted read-only link" aria-expanded={shareOpen} onclick={() => void toggleSharePanel()} data-testid="share-button">
					<Share2 size={13} class="shrink-0" aria-hidden="true" />
					<span>Share</span>
				</button>
			{/if}
			<button
				type="button"
				class="{btn} {settings.fullWidth ? btnActive : ''}"
				onclick={() => void changeSettings({ fullWidth: !settings.fullWidth })}
				disabled={locked}
				aria-pressed={settings.fullWidth}
				title={locked ? 'Unlock the page to change this' : settings.fullWidth ? 'Switch to normal width' : 'Expand to full width'}
				data-testid="menu-full-width"
			>
				{#if settings.fullWidth}
					<Minimize2 size={13} class="shrink-0" aria-hidden="true" />
				{:else}
					<Maximize2 size={13} class="shrink-0" aria-hidden="true" />
				{/if}
				<span class="max-sm:sr-only">{settings.fullWidth ? 'Normal width' : 'Full width'}</span>
			</button>
			<button type="button" class="{btn} {favorite ? btnActive : ''}" onclick={toggleFavorite} aria-pressed={favorite} data-testid="favorite">
				<Star size={13} class="shrink-0" fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
				<span class="max-sm:sr-only">{favorite ? 'Favorited' : 'Favorite'}</span>
			</button>
			<button type="button" class="{btn} {btnDanger}" onclick={moveToTrash} disabled={locked} title={locked ? 'Unlock the page to move it to the trash' : undefined} data-agent-confirm="Move this page to the trash?" data-testid="trash">
				<Trash2 size={13} class="shrink-0" aria-hidden="true" />
				<span class="max-sm:sr-only">Move to trash</span>
			</button>
			<PageOptionsMenu
				bind:this={pageMenu}
				pageId={page.id}
				kind={page.kind}
				{settings}
				{favorite}
				{info}
				open={popover === 'menu'}
				ontoggle={() => togglePopover('menu')}
				onclose={() => (popover = null)}
				onchange={changeSettings}
				onhistory={openHistory}
				onlock={(next) => void setLocked(next)}
				oncopylink={() => void copyLink()}
				onduplicate={() => void duplicate()}
				onfavorite={() => void toggleFavorite()}
				ontrash={() => void moveToTrash()}
			/>
		{/if}
	</div>

	{#if shareOpen && page.kind === 'doc' && !trashed}
		<div class="studio-popover mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-border p-3 text-xs" data-testid="share-panel">
			{#if shareUrl}
				<input type="text" readonly value={shareUrl} aria-label="Shared link" class="min-w-0 flex-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none" data-testid="share-url" />
				<button type="button" class="rounded-lg border border-border px-2.5 py-1.5 font-medium text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none" onclick={() => shareUrl && navigator.clipboard?.writeText(shareUrl).then(() => showToast('Share link copied'))}>Copy</button>
				<button type="button" disabled={shareBusy} class="rounded-lg border border-red-300 px-2.5 py-1.5 font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none disabled:opacity-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/60" onclick={() => void revokeShare()} data-testid="share-revoke">Revoke</button>
			{:else}
				<span class="flex-1 text-muted">Private by default. Create a read-only public link for this page.</span>
				<button type="button" disabled={shareBusy} class="rounded-lg bg-accent px-3 py-1.5 font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none disabled:opacity-50 dark:text-bg" onclick={() => void enableShare()} data-testid="share-enable">Create link</button>
			{/if}
		</div>
	{/if}

	{#if error}<p role="alert" class="mb-2 rounded-md bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300" data-testid="error">{error}</p>{/if}
	{#if notice}<p role="status" class="mb-2 rounded-md bg-green-50 p-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300" data-testid="notice">{notice}</p>{/if}

	<div class="relative mb-1">
		{#if readOnly}
			<button
				type="button"
				class="rounded-lg text-5xl leading-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-default"
				aria-label="Page icon"
				disabled
				data-testid="icon-button"><PageIcon {icon} kind={page.kind} /></button
			>
		{:else}
			<EmojiPicker
				open={popover === 'icon'}
				current={icon}
				ontoggle={() => togglePopover('icon')}
				onpick={setIcon}
				onclose={() => (popover = null)}
			>
				{#snippet trigger({ props })}
					<button
						type="button"
						{...props}
						class="rounded-lg text-5xl leading-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
						aria-label="Change icon"
						data-testid="icon-button"><PageIcon {icon} kind={page.kind} /></button
					>
				{/snippet}
			</EmojiPicker>
		{/if}
	</div>

	<textarea
		bind:this={titleEl}
		rows="1"
		class="field-sizing-content block w-full resize-none overflow-hidden border-0 bg-transparent px-0 py-1 text-3xl font-bold tracking-tight text-text [overflow-wrap:anywhere] placeholder:text-muted/60 focus:ring-0 sm:text-4xl"
		placeholder="Untitled"
		aria-label="Title"
		bind:value={title}
		oninput={onTitleInput}
		readonly={readOnly}
		onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); focusEditor(); } }}
		data-testid="title"
	></textarea>

	{#if page.kind === 'doc' && !trashed}
		<Outline {headings} onselect={gotoHeading} />
	{/if}

	<div class="mt-4">
		{#if page.kind === 'doc'}
			{#if trashed}
				<div class="prose prose-neutral dark:prose-invert max-w-none opacity-60">Restore this page to edit it.</div>
			{:else if EditorComp}
				<!-- Locked: the editor is switched to read-only (see the effect above) and its formatting toolbar is hidden. -->
				<div bind:this={editorHost} class={locked ? '[&_[data-testid=toolbar]]:hidden' : ''} data-testid="editor-host" data-locked={locked ? '' : undefined}>
					{#key editorKey}
						<EditorComp
							bind:this={editor}
							content={editorContent}
							onchange={(c: unknown) => {
								if (readOnly) return; // never autosave a locked page (the server would answer 423)
								docJson = c;
								contentSave.schedule(c);
							}}
							onerror={(m: string) => (error = m)}
						/>
					{/key}
				</div>
			{:else if editorFailed}
				<p class="text-sm text-neutral-600 dark:text-neutral-300" role="alert" data-testid="editor-failed">
					The editor could not be loaded.
					<button type="button" class="underline" onclick={() => { editorFailed = false; void ensureEditor(); }}>Try again</button>
				</p>
			{:else}
				<div class="animate-pulse space-y-3 motion-reduce:animate-none" aria-busy="true" aria-label="Loading the editor" data-testid="editor-skeleton">
					<div class="h-10 rounded-lg bg-surface-alt"></div>
					<div class="h-4 w-3/4 rounded bg-surface-alt"></div>
					<div class="h-4 w-1/2 rounded bg-surface-alt"></div>
					<div class="h-4 w-2/3 rounded bg-surface-alt"></div>
				</div>
			{/if}
		{:else}
			<DatabaseView {page} {rows} readonly={readOnly} />
		{/if}
	</div>

	<!-- Documents that embed a database list it too (a database page shows "Linked from" as well). -->
	{#if !trashed}<Backlinks pageId={page.id} quiet={page.kind === 'project'} {initialBacklinks} />{/if}

	{#if mounted}
		<p class="mt-10 flex flex-wrap gap-x-2 text-xs text-muted" data-testid="page-stats">
			{#if page.kind === 'doc'}
				<span data-testid="word-count">{stats.words} {stats.words === 1 ? 'word' : 'words'}</span>
				{#if stats.minutes > 0}<span aria-hidden="true">·</span><span data-testid="reading-time">{stats.minutes} min read</span>{/if}
				<span aria-hidden="true">·</span>
			{/if}
			<span data-testid="edited-at" title={new Date(updatedAt).toLocaleString()}>Edited {relativeTime(updatedAt, now)}</span>
		</p>
	{/if}
</div>

{#if historyOpen}
	<VersionHistory pageId={page.id} {locked} beforeAction={flushAll} onrestored={onRestored} onclose={closeHistory} />
{/if}

{#if page.kind === 'doc' && !trashed}
	<PublishLabSheet
		bind:open={publishOpen}
		pageId={page.id}
		pageTitle={title}
		onnotify={showToast}
	/>
{/if}

<!-- Always in the page, so assistive technology is already listening when a message appears. -->
<div class="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4" role="status" aria-live="polite">
	{#if toast}
		<p class="max-w-md rounded-xl bg-text px-3.5 py-2 text-sm font-medium text-bg shadow-lg [overflow-wrap:anywhere]" transition:fadeQuick data-testid="toast">{toast}</p>
	{/if}
</div>
