<script lang="ts">
	import { Switch } from 'bits-ui';

	let {
		id,
		checked = $bindable(false),
		disabled = false,
		ariaLabel
	}: {
		id?: string;
		checked: boolean;
		disabled?: boolean;
		ariaLabel?: string;
	} = $props();
</script>

<Switch.Root
	{id}
	bind:checked
	{disabled}
	aria-label={ariaLabel}
	class="group relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-border bg-surface-alt p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-accent data-[state=checked]:bg-accent"
>
	<Switch.Thumb class="block size-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 group-data-[state=checked]:translate-x-5" />
</Switch.Root>
