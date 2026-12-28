<script lang="ts">
	import { Popover } from 'bits-ui';
	import { fly } from 'svelte/transition';
	import { Check, Link2, Trash2, X } from '@lucide/svelte';
	import { normaliseLinkInput } from './palette.js';

	let {
		initial,
		hasLink,
		onapply,
		onremove,
		onclose
	}: { initial: string; hasLink: boolean; onapply: (url: string) => void; onremove: () => void; onclose: () => void } = $props();

	// Captures the initial value on purpose: the popover is created fresh each time it opens.
	// svelte-ignore state_referenced_locally
	let url = $state(initial);
	let error = $state('');
	let input = $state<HTMLInputElement | null>(null);
	let anchorEl = $state<HTMLElement | null>(null);

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (url.trim() === '') {
			if (hasLink) return onremove();
			error = 'Enter a link address';
			return;
		}
		const ok = normaliseLinkInput(url);
		if (!ok) {
			error = 'Only http(s) and mailto links are allowed';
			return;
		}
		onapply(ok);
	}
</script>

<div bind:this={anchorEl} class="w-full" aria-hidden="true"></div>

<!-- Rendered without Popover.Portal so it stays inside Editor.svelte's toolbarWrap outside-click boundary. -->
{#if anchorEl}
	<Popover.Root
		open={true}
		onOpenChange={(next) => {
			if (!next) onclose();
		}}
	>
		<Popover.Content
			customAnchor={anchorEl}
			side="bottom"
			align="start"
			sideOffset={0}
			collisionPadding={8}
			trapFocus={true}
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				input?.focus();
				input?.select();
			}}
			onCloseAutoFocus={(e) => e.preventDefault()}
			onInteractOutside={(e) => e.preventDefault()}
			onEscapeKeydown={(e) => {
				e.preventDefault();
				e.stopPropagation();
				onclose();
			}}
		>
			{#snippet child({ wrapperProps, props })}
				<div {...wrapperProps}>
					<div
						{...props}
						aria-label="Edit link"
						data-testid="link-popover"
						class="w-[min(calc(100vw-1.5rem),30rem)] outline-none"
						in:fly={{ y: -6, duration: 150 }}
					>
						<form
							class="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-2.5 text-sm text-text shadow-lg"
							onsubmit={submit}
						>
							<div class="flex min-w-0 flex-1 basis-48 items-center gap-2 rounded-lg border border-border bg-surface-alt/50 px-2.5 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
								<Link2 class="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
								<input
									bind:this={input}
									bind:value={url}
									oninput={() => (error = '')}
									type="text"
									inputmode="url"
									autocomplete="off"
									spellcheck="false"
									aria-label="Link URL"
									aria-invalid={error ? true : undefined}
									aria-describedby={error ? 'link-error' : undefined}
									placeholder="https://…"
									class="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-text placeholder:text-muted focus:ring-0 focus:outline-none"
									data-testid="link-url"
								/>
							</div>
							<button
								type="submit"
								class="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-bg transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface focus-visible:outline-none"
								data-testid="link-apply"
							>
								<Check class="h-3.5 w-3.5" aria-hidden="true" />
								Apply
							</button>
							{#if hasLink}
								<button
									type="button"
									class="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text transition hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
									onclick={onremove}
									data-testid="link-remove"
								>
									<Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
									Remove
								</button>
							{/if}
							<button
								type="button"
								class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
								onclick={onclose}
								data-testid="link-cancel"
							>
								<X class="h-3.5 w-3.5" aria-hidden="true" />
								Cancel
							</button>
							{#if error}<p id="link-error" role="alert" class="basis-full text-xs text-red-700 dark:text-red-400" data-testid="link-error">{error}</p>{/if}
						</form>
					</div>
				</div>
			{/snippet}
		</Popover.Content>
	</Popover.Root>
{/if}
