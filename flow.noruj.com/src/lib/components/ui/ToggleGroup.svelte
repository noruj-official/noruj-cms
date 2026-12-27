<script lang="ts">
	import BaseToggleGroup from '#ui/components/ToggleGroup.svelte';

	export interface ToggleOption {
		value: string;
		label: string;
	}

	let {
		value = $bindable(''),
		...rest
	}: {
		value: string;
		options: readonly ToggleOption[];
		ariaLabel?: string;
		disabled?: boolean;
		onValueChange?: (value: string) => void;
		class?: string;
		testId?: string;
	} = $props();
</script>

<BaseToggleGroup bind:value {...rest} />
