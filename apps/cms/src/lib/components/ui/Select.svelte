<script lang="ts">
	import BaseSelect from '#ui/components/Select.svelte';

	export interface SelectOption {
		value: string;
		label: string;
	}

	let {
		value = $bindable(''),
		...rest
	}: {
		id?: string;
		value: string;
		options: readonly SelectOption[];
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
		size?: 'sm' | 'md';
		variant?: 'default' | 'bare';
		onValueChange?: (value: string) => void;
		class?: string;
		testId?: string;
	} = $props();
</script>

<BaseSelect bind:value {...rest} />
