<script lang="ts">
	let {
		size = 24,
		class: className = '',
	}: {
		size?: number;
		class?: string;
	} = $props();
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="0 0 48 48"
	width={size}
	height={size}
	class={['shrink-0', className]}
	aria-hidden="true"
>
	<rect width="48" height="48" rx="12" fill="#181916" />
	<path fill="var(--accent)" d="M10 36 16 12h23l-1.75 7H22.25l-1 4h12.5l-1.5 6h-12.5L18 36z" />
</svg>
