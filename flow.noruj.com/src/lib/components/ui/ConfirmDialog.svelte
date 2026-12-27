<script lang="ts">
	import BaseConfirmDialog from '#ui/components/ConfirmDialog.svelte';

	let {
		open = $bindable(false),
		...rest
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
</script>

<BaseConfirmDialog bind:open {...rest} />
