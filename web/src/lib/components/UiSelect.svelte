<script lang="ts">
	import BaseSelect from "#ui/components/Select.svelte";

	export interface SelectOption {
		value: string;
		label: string;
	}

	interface Props {
		id?: string;
		value: string;
		options: readonly SelectOption[];
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
	}

	let { value = $bindable(""), ...rest }: Props = $props();
</script>

<BaseSelect bind:value {...rest} />
