<script lang="ts">
	let {
		size = 24,
		variant = 'f',
		tone = 'dark',
		class: className = ''
	}: {
		size?: number;
		variant?: 'f' | 'n';
		tone?: 'dark' | 'accent';
		class?: string;
	} = $props();

	const bgFill = $derived(tone === 'accent' ? 'var(--accent-bright)' : '#181916');
	const fgFill = $derived(tone === 'accent' ? '#181916' : 'var(--accent)');
	const pathD = $derived(
		variant === 'n'
			? 'M7 36 13 12h7l9 13 3-13h9l-6 24h-7L19 23l-3 13z'
			: 'M10 36 16 12h23l-1.75 7H22.25l-1 4h12.5l-1.5 6h-12.5L18 36z'
	);
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="0 0 48 48"
	width={size}
	height={size}
	class={['shrink-0', className]}
	aria-hidden="true"
>
	<rect width="48" height="48" rx="12" fill={bgFill} />
	<path fill={fgFill} d={pathD} />
</svg>
