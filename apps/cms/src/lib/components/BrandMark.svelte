<script lang="ts">
	import BaseBrandMark from '#ui/components/BrandMark.svelte';

	let props: {
		size?: number;
		variant?: 'f' | 'n';
		tone?: 'dark' | 'accent';
		logoUrl?: string;
		logoDarkUrl?: string;
		alt?: string;
		class?: string;
	} = $props();
</script>

<BaseBrandMark variant="f" tone="dark" {...props} />
