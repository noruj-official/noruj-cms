<script lang="ts">
	import UiConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';

	let {
		title,
		message = '',
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		danger = false,
		busy = false,
		onconfirm,
		oncancel
	}: {
		title: string;
		message?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		danger?: boolean;
		busy?: boolean;
		onconfirm: () => void;
		oncancel: () => void;
	} = $props();
</script>

<UiConfirmDialog
	open={true}
	{title}
	{message}
	{confirmLabel}
	{cancelLabel}
	{danger}
	{busy}
	testid="confirm-dialog"
	{onconfirm}
	{oncancel}
/>
