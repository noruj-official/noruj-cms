<script lang="ts">
	let { key, filename, size }: { key: string; filename: string; size: number } = $props();

	const fmtSize = (n: number) =>
		n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
</script>

<div class="not-prose my-2" contenteditable="false" data-testid="attachment-card">
	<a
		href="/api/files/{key}?download=1"
		download={filename}
		class="flex items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 no-underline hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800"
	>
		<span class="text-lg" aria-hidden="true">📎</span>
		<span class="min-w-0 flex-1">
			<span class="block truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">{filename || 'Attachment'}</span>
			<span class="block text-xs text-neutral-500 dark:text-neutral-400">{fmtSize(size)}</span>
		</span>
		<span class="shrink-0 rounded border border-neutral-300 px-2 py-0.5 text-xs text-neutral-700 dark:border-neutral-600 dark:text-neutral-300">Download</span>
	</a>
</div>
