<script lang="ts">
	import { onMount } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import { MAX_QUERY_CHARS, MAX_REPLACEMENT_CHARS, clearFind, findState, replaceAll, replaceCurrent, setFind, stepFind } from './find-replace.js';

	// Find and replace for the open page (Ctrl+H or the toolbar's "Find"). The matches are drawn by the editor itself
	// (see find-replace.ts); this bar only asks questions of it and shows the answer. It floats over the page below the
	// toolbar, so opening it moves nothing.
	let { editor, initial = '', onclose }: { editor: Editor; initial?: string; onclose: () => void } = $props();

	let query = $state('');
	let replacement = $state('');
	let caseSensitive = $state(false);
	let note = $state('');
	let snap = $state({ count: 0, current: -1, capped: false, editable: true });
	let findInput: HTMLInputElement;

	function sync() {
		const s = findState(editor);
		snap = { count: s.matches.length, current: s.current, capped: s.capped, editable: editor.isEditable };
	}

	onMount(() => {
		query = initial;
		sync();
		if (query) setFind(editor, query, caseSensitive);
		editor.on('transaction', sync);
		findInput.focus();
		findInput.select();
		return () => {
			editor.off('transaction', sync);
			if (!editor.isDestroyed) clearFind(editor); // closing the bar takes the highlights away
		};
	});

	const label = $derived(!query ? '' : snap.count === 0 ? 'No results' : `${snap.current + 1} of ${snap.count}${snap.capped ? '+' : ''}`);

	function changed() {
		note = '';
		setFind(editor, query, caseSensitive);
	}
	function step(dir: 1 | -1) {
		note = '';
		stepFind(editor, dir);
	}
	/** The Replace buttons switch themselves off when nothing is left to replace: keep the keyboard focus in the bar. */
	function keepFocus() {
		if (document.activeElement instanceof HTMLButtonElement) findInput.focus();
	}
	function replaceOne() {
		const done = replaceCurrent(editor, replacement);
		note = done ? 'Replaced 1' : '';
		keepFocus();
	}
	function replaceEvery() {
		const n = replaceAll(editor, replacement);
		note = n === 0 ? '' : `Replaced ${n}`;
		keepFocus();
	}
	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onclose();
		}
	}

	const field =
		'min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2 py-1 text-base text-neutral-900 placeholder:text-neutral-500 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none sm:text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-400';
	const btn =
		'inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm text-neutral-800 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-neutral-500 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800 dark:disabled:text-neutral-500';
</script>

<!-- Esc from any control in the bar closes it: the key bubbles up from the focusable controls inside. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	role="search"
	aria-label="Find and replace"
	class="rounded-lg border border-neutral-200 bg-white p-2 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
	onkeydown={onKeydown}
	data-testid="find-bar"
>
	<div class="flex items-center gap-1">
		<input
			bind:this={findInput}
			bind:value={query}
			oninput={changed}
			onkeydown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					step(e.shiftKey ? -1 : 1);
				}
			}}
			type="text"
			class={field}
			placeholder="Find"
			aria-label="Find"
			autocomplete="off"
			spellcheck="false"
			maxlength={MAX_QUERY_CHARS}
			data-testid="find-input"
		/>
		<span class="min-w-[4.5rem] text-center text-xs text-neutral-600 tabular-nums dark:text-neutral-400" aria-live="polite" data-testid="find-count">{label}</span>
		<button type="button" class={btn} aria-label="Previous match" title="Previous match (Shift+Enter)" disabled={snap.count === 0} onclick={() => step(-1)} data-testid="find-prev">↑</button>
		<button type="button" class={btn} aria-label="Next match" title="Next match (Enter)" disabled={snap.count === 0} onclick={() => step(1)} data-testid="find-next">↓</button>
		<button
			type="button"
			class="{btn} {caseSensitive ? 'bg-neutral-200 dark:bg-neutral-700' : ''}"
			aria-label="Match case"
			title="Match case"
			aria-pressed={caseSensitive}
			onclick={() => {
				caseSensitive = !caseSensitive;
				changed();
			}}
			data-testid="find-case">Aa</button
		>
		<button type="button" class={btn} aria-label="Close find and replace" title="Close (Esc)" onclick={onclose} data-testid="find-close">✕</button>
	</div>
	{#if snap.editable}
		<div class="mt-1.5 flex flex-wrap items-center gap-1">
			<input
				bind:value={replacement}
				onkeydown={(e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						replaceOne();
					}
				}}
				type="text"
				class={field}
				placeholder="Replace with"
				aria-label="Replace with"
				autocomplete="off"
				spellcheck="false"
				maxlength={MAX_REPLACEMENT_CHARS}
				data-testid="replace-input"
			/>
			<button type="button" class="{btn} border border-neutral-300 dark:border-neutral-700" disabled={snap.count === 0} onclick={replaceOne} data-testid="replace-one">Replace</button>
			<button type="button" class="{btn} border border-neutral-300 dark:border-neutral-700" disabled={snap.count === 0} onclick={replaceEvery} data-testid="replace-all">Replace all</button>
		</div>
	{/if}
	<p class="sr-only" role="status" data-testid="find-note">{note}</p>
</div>
