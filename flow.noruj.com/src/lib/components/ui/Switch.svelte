<script lang="ts">
	import BaseSwitch from '#ui/components/Switch.svelte';

	let {
		checked = $bindable(false),
		...rest
	}: {
		id?: string;
		checked: boolean;
		disabled?: boolean;
		ariaLabel?: string;
	} = $props();
</script>

<BaseSwitch bind:checked {...rest} />
