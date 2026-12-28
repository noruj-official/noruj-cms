<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import { DropdownMenu } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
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
		'block w-full cursor-pointer rounded px-2 py-1 text-left text-xs text-neutral-800 outline-none data-[highlighted]:bg-neutral-100 dark:text-neutral-200 dark:data-[highlighted]:bg-neutral-800';
	const sepCls = 'my-1 h-px border-0 bg-neutral-200 dark:bg-neutral-700';
	const headingCls = 'px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400';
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
		<DropdownMenu.Root bind:open={menuOpen}>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<button
						type="button"
						{...props}
						class="{btnCls} cursor-grab"
						title="Block actions"
						aria-label="Block actions"
						onmousedown={(e) => {
							e.preventDefault();
							(props.onmousedown as ((ev: MouseEvent) => void) | undefined)?.(e);
						}}
						data-testid="block-handle-menu"
					>⋮⋮</button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Portal>
				<DropdownMenu.Content
					forceMount
					side="bottom"
					align="start"
					sideOffset={4}
					collisionPadding={8}
					onEscapeKeydown={(e) => {
						e.preventDefault();
						menuOpen = false;
						editor.commands.focus();
					}}
					onCloseAutoFocus={(e) => e.preventDefault()}
				>
					{#snippet child({ wrapperProps, props, open: isOpen })}
						{#if isOpen}
							<div {...wrapperProps}>
								<div
									{...props}
									transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
									class="z-30 w-44 rounded-lg border border-neutral-200 bg-white p-1.5 shadow-lg outline-none dark:border-neutral-700 dark:bg-neutral-900"
									data-testid="block-menu"
								>
									<DropdownMenu.Item class={menuItemCls} onSelect={() => move(-1)}>↑ Move up</DropdownMenu.Item>
									<DropdownMenu.Item class={menuItemCls} onSelect={() => move(1)}>↓ Move down</DropdownMenu.Item>
									<DropdownMenu.Separator class={sepCls} />
									<DropdownMenu.Group>
										<DropdownMenu.GroupHeading class={headingCls}>Turn into</DropdownMenu.GroupHeading>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('p')}>Paragraph</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('h1')}>Heading 1</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('h2')}>Heading 2</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('h3')}>Heading 3</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('bullet')}>Bullet list</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('task')}>Checklist</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('quote')}>Quote</DropdownMenu.Item>
										<DropdownMenu.Item class={menuItemCls} onSelect={() => turnInto('code')}>Code block</DropdownMenu.Item>
									</DropdownMenu.Group>
									<DropdownMenu.Separator class={sepCls} />
									<DropdownMenu.Group>
										<DropdownMenu.GroupHeading class={headingCls}>Color</DropdownMenu.GroupHeading>
										<div class="flex flex-wrap gap-1 px-2 py-1">
											<button type="button" class="rounded border border-neutral-300 px-1.5 py-0.5 text-[10px] text-neutral-700 dark:border-neutral-600 dark:text-neutral-300" onmousedown={(e) => e.preventDefault()} onclick={() => setColor(null)}>Default</button>
											{#each TEXT_COLORS as c (c)}
												<button
													type="button"
													class="h-4 w-4 rounded-full border border-neutral-300 dark:border-neutral-600"
													style:background-color={COLOR_SWATCH[c]}
													title={c}
													aria-label="Text color {c}"
													onmousedown={(e) => e.preventDefault()}
													onclick={() => setColor(c)}
												></button>
											{/each}
										</div>
									</DropdownMenu.Group>
									<DropdownMenu.Separator class={sepCls} />
									<DropdownMenu.Item class="{menuItemCls} text-red-700 dark:text-red-400" onSelect={deleteBlock}>Delete block</DropdownMenu.Item>
								</div>
							</div>
						{/if}
					{/snippet}
				</DropdownMenu.Content>
			</DropdownMenu.Portal>
		</DropdownMenu.Root>
	</div>
{/if}
