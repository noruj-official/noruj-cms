<script lang="ts">
	import { Editor, type ChainedCommands } from '@tiptap/core';
	import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
	import { TaskItem, TaskList } from '@tiptap/extension-list';
	import { TableKit } from '@tiptap/extension-table';
	import { Placeholder } from '@tiptap/extensions';
	import { NodeSelection, type Transaction } from '@tiptap/pm/state';
	import StarterKit from '@tiptap/starter-kit';
	import { onMount, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { Sparkles } from '@lucide/svelte';
	import { page } from '$app/state';
	import { api, uploadImage } from '#lib/api.js';
	import type { Page } from '#lib/schemas.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { Attachment } from '#lib/editor/attachment-node.svelte.js';
	import BlockHandle from '#lib/editor/BlockHandle.svelte';
	import { Bookmark } from '#lib/editor/bookmark-node.svelte.js';
	import { Callout } from '#lib/editor/callout.js';
	import { Column, Columns } from '#lib/editor/columns.js';
	import { CodeBlockWithLanguage } from '#lib/editor/code-block.js';
	import { DatabaseView } from '#lib/editor/database-embed-node.svelte.js';
	import { openDatabasePicker } from '#lib/editor/database-picker.js';
	import { EmojiSuggest } from '#lib/editor/emoji-suggest.js';
	import FloatingBar from '#lib/editor/FloatingBar.svelte';
	import SelectionBar from '#lib/editor/SelectionBar.svelte';
	import FindBar from '#lib/editor/FindBar.svelte';
	import { FindReplace, selectionQuery } from '#lib/editor/find-replace.js';
	import { currentAlign, HighlightMark, TextAlignment, TextColorMark } from '#lib/editor/formatting.js';
	import { LayoutImage } from '#lib/editor/image.js';
	import { aiReplyContent } from '#lib/editor/ai-insert.js';
	import { inlineOf, looksLikeMarkdown, markdownPasteContent } from '#lib/editor/markdown-paste.js';
	import { MoveBlock } from '#lib/editor/move-block.js';
	import LinkPopover from '#lib/editor/LinkPopover.svelte';
	import { PageMention, SubPage } from '#lib/editor/page-link-nodes.svelte.js';
	import { PageSuggest } from '#lib/editor/page-suggest-ext.js';
	import { validPageId } from '#lib/editor/page-links.js';
	import { isAllowedLinkUrl, type HighlightColor, type ImageAlign, type ImageSize, type TextAlign, type TextColor } from '#lib/editor/palette.js';
	import PalettePopover from '#lib/editor/PalettePopover.svelte';
	import { SlashCommand } from '#lib/editor/slash.svelte.js';
	import { onLastTitleLine, TitleHandoff, titleField } from '#lib/editor/title-handoff.js';
	import { SmartTypography } from '#lib/editor/typography.js';

	let {
		content,
		onchange,
		onerror,
		pageId: pageIdProp
	}: {
		content: unknown;
		onchange: (json: unknown) => void;
		onerror?: (msg: string) => void;
		/** The page being edited (links to it are not offered, sub-pages are created inside it). Defaults to the open page of the route. */
		pageId?: string;
	} = $props();

	// The id of the page being edited: the prop when given, else the route's (/p/<id>). Read lazily by the extensions.
	const currentPageId = (): string | null => validPageId(pageIdProp ?? page.params.id ?? null);

	let root: HTMLDivElement;
	let el: HTMLDivElement;
	let fileInput: HTMLInputElement;
	let attachmentInput: HTMLInputElement;
	let editorWrap = $state<HTMLDivElement | null>(null);
	let toolbarWrap: HTMLDivElement;
	let editor = $state.raw<Editor | null>(null);
	// Bumped on every transaction so toolbar `isActive` state re-renders.
	let tick = $state(0);
	// Which toolbar popover is open, and whether keyboard focus is somewhere inside the editor component.
	let popover = $state<'link' | 'color' | 'highlight' | 'ai' | null>(null);
	let inside = $state(false);
	let aiPrompt = $state('');
	let aiReply = $state<string | null>(null);
	let aiError = $state<string | null>(null);
	let aiBusy = $state(false);

	async function askAi(customPrompt?: string) {
		const prompt = (customPrompt ?? aiPrompt).trim();
		if (!prompt || !editor || aiBusy) return;
		aiBusy = true;
		aiError = null;
		aiReply = null;
		try {
			const { from, to } = editor.state.selection;
			const selected = from !== to ? editor.state.doc.textBetween(from, to, '\n') : '';
			const context = (selected || editor.getText()).slice(0, 12_000);
			const res = await api<{ reply: string }>('/api/ai/chat', {
				method: 'POST',
				json: { prompt, context }
			});
			aiReply = res.reply;
		} catch (e) {
			aiError = e instanceof Error ? e.message : 'AI request failed';
		} finally {
			aiBusy = false;
		}
	}

	function insertAiReply() {
		if (!editor || !aiReply) return;
		// Never insert the reply as a string: Tiptap would parse it as HTML (see ai-insert.ts).
		const content = aiReplyContent(aiReply);
		if (!content) {
			aiError = 'The reply had nothing to insert.';
			return;
		}
		editor.chain().focus().insertContent(content).run();
		aiReply = null;
		aiPrompt = '';
		popover = null;
	}

	const active = (name: string, attrs?: Record<string, unknown>) => {
		void tick;
		return editor?.isActive(name, attrs) ?? false;
	};
	const align = $derived.by<TextAlign>(() => {
		void tick;
		return editor ? currentAlign(editor) : 'left';
	});
	const attr = (mark: string, name: string): string | null => {
		void tick;
		return (editor?.getAttributes(mark)[name] as string | undefined) ?? null;
	};

	export function focus() {
		editor?.commands.focus('start');
	}

	async function insertImages(files: File[]) {
		for (const file of files) {
			try {
				const { url } = await uploadImage(file);
				editor?.chain().focus().setImage({ src: url, alt: file.name }).run();
			} catch (e) {
				onerror?.(e instanceof Error ? e.message : 'Image upload failed');
			}
		}
	}
	async function insertAttachments(files: File[]) {
		for (const file of files) {
			try {
				const form = new FormData();
				form.set('file', file);
				const res = await api<{ key: string; filename: string; size: number; content_type: string }>('/api/attachments', {
					method: 'POST',
					body: form
				});
				editor?.chain().focus().insertContent({
					type: 'attachment',
					attrs: { key: res.key, filename: res.filename, size: res.size, contentType: res.content_type }
				}).run();
			} catch (e) {
				onerror?.(e instanceof Error ? e.message : 'File upload failed');
			}
		}
	}
	const imagesOf = (list: FileList | undefined | null) => Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));

	// ---- popovers (link, text colour, highlight) -----------------------------------------------------------------
	function closePopover(refocus = true) {
		popover = null;
		if (refocus) editor?.commands.focus();
	}
	function togglePopover(kind: 'link' | 'color' | 'highlight') {
		popover = popover === kind ? null : kind;
		if (popover) findOpen = false; // one panel under the toolbar at a time
	}

	// ---- find and replace (Ctrl+H, or the toolbar's "Find") -------------------------------------------------------
	let findOpen = $state(false);
	let findInitial = $state('');
	let findKey = $state(0); // a new key remounts the bar: pressing Ctrl+H again re-focuses it with the current selection
	function openFind() {
		popover = null;
		findInitial = editor ? selectionQuery(editor) : '';
		findKey++;
		findOpen = true;
	}
	function closeFind() {
		findOpen = false;
		editor?.commands.focus();
	}
	function applyLink(url: string) {
		if (!editor) return;
		const chain = editor.chain().focus();
		// With nothing selected and no link under the caret, insert the address itself as the link text.
		if (editor.state.selection.empty && !editor.isActive('link')) chain.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] });
		else chain.extendMarkRange('link').setLink({ href: url });
		chain.run();
		popover = null;
	}
	function removeLink() {
		editor?.chain().focus().extendMarkRange('link').unsetLink().run();
		popover = null;
	}
	function pickColor(value: string | null) {
		if (!editor) return;
		const chain = editor.chain().focus();
		if (popover === 'color') value ? chain.setTextColor(value as TextColor) : chain.unsetTextColor();
		else value ? chain.setHighlight(value as HighlightColor) : chain.unsetHighlight();
		chain.run();
		popover = null;
	}

	// ---- sub-pages -------------------------------------------------------------------------------------------------
	// "/Page": creates a document inside the current page and puts a card for it at the caret. The reader stays on this
	// page (unlike the sidebar's "+ Page", which opens the new page).
	async function createSubPage() {
		const ed = editor;
		const parent = currentPageId();
		if (!ed || !parent) return onerror?.('Open a page first.');
		// The card goes where "/page" was typed, even if the request takes a moment and the caret moves on meanwhile.
		let at = ed.state.selection.from;
		const follow = ({ transaction }: { transaction: Transaction }) => void (at = transaction.mapping.map(at, -1));
		ed.on('transaction', follow);
		try {
			const created = await api<Page>('/api/pages', { method: 'POST', json: { kind: 'doc', parent_id: parent } });
			// The card reads its title from the sidebar list: add the page there now, and let the full refresh catch up.
			workspace.pages = [...workspace.pages, { id: created.id, parent_id: created.parent_id, kind: created.kind, title: created.title, icon: created.icon, position: created.position, favorite: created.favorite, updated_at: created.updated_at }];
			void workspace.refresh().catch(() => {});
			ed.off('transaction', follow);
			if (!ed.isDestroyed) ed.chain().focus().insertSubPage(created.id, at).run();
		} catch (e) {
			ed.off('transaction', follow);
			onerror?.(e instanceof Error ? e.message : 'Could not create the page');
		}
	}

	// ---- embedded databases ------------------------------------------------------------------------------------------
	// "/Database (new)": creates a database inside the current page and shows it at the caret. "/Database (linked)": the same
	// block for one of the databases you already have (a list under the caret). The block only stores the database's id.
	async function createDatabase() {
		const ed = editor;
		const parent = currentPageId();
		if (!ed || !parent) return onerror?.('Open a page first.');
		let at = ed.state.selection.from;
		const follow = ({ transaction }: { transaction: Transaction }) => void (at = transaction.mapping.map(at, -1));
		ed.on('transaction', follow);
		try {
			// A database can only live under a document: in the body of a database row it is created at the top level instead.
			const host = workspace.byId(parent);
			const created = await api<Page>('/api/pages', { method: 'POST', json: { kind: 'database', ...(host?.kind === 'database' ? {} : { parent_id: parent }) } });
			workspace.pages = [...workspace.pages, { id: created.id, parent_id: created.parent_id, kind: created.kind, title: created.title, icon: created.icon, position: created.position, favorite: created.favorite, updated_at: created.updated_at }];
			void workspace.refresh().catch(() => {});
			ed.off('transaction', follow);
			if (!ed.isDestroyed) ed.chain().focus().insertDatabaseView(created.id, at).run();
		} catch (e) {
			ed.off('transaction', follow);
			onerror?.(e instanceof Error ? e.message : 'Could not create the database');
		}
	}
	function pickDatabase() {
		const ed = editor;
		if (!ed) return;
		openDatabasePicker(ed, ed.state.selection.from, (id) => {
			if (!ed.isDestroyed) ed.chain().focus().insertDatabaseView(id, ed.state.selection.from).run();
		});
	}

	// ---- Markdown paste --------------------------------------------------------------------------------------------
	// Ctrl/Cmd+Shift+V means "paste as plain text": never convert then.
	let plainPaste = false;

	/** Plain text that is clearly Markdown becomes blocks in ONE transaction (so one undo puts the text back / removes it). */
	function pasteMarkdown(ed: Editor, text: string): boolean {
		if (!looksLikeMarkdown(text)) return false;
		const at = ed.state.selection.$from;
		if (at.parent.type.spec.code || at.marks().some((m) => m.type.spec.code)) return false; // code stays verbatim
		const blocks = markdownPasteContent(text);
		if (!blocks) return false;
		return ed.chain().focus().insertContent(inlineOf(blocks) ?? blocks).run();
	}

	// ---- blocks inserted from the toolbar --------------------------------------------------------------------------
	const insertToggle = () => editor?.chain().focus().setDetails().updateAttributes('details', { open: true }).run();

	// ---- floating controls for the table / image under the caret ----------------------------------------------------
	const ctx = $derived.by(() => {
		void tick;
		if (!editor) return null;
		const { selection } = editor.state;
		if (selection instanceof NodeSelection && selection.node.type.name === 'image') return { kind: 'image' as const, pos: selection.from, attrs: selection.node.attrs as { align?: ImageAlign | null; size?: ImageSize | null } };
		const head = selection.$from;
		for (let d = head.depth; d > 0; d--) if (head.node(d).type.name === 'table') return { kind: 'table' as const, pos: head.before(d), attrs: {} };
		return null;
	});
	const hasTextSelection = $derived.by(() => {
		void tick;
		if (!editor || !inside || ctx || popover || findOpen) return false;
		const { selection } = editor.state;
		return !selection.empty && !(selection instanceof NodeSelection);
	});
	const targetDom = () => (ctx && editor ? ((editor.view.nodeDOM(ctx.pos) as HTMLElement | null) ?? null) : null);

	const TABLE_ACTIONS: [id: string, label: string, run: (c: ChainedCommands) => ChainedCommands][] = [
		['row-before', 'Row above', (c) => c.addRowBefore()],
		['row-after', 'Row below', (c) => c.addRowAfter()],
		['row-delete', 'Delete row', (c) => c.deleteRow()],
		['col-before', 'Column left', (c) => c.addColumnBefore()],
		['col-after', 'Column right', (c) => c.addColumnAfter()],
		['col-delete', 'Delete column', (c) => c.deleteColumn()],
		['header-row', 'Header row', (c) => c.toggleHeaderRow()],
		['delete', 'Delete table', (c) => c.deleteTable()]
	];
	const IMAGE_ALIGN_ACTIONS: [ImageAlign, string][] = [['left', 'Align left'], ['center', 'Align center'], ['right', 'Align right']];
	const IMAGE_SIZE_ACTIONS: [ImageSize | null, string][] = [['small', 'Small'], ['medium', 'Medium'], ['full', 'Full width'], [null, 'Original size']];

	/**
	 * Runs a table/image control. Focus stays where it is (on the pressed button for keyboard users, in the text for
	 * mouse users, whose mousedown on the bar is cancelled), unless the control removes itself.
	 */
	function act(run: (c: ChainedCommands) => ChainedCommands, refocus = false) {
		if (!editor) return;
		run(editor.chain()).run();
		if (refocus) editor.commands.focus();
	}

	/** Alt+F10 (the ARIA convention for "go to the floating toolbar") moves focus to the table/image controls. */
	function focusContextBar(): boolean {
		const first = root.querySelector<HTMLElement>('[data-context-bar] button');
		first?.focus();
		return !!first;
	}

	onMount(() => {
		const ed: Editor = new Editor({
			element: el,
			// Tiptap would inject its base stylesheet as an inline <style>, which the CSP forbids; it lives in layout.css.
			injectCSS: false,
			content: untrack(() => content) as object,
			extensions: [
				StarterKit.configure({
					// Replaced by CodeBlockWithLanguage (same node, plus a language picker).
					codeBlock: false,
					link: {
						openOnClick: false,
						autolink: true,
						// Defence in depth: a stored `javascript:` href is rendered without any href at all.
						isAllowedUri: (url) => isAllowedLinkUrl(url),
						HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' }
					}
				}),
				CodeBlockWithLanguage,
				LayoutImage.configure({ allowBase64: false }),
				TaskList,
				TaskItem.configure({ nested: true }),
				TableKit.configure({ table: { cellMinWidth: 96 } }), // wide tables scroll sideways inside their wrapper
				Details.configure({ persist: true, openWithoutDelay: true }),
				DetailsSummary,
				DetailsContent,
				Callout,
				Bookmark,
				Attachment,
				Columns,
				Column,
				TextColorMark,
				HighlightMark,
				TextAlignment,
				MoveBlock,
				PageMention,
				SubPage,
				DatabaseView,
				PageSuggest.configure({ getPageId: currentPageId }),
				EmojiSuggest,
				SmartTypography,
				FindReplace.configure({ onOpen: openFind }),
				TitleHandoff,
				SlashCommand.configure({
					pickImage: () => fileInput.click(),
					pickFile: () => attachmentInput.click(),
					createSubPage: () => void createSubPage(),
					createDatabase: () => void createDatabase(),
					pickDatabase
				}),
				Placeholder.configure({ placeholder: 'Write something, type / for blocks, or paste / drop an image…' })
			],
			editorProps: {
				attributes: { class: 'prose prose-neutral dark:prose-invert max-w-none', 'data-testid': 'editor' },
				handleKeyDown: (_view, event) => {
					plainPaste = (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'v';
					if (event.altKey && event.key === 'F10') return focusContextBar();
					return false;
				},
				// A page that starts with an image opens with that image already selected; ProseMirror would turn a click on
				// an already-selected image into a text caret, so the controls would take two clicks to appear. Keep it selected.
				handleClickOn: (view, _pos, node, nodePos, _event, direct) => {
					if (!direct || node.type.name !== 'image' || !(view.state.selection instanceof NodeSelection) || view.state.selection.from !== nodePos) return false;
					view.focus();
					return true;
				},
				handlePaste: (_view, event) => {
					const imgs = imagesOf(event.clipboardData?.files);
					if (imgs.length) {
						void insertImages(imgs);
						return true;
					}
					// Markdown only when the clipboard holds plain text and nothing richer (a copy from a web page or Word has HTML).
					const data = event.clipboardData;
					if (!data || plainPaste || data.getData('text/html')) return false;
					const text = data.getData('text/plain');
					return text ? pasteMarkdown(ed, text) : false;
				},
				handleDrop: (_view, event) => {
					const imgs = imagesOf((event as DragEvent).dataTransfer?.files);
					if (!imgs.length) return false;
					event.preventDefault();
					void insertImages(imgs);
					return true;
				}
			},
			onUpdate: ({ editor: e }) => onchange(e.getJSON()),
			onTransaction: () => tick++
		});
		editor = ed;
		// ArrowDown in the title moves into the body, like Enter does (PageView handles Enter). The way back up is the
		// TitleHandoff extension (ArrowUp / Backspace at the start of the first block).
		const title = titleField();
		const intoBody = (e: KeyboardEvent) => {
			if (e.key !== 'ArrowDown' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || !title || !onLastTitleLine(title)) return;
			e.preventDefault();
			ed.commands.focus('start');
		};
		title?.addEventListener('keydown', intoBody as EventListener);
		return () => {
			title?.removeEventListener('keydown', intoBody as EventListener);
			ed.destroy();
		};
	});

	const btn = 'rounded px-2 py-1 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-800';
	const on = 'bg-neutral-200 dark:bg-neutral-800 font-semibold';
	const sep = 'mx-1 h-5 w-px bg-neutral-300 dark:bg-neutral-700';
	const ALIGN_LINES: Record<TextAlign, string> = { left: 'M2 3h12M2 7h8M2 11h12M2 15h8', center: 'M2 3h12M4 7h8M2 11h12M4 15h8', right: 'M2 3h12M6 7h8M2 11h12M6 15h8' };
	const bar = 'rounded px-2 py-1 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800';
</script>

<svelte:window
	onpointerdown={(e) => {
		if (popover && !toolbarWrap.contains(e.target as Node)) closePopover(false);
	}}
/>

<div
	bind:this={root}
	role="presentation"
	onfocusin={() => (inside = true)}
	onfocusout={(e) => {
		if (!root.contains(e.relatedTarget as Node | null)) inside = false;
	}}
>
	<div bind:this={toolbarWrap} class="relative mb-3">
		<div class="flex flex-wrap items-center gap-0.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-800 dark:bg-neutral-900" role="toolbar" aria-label="Formatting" data-testid="toolbar">
			<button type="button" class="{btn} {active('heading', { level: 1 }) ? on : ''}" title="Heading 1" aria-pressed={active('heading', { level: 1 })} onclick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}>H1</button>
			<button type="button" class="{btn} {active('heading', { level: 2 }) ? on : ''}" title="Heading 2" aria-pressed={active('heading', { level: 2 })} onclick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H2</button>
			<button type="button" class="{btn} {active('heading', { level: 3 }) ? on : ''}" title="Heading 3" aria-pressed={active('heading', { level: 3 })} onclick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>H3</button>
			<span class={sep}></span>
			<button type="button" class="{btn} font-bold {active('bold') ? on : ''}" title="Bold" aria-pressed={active('bold')} onclick={() => editor?.chain().focus().toggleBold().run()}>B</button>
			<button type="button" class="{btn} italic {active('italic') ? on : ''}" title="Italic" aria-pressed={active('italic')} onclick={() => editor?.chain().focus().toggleItalic().run()}>I</button>
			<button type="button" class="{btn} underline {active('underline') ? on : ''}" title="Underline" aria-pressed={active('underline')} onclick={() => editor?.chain().focus().toggleUnderline().run()} data-testid="tb-underline">U</button>
			<button type="button" class="{btn} line-through {active('strike') ? on : ''}" title="Strikethrough" aria-pressed={active('strike')} onclick={() => editor?.chain().focus().toggleStrike().run()}>S</button>
			<button type="button" class="{btn} font-mono {active('code') ? on : ''}" title="Inline code" aria-pressed={active('code')} onclick={() => editor?.chain().focus().toggleCode().run()}>&lt;/&gt;</button>
			<button type="button" class="{btn} {active('link') ? on : ''}" title="Link" aria-pressed={active('link')} aria-haspopup="dialog" aria-expanded={popover === 'link'} onclick={() => togglePopover('link')} data-testid="tb-link">Link</button>
			<button type="button" class="{btn} {active('highlight') ? on : ''}" title="Highlight" aria-label="Highlight" aria-pressed={active('highlight')} aria-haspopup="true" aria-expanded={popover === 'highlight'} onclick={() => togglePopover('highlight')} data-testid="tb-highlight"><mark data-highlight={attr('highlight', 'color') ?? 'yellow'} class="rounded px-1">A</mark></button>
			<button type="button" class="{btn} {active('textColor') ? on : ''}" title="Text colour" aria-label="Text colour" aria-pressed={active('textColor')} aria-haspopup="true" aria-expanded={popover === 'color'} onclick={() => togglePopover('color')} data-testid="tb-color"><span class="font-bold" data-text-color={attr('textColor', 'color') ?? 'red'}>A</span></button>
			<span class={sep}></span>
			{#each ['left', 'center', 'right'] as const as a (a)}
				<button type="button" class="{btn} {align === a ? on : ''}" title="Align {a}" aria-label="Align {a}" aria-pressed={align === a} onclick={() => editor?.chain().focus().setTextAlign(a).run()} data-testid="tb-align-{a}">
					<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d={ALIGN_LINES[a]} /></svg>
				</button>
			{/each}
			<span class={sep}></span>
			<button type="button" class="{btn} {active('bulletList') ? on : ''}" title="Bullet list" aria-pressed={active('bulletList')} onclick={() => editor?.chain().focus().toggleBulletList().run()}>• List</button>
			<button type="button" class="{btn} {active('orderedList') ? on : ''}" title="Numbered list" aria-pressed={active('orderedList')} onclick={() => editor?.chain().focus().toggleOrderedList().run()}>1. List</button>
			<button type="button" class="{btn} {active('taskList') ? on : ''}" title="Checklist" aria-pressed={active('taskList')} onclick={() => editor?.chain().focus().toggleTaskList().run()} data-testid="tb-task">☑ Tasks</button>
			<button type="button" class="{btn} {active('blockquote') ? on : ''}" title="Quote" aria-pressed={active('blockquote')} onclick={() => editor?.chain().focus().toggleBlockquote().run()}>❝</button>
			<button type="button" class="{btn} font-mono {active('codeBlock') ? on : ''}" title="Code block" aria-pressed={active('codeBlock')} onclick={() => editor?.chain().focus().toggleCodeBlock().run()}>{'{ }'}</button>
			<button type="button" class={btn} title="Divider" onclick={() => editor?.chain().focus().setHorizontalRule().run()}>―</button>
			<span class={sep}></span>
			<button type="button" class={btn} title="Insert table" onclick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} data-testid="tb-table">▦ Table</button>
			<button type="button" class="{btn} {active('callout') ? on : ''}" title="Callout" aria-pressed={active('callout')} onclick={() => editor?.chain().focus().setCallout().run()} data-testid="tb-callout">💡 Callout</button>
			<button type="button" class="{btn} {active('details') ? on : ''}" title="Toggle" aria-pressed={active('details')} onclick={insertToggle} data-testid="tb-toggle">▸ Toggle</button>
			<span class={sep}></span>
			<button type="button" class={btn} title="Insert image" onclick={() => fileInput.click()} data-testid="tb-image">🖼 Image</button>
			<span class={sep}></span>
			<button type="button" class="{btn} {findOpen ? on : ''}" title="Find and replace (Ctrl+H)" aria-expanded={findOpen} onclick={() => (findOpen ? closeFind() : openFind())} data-testid="tb-find">🔍 Find</button>
			<button type="button" class={btn} title="Undo" onclick={() => editor?.chain().focus().undo().run()}>↶</button>
			<button type="button" class={btn} title="Redo" onclick={() => editor?.chain().focus().redo().run()}>↷</button>
			<span class={sep}></span>
			<button type="button" class="{btn} {popover === 'ai' ? on : ''}" title="Ask AI" aria-haspopup="dialog" aria-expanded={popover === 'ai'} onclick={() => { popover = popover === 'ai' ? null : 'ai'; aiError = null; }} data-testid="tb-ai">✨ Ask AI</button>
			<input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" class="hidden" data-testid="image-input" onchange={(e) => { void insertImages(imagesOf(e.currentTarget.files)); e.currentTarget.value = ''; }} />
			<input bind:this={attachmentInput} type="file" class="hidden" data-testid="attachment-input" onchange={(e) => { void insertAttachments(Array.from(e.currentTarget.files ?? [])); e.currentTarget.value = ''; }} />
		</div>

		{#if findOpen && editor}
			<div class="absolute top-full right-0 z-30 mt-1 w-[min(100%,28rem)]">
				{#key findKey}
					<FindBar {editor} initial={findInitial} onclose={closeFind} />
				{/key}
			</div>
		{/if}

		{#if popover}
			<div class="absolute top-full left-0 z-30 mt-1 w-[min(100%,30rem)]">
				{#if popover === 'link' && editor}
					<LinkPopover initial={(editor.getAttributes('link').href as string | undefined) ?? 'https://'} hasLink={editor.isActive('link')} onapply={applyLink} onremove={removeLink} onclose={() => closePopover()} />
				{:else if popover === 'color' || popover === 'highlight'}
					<PalettePopover kind={popover} current={attr(popover === 'color' ? 'textColor' : 'highlight', 'color')} onpick={pickColor} onclose={() => closePopover()} />
				{:else if popover === 'ai'}
					<div
						class="space-y-2.5 rounded-xl border border-border bg-surface p-3.5 text-sm text-text shadow-lg"
						role="dialog"
						aria-label="Ask AI"
						data-testid="ai-popover"
						in:fly={{ y: -6, duration: 150 }}
					>
						<form class="flex gap-1.5" onsubmit={(e) => { e.preventDefault(); void askAi(); }}>
							<input
								type="text"
								class="min-w-0 flex-1 rounded-lg border border-border bg-surface-alt/50 px-2.5 py-1.5 text-sm text-text placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
								placeholder="Ask AI to write, summarize, or rewrite..."
								bind:value={aiPrompt}
								maxlength="4000"
								data-testid="ai-prompt"
							/>
							<button
								type="submit"
								disabled={aiBusy || !aiPrompt.trim()}
								class="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-bg transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface focus-visible:outline-none disabled:opacity-50"
								data-testid="ai-submit"
							>
								<Sparkles class="h-3.5 w-3.5" aria-hidden="true" />
								{aiBusy ? '...' : 'Ask'}
							</button>
						</form>
						<div class="flex flex-wrap gap-1.5">
							{#each ['Summarize', 'Improve writing', 'Continue'] as preset (preset)}
								<button
									type="button"
									disabled={aiBusy}
									class="rounded-md border border-border bg-surface px-2 py-1 text-xs text-muted transition hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50"
									onclick={() => { aiPrompt = preset; void askAi(preset); }}
								>
									{preset}
								</button>
							{/each}
						</div>
						<p class="text-[11px] leading-snug text-muted" data-testid="ai-privacy-notice">
							Your prompt and current page text (up to 12,000 characters) are sent to your configured AI provider.
						</p>
						{#if aiError}
							<p class="text-xs text-red-700 dark:text-red-400" role="alert" data-testid="ai-chat-error">{aiError}</p>
						{/if}
						{#if aiReply}
							<div class="rounded-lg border border-border bg-surface-alt p-2.5 text-xs leading-relaxed text-text" data-testid="ai-reply">
								{aiReply}
							</div>
							<div class="flex justify-end gap-2">
								<button
									type="button"
									class="rounded-md px-2.5 py-1 text-xs text-muted transition hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
									onclick={() => (aiReply = null)}
								>
									Discard
								</button>
								<button
									type="button"
									class="rounded-md bg-accent px-3 py-1 text-xs font-medium text-bg transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface focus-visible:outline-none"
									onclick={insertAiReply}
									data-testid="ai-insert"
								>
									Insert
								</button>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</div>

	{#if inside && ctx?.kind === 'table'}
		<FloatingBar target={targetDom} version={tick} label="Table" testid="table-bar" onescape={() => editor?.commands.focus()}>
			{#each TABLE_ACTIONS as [id, label, run] (id)}
				<button type="button" class={bar} data-testid="table-{id}" onclick={() => act(run, id === 'delete')}>{label}</button>
			{/each}
		</FloatingBar>
	{:else if inside && ctx?.kind === 'image'}
		<FloatingBar target={targetDom} version={tick} label="Image layout" testid="image-bar" onescape={() => editor?.commands.focus()}>
			{#each IMAGE_ALIGN_ACTIONS as [value, label] (value)}
				<button type="button" class="{bar} {ctx.attrs.align === value ? on : ''}" aria-pressed={ctx.attrs.align === value} data-testid="image-align-{value}" onclick={() => act((c) => c.setImageLayout({ align: value }))}>{label}</button>
			{/each}
			<span class={sep}></span>
			{#each IMAGE_SIZE_ACTIONS as [value, label] (value ?? 'original')}
				<button type="button" class="{bar} {(ctx.attrs.size ?? null) === value ? on : ''}" aria-pressed={(ctx.attrs.size ?? null) === value} data-testid="image-size-{value ?? 'original'}" onclick={() => act((c) => c.setImageLayout({ size: value }))}>{label}</button>
			{/each}
		</FloatingBar>
	{:else if hasTextSelection && editor}
		<SelectionBar {editor} version={tick} onescape={() => editor?.commands.focus()}>
			<button type="button" class="{bar} font-bold {active('bold') ? on : ''}" aria-pressed={active('bold')} title="Bold" data-testid="sel-bold" onclick={() => act((c) => c.toggleBold())}>B</button>
			<button type="button" class="{bar} italic {active('italic') ? on : ''}" aria-pressed={active('italic')} title="Italic" data-testid="sel-italic" onclick={() => act((c) => c.toggleItalic())}>I</button>
			<button type="button" class="{bar} underline {active('underline') ? on : ''}" aria-pressed={active('underline')} title="Underline" data-testid="sel-underline" onclick={() => act((c) => c.toggleUnderline())}>U</button>
			<button type="button" class="{bar} line-through {active('strike') ? on : ''}" aria-pressed={active('strike')} title="Strikethrough" data-testid="sel-strike" onclick={() => act((c) => c.toggleStrike())}>S</button>
			<button type="button" class="{bar} font-mono text-xs {active('code') ? on : ''}" aria-pressed={active('code')} title="Inline code" data-testid="sel-code" onclick={() => act((c) => c.toggleCode())}>&lt;/&gt;</button>
			<span class={sep}></span>
			<button type="button" class="{bar} {active('link') ? on : ''}" aria-pressed={active('link')} title="Link" data-testid="sel-link" onclick={() => (popover = 'link')}>Link</button>
			<button type="button" class={bar} title="Clear formatting" data-testid="sel-clear" onclick={() => act((c) => c.unsetAllMarks())}>Clear</button>
		</SelectionBar>
	{/if}

	<div bind:this={editorWrap} class="relative">
		{#if editor}
			<BlockHandle {editor} version={tick} container={editorWrap} />
		{/if}
		<div bind:this={el}></div>
	</div>
</div>
