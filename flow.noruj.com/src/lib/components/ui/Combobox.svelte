<script lang="ts">
	import BaseCombobox from '#ui/components/Combobox.svelte';

	export interface ComboboxOption {
		value: string;
		label: string;
		hint?: string;
	}

	let {
		value = $bindable(''),
		...rest
	}: {
		value: string;
		options: readonly ComboboxOption[];
		placeholder?: string;
		emptyText?: string;
		ariaLabel?: string;
		disabled?: boolean;
		size?: 'sm' | 'md';
		onValueChange?: (value: string) => void;
		class?: string;
		testId?: string;
	} = $props();
</script>

<BaseCombobox bind:value {...rest} />
