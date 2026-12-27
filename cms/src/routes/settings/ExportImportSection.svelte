<script lang="ts">
	import { Archive, Database, Download, FileSpreadsheet, FileText, FolderUp } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import { workspace } from '#lib/workspace.svelte.js';

	const MAX_IMPORT_BYTES = 2_000_000;
	const MAX_FILES = 20;

	const size = (n: number) =>
		n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
	const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

	type Kind = 'markdown' | 'text' | 'csv';
	type Outcome =
		| { ok: true; title: string; url: string; summary: string; warnings: string[] }
		| { ok: false; error: string };
	type FileResult = { name: string; outcome: Outcome };

	let outcome = $state<Record<'markdown' | 'csv', Outcome | null>>({ markdown: null, csv: null });
	let busy = $state<Record<'markdown' | 'csv' | 'files', boolean>>({ markdown: false, csv: false, files: false });
	let fileResults = $state<FileResult[]>([]);
	let filesError = $state<string | null>(null);
	let filesProgress = $state<{ done: number; total: number } | null>(null);

	let zipBusy = $state(false);
	let zipError = $state<string | null>(null);
	let zipNote = $state<string | null>(null);

	const kindOf = (name: string): Kind | null =>
		/\.(md|markdown)$/i.test(name) ? 'markdown' : /\.txt$/i.test(name) ? 'text' : /\.csv$/i.test(name) ? 'csv' : null;

	async function importFile(file: File, kind: Kind): Promise<Outcome> {
		if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: `That file is ${size(file.size)}; the limit is 2 MB.` };
		try {
			const form = new FormData();
			form.set('file', file);
			const r = await api<{ title: string; url: string; warnings: string[]; rows?: number; columns?: number }>(
				`/api/import/${kind}`,
				{ method: 'POST', body: form }
			);
			return {
				ok: true,
				title: r.title,
				url: r.url,
				warnings: r.warnings,
				summary: kind === 'csv' ? `${plural(r.rows ?? 0, 'row')}, ${plural(r.columns ?? 0, 'column')}` : 'document'
			};
		} catch (e) {
			return { ok: false, error: message(e, 'The import failed.') };
		}
	}

	async function upload(slot: 'markdown' | 'csv', input: HTMLInputElement) {
		const file = input.files?.[0];
		if (!file) return;
		outcome[slot] = null;
		busy[slot] = true;
		try {
			const o = await importFile(file, slot === 'csv' ? 'csv' : kindOf(file.name) === 'text' ? 'text' : 'markdown');
			outcome[slot] = o;
			if (o.ok) void workspace.refresh();
		} finally {
			busy[slot] = false;
			input.value = '';
		}
	}

	async function uploadMany(input: HTMLInputElement) {
		const picked = [...(input.files ?? [])];
		input.value = '';
		fileResults = [];
		filesError = null;
		if (picked.length === 0) return;
		if (picked.length > MAX_FILES) {
			filesError = `You picked ${picked.length} files; up to ${MAX_FILES} can be imported at once.`;
			return;
		}
		busy.files = true;
		let imported = 0;
		for (const [i, file] of picked.entries()) {
			filesProgress = { done: i, total: picked.length };
			const kind = kindOf(file.name);
			const o: Outcome = kind
				? await importFile(file, kind)
				: { ok: false, error: 'This type of file cannot be imported. Use .md, .txt or .csv.' };
			if (o.ok) imported++;
			fileResults.push({ name: file.name, outcome: o });
		}
		filesProgress = null;
		busy.files = false;
		if (imported > 0) void workspace.refresh();
	}

	async function downloadEverything() {
		zipError = null;
		zipNote = null;
		zipBusy = true;
		try {
			const plan = await api<{ files: number; pages: number; images: number; bytes: number }>('/api/export/zip?check=1');
			zipNote = `Downloading ${plural(plan.pages, 'page')} and ${plural(plan.images, 'image')} (about ${size(plan.bytes)}).`;
			const a = document.createElement('a');
			a.href = '/api/export/zip';
			a.download = '';
			document.body.appendChild(a);
			a.click();
			a.remove();
		} catch (e) {
			zipError = message(e, 'Could not prepare the download.');
		} finally {
			zipBusy = false;
		}
	}
</script>

<section class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="export-title" data-testid="export-section">
	<div class="flex items-center gap-2.5">
		<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
			<Download size={16} aria-hidden="true" />
		</span>
		<div>
			<h2 id="export-title" class="text-base font-semibold tracking-tight text-text">Export</h2>
			<p class="text-xs text-muted">Your data is yours — download a full JSON backup or a portable ZIP.</p>
		</div>
	</div>
	<div class="mt-4 grid gap-3 sm:grid-cols-2">
		<div class="flex flex-col justify-between rounded-xl border border-border bg-bg/40 p-4">
			<p class="text-xs leading-relaxed text-muted">
				One JSON file with all pages (including trash), database rows, and image keys (<code class="font-mono">/api/files/&lt;key&gt;</code>).
			</p>
			<a
				href="/api/export/backup"
				download
				data-sveltekit-reload
				class="mt-4 inline-flex w-fit items-center gap-2 rounded-xl bg-text px-3.5 py-2 text-xs font-medium text-bg shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
				data-testid="download-backup"
			>
				<Database size={14} aria-hidden="true" />
				Full backup (.json)
			</a>
		</div>
		<div class="flex flex-col justify-between rounded-xl border border-border bg-bg/40 p-4">
			<p class="text-xs leading-relaxed text-muted">
				Portable ZIP: Markdown per document, CSV per project, and used images in <code class="font-mono">files/</code> (up to 1,000 files / 50 MB).
			</p>
			<button
				type="button"
				disabled={zipBusy}
				class="mt-4 inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-medium text-text shadow-xs transition-colors duration-150 hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
				onclick={() => void downloadEverything()}
				data-testid="download-everything"
			>
				<Archive size={14} class="text-muted" aria-hidden="true" />
				{zipBusy ? 'Preparing…' : 'Download everything (ZIP)'}
			</button>
		</div>
	</div>
	{#if zipError}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="download-everything-error">{zipError}</p>{/if}
	{#if zipNote}<p role="status" class="mt-3 text-sm text-text" data-testid="download-everything-note">{zipNote}</p>{/if}
</section>

<section class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="import-title" data-testid="import-section">
	<div class="flex items-center gap-2.5">
		<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
			<FolderUp size={16} aria-hidden="true" />
		</span>
		<div>
			<h2 id="import-title" class="text-base font-semibold tracking-tight text-text">Import</h2>
			<p class="text-xs text-muted">Each file becomes a new top-level page. Up to 2 MB per file.</p>
		</div>
	</div>

	<div class="mt-5 grid gap-4 sm:grid-cols-2">
		<div class="rounded-xl border border-border bg-bg/40 p-4">
			<label for="import-md" class="flex items-center gap-2 text-sm font-medium text-text">
				<FileText size={15} class="text-muted" aria-hidden="true" />
				Document (.md or .txt)
			</label>
			<p class="mt-1.5 text-xs leading-relaxed text-muted">
				First heading becomes the title in Markdown; plain <code class="font-mono">.txt</code> keeps text as paragraphs.
			</p>
			<input
				id="import-md"
				type="file"
				accept=".md,.markdown,.txt,text/markdown,text/plain"
				disabled={busy.markdown}
				class="mt-3 block w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
				onchange={(e) => void upload('markdown', e.currentTarget)}
				data-testid="import-markdown"
			/>
			{#if busy.markdown}<p class="mt-2 text-xs text-muted" role="status">Importing…</p>{/if}
			{@render result(outcome.markdown, 'markdown')}
		</div>
		<div class="rounded-xl border border-border bg-bg/40 p-4">
			<label for="import-csv" class="flex items-center gap-2 text-sm font-medium text-text">
				<FileSpreadsheet size={15} class="text-muted" aria-hidden="true" />
				CSV table (.csv)
			</label>
			<p class="mt-1.5 text-xs leading-relaxed text-muted">First row names columns; numbers, booleans, and YYYY-MM-DD dates are auto-detected (up to 5,000 rows).</p>
			<input
				id="import-csv"
				type="file"
				accept=".csv,text/csv"
				disabled={busy.csv}
				class="mt-3 block w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
				onchange={(e) => void upload('csv', e.currentTarget)}
				data-testid="import-csv"
			/>
			{#if busy.csv}<p class="mt-2 text-xs text-muted" role="status">Importing…</p>{/if}
			{@render result(outcome.csv, 'csv')}
		</div>
	</div>

	<div class="mt-4 rounded-xl border border-dashed border-border bg-surface-alt/30 p-4">
		<label for="import-files" class="text-sm font-medium text-text">Batch import (up to {MAX_FILES} files)</label>
		<p class="mt-1 text-xs text-muted">Mix <code class="font-mono">.md</code>, <code class="font-mono">.txt</code>, and <code class="font-mono">.csv</code> files — each becomes its own page.</p>
		<input
			id="import-files"
			type="file"
			multiple
			accept=".md,.markdown,.txt,.csv,text/markdown,text/plain,text/csv"
			disabled={busy.files}
			class="mt-3 block w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
			onchange={(e) => void uploadMany(e.currentTarget)}
			data-testid="import-files"
		/>
		{#if filesProgress}<p class="mt-2 text-xs text-muted" role="status" data-testid="import-files-progress">Importing file {filesProgress.done + 1} of {filesProgress.total}…</p>{/if}
		{#if filesError}<p class="mt-2 text-xs text-red-700 dark:text-red-400" role="alert" data-testid="import-files-error">{filesError}</p>{/if}
		{#if fileResults.length}
			<ul class="mt-3 divide-y divide-border rounded-xl border border-border bg-surface text-xs" data-testid="import-files-results">
				{#each fileResults as f (f.name + fileResults.indexOf(f))}
					<li class="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3.5 py-2" data-testid="import-file-result" data-status={f.outcome.ok ? 'ok' : 'error'}>
						<span class="font-medium text-text [overflow-wrap:anywhere]">{f.name}</span>
						{#if f.outcome.ok}
							<span class="text-emerald-700 dark:text-emerald-400">Imported “{f.outcome.title}” ({f.outcome.summary}).</span>
							<a href={f.outcome.url} class="font-medium text-accent underline underline-offset-2" data-testid="import-file-link">Open it</a>
							{#each f.outcome.warnings as w, wi (`${wi}:${w}`)}<span class="basis-full text-muted" data-testid="import-file-warning">{w}</span>{/each}
						{:else}
							<span class="text-red-700 dark:text-red-400" role="alert" data-testid="import-file-error">{f.outcome.error}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>

{#snippet result(o: Outcome | null, kind: 'markdown' | 'csv')}
	{#if o?.ok}
		<div class="mt-2.5 text-xs" role="status" data-testid="import-{kind}-result">
			<p class="text-emerald-700 dark:text-emerald-400">
				Imported “{o.title}” ({o.summary}).
				<a href={o.url} class="font-medium text-accent underline underline-offset-2" data-testid="import-{kind}-link">Open it</a>
			</p>
			{#each o.warnings as w, wi (`${wi}:${w}`)}<p class="mt-1 text-muted" data-testid="import-{kind}-warning">{w}</p>{/each}
		</div>
	{:else if o}
		<p class="mt-2.5 text-xs text-red-700 dark:text-red-400" role="alert" data-testid="import-{kind}-error">{o.error}</p>
	{/if}
{/snippet}
