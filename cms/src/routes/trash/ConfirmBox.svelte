<script lang="ts">
	import UiConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';

	let {
		open,
		title,
		message,
		confirmLabel,
		oncancel,
		onconfirm,
		testid = 'trash-dialog',
		danger = true
	}: {
		open: boolean;
		title: string;
		message: string;
		confirmLabel: string;
		oncancel: () => void;
		onconfirm: () => void;
		testid?: string;
		danger?: boolean;
	} = $props();
</script>

<UiConfirmDialog
	{open}
	{title}
	{message}
	{confirmLabel}
	{danger}
	{testid}
	{oncancel}
	{onconfirm}
/>
