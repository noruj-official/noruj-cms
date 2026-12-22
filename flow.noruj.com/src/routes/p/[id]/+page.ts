import { browser } from '$app/env';
import { loadEditor } from '#lib/components/page/editor-loader.js';
import type { PageLoad } from './$types';

// The editor (Tiptap + ProseMirror, ~160 KB gzip) is its own chunk: it is not part of the app shell or of any other
// route, and database pages never fetch it. For a document we fetch it here, in parallel with nothing else and before
// the page is shown, so that the editor exists the moment the page does (typing straight after opening a note, or
// pressing Enter in the title, never races a half-loaded editor). A failure is not fatal: PageView retries.
export const load: PageLoad = async ({ data }) => {
	if (browser && data.page.kind === 'doc' && data.page.trashed_at === null) await loadEditor().catch(() => {});
	return data;
};
