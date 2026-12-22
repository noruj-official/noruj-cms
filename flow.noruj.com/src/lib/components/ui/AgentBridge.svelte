<script lang="ts">
	import { AlertDialog } from 'bits-ui';
	import { createAgent, registerTools, type AgentAction } from 'bits-ui/experimental/agent';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';

	type PendingApproval = {
		step: AgentAction;
		resolve: (ok: boolean) => void;
	};

	let pending = $state<PendingApproval | null>(null);

	function requestApproval(step: AgentAction, { signal }: { signal: AbortSignal }) {
		if (!step.confirm) return true;
		return new Promise<boolean>((resolve) => {
			const onAbort = () => {
				pending = null;
				resolve(false);
			};
			signal.addEventListener('abort', onAbort, { once: true });
			pending = {
				step,
				resolve: (approved) => {
					signal.removeEventListener('abort', onAbort);
					pending = null;
					resolve(approved);
				}
			};
		});
	}

	$effect(() => {
		const agent = createAgent({
			allow: requestApproval
		});
		const unregister = registerTools(agent, { allow: requestApproval });

		if (import.meta.env.DEV) {
			(window as unknown as Record<string, unknown>).__agent = agent;
		}

		return () => {
			unregister();
			if (import.meta.env.DEV) {
				delete (window as unknown as Record<string, unknown>).__agent;
			}
		};
	});
</script>

<AlertDialog.Root open={pending !== null}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fade={{ duration: 160 }}
						class="fixed inset-0 z-100 bg-black/55 backdrop-blur-[6px]"
					></div>
				{/if}
			{/snippet}
		</AlertDialog.Overlay>
		<AlertDialog.Content forceMount data-agent-hidden>
			{#snippet child({ props, open })}
				{#if open && pending}
					<div
						{...props}
						data-agent-hidden
						transition:fly={{ y: 12, duration: 200, easing: cubicOut }}
						class="studio-popover fixed top-1/2 left-1/2 z-105 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border p-5 text-text outline-none"
					>
						<AlertDialog.Title class="text-base font-semibold">
							Approve agent action?
						</AlertDialog.Title>
						<AlertDialog.Description class="mt-2 text-sm text-muted">
							{pending.step.confirm}
						</AlertDialog.Description>
						<div class="mt-4 flex justify-end gap-2">
							<AlertDialog.Cancel
								type="button"
								class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-surface-alt"
								onclick={() => pending?.resolve(false)}
							>
								Deny
							</AlertDialog.Cancel>
							<AlertDialog.Action
								type="button"
								class="cursor-pointer rounded-lg bg-text px-3 py-1.5 text-sm font-medium text-bg transition-opacity hover:opacity-90"
								onclick={() => pending?.resolve(true)}
							>
								Approve
							</AlertDialog.Action>
						</div>
					</div>
				{/if}
			{/snippet}
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
