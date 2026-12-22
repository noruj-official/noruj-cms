<script lang="ts">
	import { AlertDialog } from 'bits-ui';
	import { AlertTriangle } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';

	let {
		open = $bindable(false),
		title,
		message = '',
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		danger = false,
		busy = false,
		testid = 'confirm-dialog',
		onconfirm,
		oncancel
	}: {
		open?: boolean;
		title: string;
		message?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		danger?: boolean;
		busy?: boolean;
		testid?: string;
		onconfirm: () => void;
		oncancel: () => void;
	} = $props();

	let cancelEl = $state<HTMLButtonElement | null>(null);
	let okEl = $state<HTMLButtonElement | null>(null);
</script>

<AlertDialog.Root
	bind:open
	onOpenChange={(v) => {
		if (!v && !busy) oncancel();
	}}
>
	<AlertDialog.Portal>
		<AlertDialog.Overlay forceMount>
			{#snippet child({ props, open: isOpen })}
				{#if isOpen}
					<div
						{...props}
						transition:fade={{ duration: 160 }}
						class="fixed inset-0 z-80 bg-black/45 backdrop-blur-[4px]"
					></div>
				{/if}
			{/snippet}
		</AlertDialog.Overlay>
		<AlertDialog.Content
			forceMount
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				(danger ? cancelEl : okEl)?.focus();
			}}
		>
			{#snippet child({ props, open: isOpen })}
				{#if isOpen}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 200, easing: cubicOut }}
						class="fixed top-1/2 left-1/2 z-85 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 text-text shadow-xl focus:outline-none"
						data-testid={testid}
					>
						<div class="flex items-start gap-3">
							{#if danger}
								<span
									class="grid size-9 shrink-0 place-items-center rounded-lg bg-red-600/12 text-red-600 dark:bg-red-500/20 dark:text-red-400"
									aria-hidden="true"
								>
									<AlertTriangle size={18} />
								</span>
							{/if}
							<div class="min-w-0">
								<AlertDialog.Title class="text-base font-semibold leading-snug">
									{title}
								</AlertDialog.Title>
								{#if message}
									<AlertDialog.Description class="mt-1.5 text-sm leading-relaxed text-muted">
										{message}
									</AlertDialog.Description>
								{/if}
							</div>
						</div>
						<div class="mt-5 flex justify-end gap-2">
							<AlertDialog.Cancel
								bind:ref={cancelEl}
								type="button"
								disabled={busy}
								class="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
								onclick={oncancel}
								data-testid="{testid}-cancel"
							>
								{cancelLabel}
							</AlertDialog.Cancel>
							<AlertDialog.Action
								bind:ref={okEl}
								type="button"
								disabled={busy}
								class={[
									'cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50',
									danger
										? 'bg-red-600 hover:bg-red-700'
										: 'bg-accent hover:opacity-90'
								]}
								onclick={onconfirm}
								data-testid="{testid}-confirm"
							>
								{busy ? 'Working…' : confirmLabel}
							</AlertDialog.Action>
						</div>
					</div>
				{/if}
			{/snippet}
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
