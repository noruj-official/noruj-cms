<script lang="ts">
	import BaseConfirmDialog from "#ui/components/ConfirmDialog.svelte";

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
		description,
		onConfirm,
		...rest
	}: Props = $props();

	async function handleConfirm() {
		await onConfirm();
		open = false;
	}
</script>

<BaseConfirmDialog
	bind:open
	message={description}
	onconfirm={handleConfirm}
	oncancel={() => (open = false)}
	{...rest}
/>
