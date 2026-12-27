<script lang="ts">
	let {
		size = 24,
		variant = 'f',
		tone = 'dark',
		logoUrl = '',
		logoDarkUrl = '',
		alt = '',
		class: className = ''
	}: {
		size?: number;
		variant?: 'f' | 'n';
		tone?: 'dark' | 'accent';
		logoUrl?: string;
		logoDarkUrl?: string;
		alt?: string;
		class?: string;
	} = $props();

	let failedLightUrl = $state<string | null>(null);
	let failedDarkUrl = $state<string | null>(null);

	const trimmedLogoUrl = $derived(logoUrl?.trim() ?? '');
	const trimmedLogoDarkUrl = $derived(logoDarkUrl?.trim() ?? '');

	const activeLightUrl = $derived(
		trimmedLogoUrl && failedLightUrl !== trimmedLogoUrl ? trimmedLogoUrl : ''
	);
	const activeDarkUrl = $derived(
		trimmedLogoDarkUrl && failedDarkUrl !== trimmedLogoDarkUrl ? trimmedLogoDarkUrl : ''
	);
	const hasBothImages = $derived(Boolean(activeLightUrl && activeDarkUrl));
	const showImage = $derived(Boolean(activeLightUrl || activeDarkUrl));

	const maxImgWidth = $derived(Math.max(size * 4, 120));

	const bgFill = $derived(tone === 'accent' ? 'var(--accent-bright)' : '#181916');
	const fgFill = $derived(tone === 'accent' ? '#181916' : 'var(--accent)');
	const pathD = $derived(
		variant === 'n'
			? 'M7 36 13 12h7l9 13 3-13h9l-6 24h-7L19 23l-3 13z'
			: 'M10 36 16 12h23l-1.75 7H22.25l-1 4h12.5l-1.5 6h-12.5L18 36z'
	);
</script>

{#if showImage}
	{#if hasBothImages}
		<img
			src={activeLightUrl}
			{alt}
			height={size}
			decoding="async"
			class={['w-auto shrink-0 rounded object-contain dark:hidden', className]}
			style:height="{size}px"
			style:max-width="{maxImgWidth}px"
			onerror={() => (failedLightUrl = trimmedLogoUrl)}
		/>
		<img
			src={activeDarkUrl}
			{alt}
			height={size}
			decoding="async"
			class={['hidden w-auto shrink-0 rounded object-contain dark:block', className]}
			style:height="{size}px"
			style:max-width="{maxImgWidth}px"
			onerror={() => (failedDarkUrl = trimmedLogoDarkUrl)}
		/>
	{:else if activeLightUrl}
		<img
			src={activeLightUrl}
			{alt}
			height={size}
			decoding="async"
			class={['w-auto shrink-0 rounded object-contain', className]}
			style:height="{size}px"
			style:max-width="{maxImgWidth}px"
			onerror={() => (failedLightUrl = trimmedLogoUrl)}
		/>
	{:else}
		<img
			src={activeDarkUrl}
			{alt}
			height={size}
			decoding="async"
			class={['w-auto shrink-0 rounded object-contain', className]}
			style:height="{size}px"
			style:max-width="{maxImgWidth}px"
			onerror={() => (failedDarkUrl = trimmedLogoDarkUrl)}
		/>
	{/if}
{:else}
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
{/if}
