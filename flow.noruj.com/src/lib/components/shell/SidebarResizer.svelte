<script lang="ts">
	import { getLayout } from './layout.svelte.js';
	import { SIDEBAR_MAX, SIDEBAR_MIN, widthAfterKey } from './layout-state.js';

	// The draggable edge of the desktop sidebar. It is a focusable "window splitter" (WAI-ARIA): drag it, or use
	// Left/Right (Shift for bigger steps), Home (narrowest) and End (widest); a double click restores the default width.
	const layout = getLayout();

	function onpointerdown(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault(); // no text selection while dragging ...
		(e.currentTarget as HTMLElement).focus(); // ... but a click still focuses the separator, so the arrow keys work next
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		layout.dragging = true;
	}
	function onpointermove(e: PointerEvent) {
		if (!layout.dragging) return;
		const pane = (e.currentTarget as HTMLElement).parentElement;
		layout.setWidth(e.clientX - (pane?.getBoundingClientRect().left ?? 0), false);
	}
	function onpointerup(e: PointerEvent) {
		if (!layout.dragging) return;
		(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
		layout.endDrag();
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const next = widthAfterKey(layout.width, e.key, e.shiftKey);
		if (next === null) return;
		e.preventDefault();
		layout.setWidth(next);
	}
</script>

<!-- A splitter is interactive and focusable by definition; Svelte only knows it as a plain separator. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	role="separator"
	aria-orientation="vertical"
	aria-label="Resize sidebar"
	aria-valuemin={SIDEBAR_MIN}
	aria-valuemax={SIDEBAR_MAX}
	aria-valuenow={layout.width}
	tabindex="0"
	title="Drag to resize, double-click to reset"
	class="group absolute inset-y-0 -right-1 z-20 flex w-2 cursor-col-resize touch-none justify-center outline-none"
	data-testid="sidebar-resizer"
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	onpointercancel={onpointerup}
	{onkeydown}
	ondblclick={() => layout.resetWidth()}
>
	<span class="h-full w-0.5 transition-colors group-hover:bg-blue-500/60 group-focus-visible:bg-blue-500 {layout.dragging ? 'bg-blue-500' : ''}"></span>
</div>
