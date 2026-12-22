// Small constructors for editor documents (ProseMirror/Tiptap JSON), used to write the built-in templates as plain typed
// data. Only node and mark names the editor really has are produced (see src/lib/components/Editor.svelte).

export type Mark = { type: string; attrs?: Record<string, unknown> };
export type DocNode = { type: string; attrs?: Record<string, unknown>; content?: DocNode[]; marks?: Mark[]; text?: string };
export type DocJson = { type: 'doc'; content: DocNode[] };

export type Inline = string | DocNode;
const inline = (parts: Inline[]): DocNode[] => parts.map((p) => (typeof p === 'string' ? text(p) : p)).filter((n) => n.type !== 'text' || (n.text ?? '') !== '');

/** A run of text, optionally marked: `text('hi', 'bold')`. */
export function text(value: string, ...marks: ('bold' | 'italic' | 'strike' | 'code' | 'underline')[]): DocNode {
	return { type: 'text', text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) };
}
export const bold = (value: string): DocNode => text(value, 'bold');
export const italic = (value: string): DocNode => text(value, 'italic');
export const code = (value: string): DocNode => text(value, 'code');

export const doc = (...content: DocNode[]): DocJson => ({ type: 'doc', content });
export const p = (...parts: Inline[]): DocNode => {
	const content = inline(parts);
	return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
};
export const h = (level: 1 | 2 | 3, value: string): DocNode => ({ type: 'heading', attrs: { level }, content: [text(value)] });
export const hr = (): DocNode => ({ type: 'horizontalRule' });
export const quote = (...blocks: (string | DocNode)[]): DocNode => ({ type: 'blockquote', content: blocks.map((b) => (typeof b === 'string' ? p(b) : b)) });

const item = (type: 'listItem' | 'taskItem', body: Inline | Inline[] | DocNode[], attrs?: Record<string, unknown>): DocNode => {
	const parts = Array.isArray(body) ? body : [body];
	// A list item holds blocks: ready-made blocks pass through, anything else becomes one paragraph.
	const blocks = parts.every((x) => typeof x !== 'string' && ['paragraph', 'bulletList', 'orderedList', 'taskList'].includes(x.type)) ? (parts as DocNode[]) : [p(...parts)];
	return { type, ...(attrs ? { attrs } : {}), content: blocks };
};
export const bullets = (...items: (Inline | Inline[] | DocNode[])[]): DocNode => ({ type: 'bulletList', content: items.map((i) => item('listItem', i)) });
export const numbered = (...items: (Inline | Inline[] | DocNode[])[]): DocNode => ({ type: 'orderedList', attrs: { start: 1 }, content: items.map((i) => item('listItem', i)) });
/** A checklist; a `[text, true]` pair is already ticked. */
export const tasks = (...items: (string | [string, boolean])[]): DocNode => ({
	type: 'taskList',
	content: items.map((i) => (typeof i === 'string' ? item('taskItem', i, { checked: false }) : item('taskItem', i[0], { checked: i[1] })))
});

export const callout = (icon: string, ...blocks: (string | DocNode)[]): DocNode => ({ type: 'callout', attrs: { icon }, content: blocks.map((b) => (typeof b === 'string' ? p(b) : b)) });
/** A collapsible block, closed by default. */
export const toggle = (summary: string, ...blocks: (string | DocNode)[]): DocNode => ({
	type: 'details',
	attrs: { open: false },
	content: [
		{ type: 'detailsSummary', content: [text(summary)] },
		{ type: 'detailsContent', content: blocks.map((b) => (typeof b === 'string' ? p(b) : b)) }
	]
});
export const codeBlock = (source: string, language: string | null = null): DocNode => ({ type: 'codeBlock', attrs: { language }, content: [text(source)] });

/** A table whose first row is the header. Cells are plain text (an empty string gives an empty cell). */
export const table = (header: string[], ...rows: string[][]): DocNode => {
	const cell = (type: 'tableHeader' | 'tableCell', value: string): DocNode => ({ type, content: [p(value)] });
	return {
		type: 'table',
		content: [
			{ type: 'tableRow', content: header.map((v) => cell('tableHeader', v)) },
			...rows.map((r): DocNode => ({ type: 'tableRow', content: header.map((_, i) => cell('tableCell', r[i] ?? '')) }))
		]
	};
};
