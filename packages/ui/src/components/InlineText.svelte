<script lang="ts">
	interface Props {
		value: string;
		editable?: boolean;
		multiline?: boolean;
		placeholder?: string;
		class?: string;
		onCommit?: (next: string) => void;
	}

	let {
		value,
		editable = false,
		multiline = false,
		placeholder = 'Type here…',
		class: className = '',
		onCommit
	}: Props = $props();

	function syncEditable(node: HTMLElement) {
		$effect(() => {
			if (document.activeElement === node) return;
			if (node.textContent !== value) {
				node.textContent = value;
			}
		});
	}

	function handleInput(e: Event) {
		const target = e.currentTarget as HTMLElement;
		const next = target.textContent ?? '';
		onCommit?.(next);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!multiline && e.key === 'Enter') {
			e.preventDefault();
			(e.currentTarget as HTMLElement).blur();
		}
	}

	function handleClick(e: MouseEvent) {
		// Prevent parent block-selection click handler from stealing text cursor
		e.stopPropagation();
	}
</script>

{#if editable}
	<span
		{@attach syncEditable}
		contenteditable="plaintext-only"
		role="textbox"
		tabindex="0"
		aria-multiline={multiline}
		data-placeholder={placeholder}
		oninput={handleInput}
		onkeydown={handleKeydown}
		onclick={handleClick}
		class={[
			'inline-block min-w-[1ch] cursor-text rounded-sm outline-none transition-shadow',
			'hover:ring-1 hover:ring-[var(--accent)]/40 focus:bg-[var(--accent-soft)]/25 focus:ring-2 focus:ring-[var(--accent)]/50',
			!value && 'empty:before:pointer-events-none empty:before:text-[var(--text-muted)]/60 empty:before:content-[attr(data-placeholder)]',
			className
		]}
	></span>
{:else}
	{value}
{/if}
