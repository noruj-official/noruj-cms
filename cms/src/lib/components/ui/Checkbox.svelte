<script lang="ts">
	import BaseCheckbox from '#ui/components/Checkbox.svelte';

	let {
		checked = $bindable(false),
		indeterminate = $bindable(false),
		...rest
	}: {
		checked?: boolean;
		indeterminate?: boolean;
		disabled?: boolean;
		name?: string;
		value?: string;
		id?: string;
		class?: string;
		onCheckedChange?: (checked: boolean) => void;
		[key: string]: unknown;
	} = $props();
</script>

<BaseCheckbox bind:checked bind:indeterminate {...rest} />
