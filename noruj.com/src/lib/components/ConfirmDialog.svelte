<script lang="ts">
	import { AlertDialog } from "bits-ui";
	import AlertTriangle from "@lucide/svelte/icons/alert-triangle";
	import { cubicOut } from "svelte/easing";
	import { fade, fly } from "svelte/transition";

	interface Props {
		open: boolean;
		title: string;
		description: string;
		confirmLabel?: string;
		cancelLabel?: string;
		danger?: boolean;
		busy?: boolean;
		onConfirm: () => void | Promise<void>;
	}

	let {
		open = $bindable(false),
		title,
		description,
		confirmLabel = "Confirm",
		cancelLabel = "Cancel",
		danger = true,
		busy = false,
		onConfirm,
	}: Props = $props();

	async function handleConfirm() {
		await onConfirm();
		open = false;
	}
</script>

<AlertDialog.Root bind:open>
	<AlertDialog.Portal>
		<AlertDialog.Overlay forceMount>
			{#snippet child({ props, open: isOpen })}
				{#if isOpen}
					<div
						{...props}
						transition:fade={{ duration: 180 }}
						class="fixed inset-0 z-80 bg-[color-mix(in_srgb,var(--bg)_45%,#000_55%)] backdrop-blur-[6px]"
					></div>
				{/if}
			{/snippet}
		</AlertDialog.Overlay>
		<AlertDialog.Content forceMount>
			{#snippet child({ props, open: isOpen })}
				{#if isOpen}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 220, easing: cubicOut }}
						class="fixed top-1/2 left-1/2 z-85 w-[min(calc(100vw-2rem),440px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-[color-mix(in_srgb,var(--surface)_96%,transparent)] p-6 shadow-lg backdrop-blur-xl"
					>
						<div class="flex items-start gap-3.5">
							{#if danger}
								<span
									class="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-red-600/15 text-red-600"
									aria-hidden="true"
								>
									<AlertTriangle size={18} />
								</span>
							{/if}
							<div>
								<AlertDialog.Title class="mb-1.5 text-[1.05rem] leading-snug font-bold">
									{title}
								</AlertDialog.Title>
								<AlertDialog.Description class="m-0 text-[0.92rem] leading-relaxed text-muted">
									{description}
								</AlertDialog.Description>
							</div>
						</div>
						<div class="mt-5 flex justify-end gap-2.5">
							<AlertDialog.Cancel class="btn" disabled={busy}>
								{cancelLabel}
							</AlertDialog.Cancel>
							<AlertDialog.Action
								class={danger ? "btn btn-danger-solid" : "btn btn-primary"}
								disabled={busy}
								onclick={handleConfirm}
							>
								{busy ? "Working…" : confirmLabel}
							</AlertDialog.Action>
						</div>
					</div>
				{/if}
			{/snippet}
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
