<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import { TEXT_COLORS, type TextColor } from './palette.js';

	/**
	 * Hover/active handle shown beside the current top-level editor block:
	 * - `+` inserts a new paragraph below and focuses it
	 * - `⋮⋮` opens a menu to move up/down, turn into another block type, change text color, or delete
	 */
	let { editor, version, container }: { editor: Editor; version: number; container: HTMLElement | null } = $props();

	let activePos = $state<number | null>(null);
	let top = $state(0);
	let left = $state(0);
	let shown = $state(false);
	let menuOpen = $state(false);

	function measureBlock(dom: HTMLElement | null, pos: number) {
		if (!dom || !container) {
			shown = false;
			return;
		}
		const cr = container.getBoundingClientRect();
		const r = dom.getBoundingClientRect();
		activePos = pos;
		top = Math.max(0, r.top - cr.top + 2);
		left = Math.max(-44, r.left - cr.left - 44);
		shown = true;
	}

	function placeFromSelection() {
		if (!editor || editor.isDestroyed || !editor.isEditable || !container) {
			shown = false;
			return;
		}
		try {
			const fromPos = editor.state.selection.$from;
			if (fromPos.depth < 1) {
				shown = false;
				return;
			}
			const pos = fromPos.before(1);
			const dom = editor.view.nodeDOM(pos);
			measureBlock(dom instanceof HTMLElement ? dom : null, pos);
		} catch {
			shown = false;
		}
	}

	$effect(() => {
		void version;
		if (!menuOpen) placeFromSelection();
	});

	function selectBlock(): boolean {
		if (activePos === null || editor.isDestroyed) return false;
		const node = editor.state.doc.nodeAt(activePos);
		if (!node) return false;
		editor.commands.setTextSelection({ from: activePos + 1, to: Math.min(activePos + node.nodeSize - 1, editor.state.doc.content.size) });
		return true;
	}

	function insertBelow() {
		if (activePos === null || editor.isDestroyed) return;
		const node = editor.state.doc.nodeAt(activePos);
		if (!node) return;
		const end = activePos + node.nodeSize;
		editor.chain().focus().insertContentAt(end, { type: 'paragraph' }).setTextSelection(end + 1).run();
		menuOpen = false;
	}

	function move(dir: -1 | 1) {
		if (activePos === null || editor.isDestroyed) return;
		const { state } = editor;
		const resolvedPos = state.doc.resolve(activePos);
		const index = resolvedPos.index(0);
		const targetIndex = index + dir;
		if (targetIndex < 0 || targetIndex >= state.doc.childCount) return;
		const node = state.doc.child(index);
		const tr = state.tr;
		const from = activePos;
		const to = from + node.nodeSize;
		tr.delete(from, to);
		let insertAt = 0;
		for (let i = 0; i < targetIndex; i++) insertAt += tr.doc.child(i).nodeSize;
		tr.insert(insertAt, node);
		editor.view.dispatch(tr);
		editor.commands.focus(Math.min(insertAt + 1, editor.state.doc.content.size));
		menuOpen = false;
	}

	function turnInto(kind: string) {
		if (!selectBlock()) return;
		const c = editor.chain().focus();
		if (kind === 'p') c.clearNodes().run();
		else if (kind === 'h1') c.setNode('heading', { level: 1 }).run();
		else if (kind === 'h2') c.setNode('heading', { level: 2 }).run();
		else if (kind === 'h3') c.setNode('heading', { level: 3 }).run();
		else if (kind === 'bullet') c.toggleBulletList().run();
		else if (kind === 'task') c.toggleTaskList().run();
		else if (kind === 'quote') c.toggleBlockquote().run();
		else if (kind === 'code') c.setCodeBlock().run();
		menuOpen = false;
	}

	function setColor(color: TextColor | null) {
		if (!selectBlock()) return;
		const c = editor.chain().focus();
		if (color) c.setTextColor(color).run();
		else c.unsetTextColor().run();
		menuOpen = false;
	}

	function deleteBlock() {
		if (activePos === null || editor.isDestroyed) return;
		const node = editor.state.doc.nodeAt(activePos);
		if (!node) return;
		editor.view.dispatch(editor.state.tr.delete(activePos, activePos + node.nodeSize));
		editor.commands.focus();
		menuOpen = false;
	}

	const COLOR_SWATCH: Record<TextColor, string> = {
		gray: '#737373',
		red: '#dc2626',
		orange: '#ea580c',
		green: '#16a34a',
		blue: '#2563eb',
		purple: '#9333ea'
	};

	const btnCls =
		'grid h-5 w-5 place-items-center rounded text-xs text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100';
	const menuItemCls =
		'block w-full rounded px-2 py-1 text-left text-xs text-neutral-800 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800';
</script>

{#if shown}
	<div
		role="group"
		aria-label="Block handle"
		class="absolute z-20 flex items-center gap-0.5 max-sm:hidden"
		style:top="{top}px"
		style:left="{left}px"
		data-testid="block-handle"
	>
		<button type="button" class={btnCls} title="Add block below" aria-label="Add block below" onmousedown={(e) => e.preventDefault()} onclick={insertBelow} data-testid="block-handle-add">+</button>
		<button
			type="button"
			class="{btnCls} cursor-grab"
			title="Block actions"
			aria-label="Block actions"
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			onmousedown={(e) => e.preventDefault()}
			onclick={() => (menuOpen = !menuOpen)}
			data-testid="block-handle-menu"
		>⋮⋮</button>

		{#if menuOpen}
			<div
				role="menu"
				tabindex="-1"
				class="absolute top-6 left-0 z-30 w-44 rounded-lg border border-neutral-200 bg-white p-1.5 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
				data-testid="block-menu"
				onkeydown={(e) => {
					if (e.key === 'Escape') {
						e.preventDefault();
						menuOpen = false;
						editor.commands.focus();
					}
				}}
			>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => move(-1)}>↑ Move up</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => move(1)}>↓ Move down</button>
				<hr class="my-1 border-neutral-200 dark:border-neutral-700" />
				<p class="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Turn into</p>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('p')}>Paragraph</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('h1')}>Heading 1</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('h2')}>Heading 2</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('h3')}>Heading 3</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('bullet')}>Bullet list</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('task')}>Checklist</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('quote')}>Quote</button>
				<button type="button" role="menuitem" class={menuItemCls} onclick={() => turnInto('code')}>Code block</button>
				<hr class="my-1 border-neutral-200 dark:border-neutral-700" />
				<p class="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Color</p>
				<div class="flex flex-wrap gap-1 px-2 py-1">
					<button type="button" class="rounded border border-neutral-300 px-1.5 py-0.5 text-[10px] text-neutral-700 dark:border-neutral-600 dark:text-neutral-300" onclick={() => setColor(null)}>Default</button>
					{#each TEXT_COLORS as c (c)}
						<button
							type="button"
							class="h-4 w-4 rounded-full border border-neutral-300 dark:border-neutral-600"
							style:background-color={COLOR_SWATCH[c]}
							title={c}
							aria-label="Text color {c}"
							onclick={() => setColor(c)}
						></button>
					{/each}
				</div>
				<hr class="my-1 border-neutral-200 dark:border-neutral-700" />
				<button type="button" role="menuitem" class="{menuItemCls} text-red-700 dark:text-red-400" onclick={deleteBlock}>Delete block</button>
			</div>
		{/if}
	</div>
{/if}
