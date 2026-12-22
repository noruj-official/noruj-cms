import { goto } from '$app/navigation';
import { api } from '#lib/api.js';
import type { Page } from '#lib/schemas.js';
import { workspace } from '#lib/workspace.svelte.js';

// The opt-in "Getting started" page: an ordinary document that tours the app. It is only ever created when the person
// presses the button on the home screen, never automatically.

export const GETTING_STARTED_TITLE = 'Getting started';
export const GETTING_STARTED_ICON = '👋';

type Mark = { type: 'bold' | 'italic' | 'code' };
type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string; marks?: Mark[] };

const text = (value: string, ...marks: Mark['type'][]): Node => ({ type: 'text', text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const para = (...parts: (string | Node)[]): Node => ({ type: 'paragraph', content: parts.map((p) => (typeof p === 'string' ? text(p) : p)) });
const heading = (level: 2 | 3, value: string): Node => ({ type: 'heading', attrs: { level }, content: [text(value)] });
const bullets = (...items: (string | Node)[][]): Node => ({ type: 'bulletList', content: items.map((parts) => ({ type: 'listItem', content: [para(...parts)] })) });
const checklist = (...items: [boolean, string][]): Node => ({
	type: 'taskList',
	content: items.map(([checked, label]) => ({ type: 'taskItem', attrs: { checked }, content: [para(label)] }))
});
const cell = (type: 'tableHeader' | 'tableCell', value: string): Node => ({ type, content: [para(value)] });
const table = (header: string[], ...rows: string[][]): Node => ({
	type: 'table',
	content: [
		{ type: 'tableRow', content: header.map((h) => cell('tableHeader', h)) },
		...rows.map((r) => ({ type: 'tableRow', content: r.map((c) => cell('tableCell', c)) }))
	]
});

/** The page body as editor JSON: headings, a checklist, a callout, a bullet list and a small table. */
export function gettingStartedDoc(): { type: 'doc'; content: Node[] } {
	return {
		type: 'doc',
		content: [
			para('This page is a short tour of the workspace. Read it, try the checklist, then delete the page whenever you like.'),
			heading(2, 'Write'),
			para('Just start typing. Begin a line with ', text('/', 'code'), ' to open the block menu: headings, lists, checklists, tables, callouts, images and more. Select some text to make it ', text('bold', 'bold'), ' (Ctrl+B) or ', text('italic', 'italic'), ' (Ctrl+I). Everything saves by itself.'),
			{
				type: 'callout',
				attrs: { icon: '💡' },
				content: [para('Everything you type is saved automatically, and deleted pages wait in the Trash until you empty it, so nothing is lost by accident.')]
			},
			heading(2, 'Try it'),
			checklist(
				[true, 'Open this page'],
				[false, 'Rename it: press F2 and type a new title'],
				[false, 'Add a sub-page from the “…” menu of a page in the sidebar'],
				[false, 'Star a page, then drag it to a new place in Favorites'],
				[false, 'Press Ctrl+K and search for a word from this page'],
				[false, 'Press ? to see every keyboard shortcut']
			),
			heading(2, 'Organise'),
			bullets(
				['Drag pages in the sidebar to put them in order, or onto another page to nest them.'],
				['Create a database for tasks and projects, and switch between a table and a board.'],
				['The ', text('Recent', 'bold'), ' list in the sidebar holds the pages you opened last.']
			),
			heading(2, 'Shortcuts to remember'),
			table(['Keys', 'What they do'], ['Alt+N', 'Create a new page'], ['Ctrl+K', 'Search everything'], ['Ctrl+\\', 'Show or hide the sidebar']),
			para('That is all you need. Happy writing!')
		]
	};
}

/** Creates the page (POST, then PATCH its content), refreshes the sidebar and opens it. */
export async function createGettingStarted(): Promise<Page> {
	const created = await api<Page>('/api/pages', { method: 'POST', json: { kind: 'doc', title: GETTING_STARTED_TITLE, icon: GETTING_STARTED_ICON } });
	await api(`/api/pages/${created.id}`, { method: 'PATCH', json: { content: gettingStartedDoc() } });
	await workspace.refresh();
	await goto(`/p/${created.id}`);
	return created;
}
