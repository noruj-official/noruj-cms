// Plain text -> an editor document. Pure. Blocks of text separated by blank lines become paragraphs; the lines inside one
// block stay together, joined by line breaks, so a hard-wrapped note or a short list looks the same as in the file.

type TextNode = { type: 'text'; text: string };
type BreakNode = { type: 'hardBreak' };
export type TextDoc = { type: 'doc'; content: { type: 'paragraph'; content: (TextNode | BreakNode)[] }[] };

/** At most this many blocks are made (a 2 MB file of one-letter lines would otherwise make a million paragraphs). */
export const MAX_TEXT_BLOCKS = 20_000;

export function textToDoc(input: string): { doc: TextDoc; blocks: number; truncated: boolean } {
	const lines = input.replace(/\u0000/g, '').split(/\r\n|\r|\n/);
	const content: TextDoc['content'] = [];
	let current: (TextNode | BreakNode)[] = [];
	let truncated = false;
	const flush = () => {
		if (current.length === 0) return;
		if (content.length >= MAX_TEXT_BLOCKS) truncated = true;
		else content.push({ type: 'paragraph', content: current });
		current = [];
	};
	for (const raw of lines) {
		const line = raw.replace(/[ \t\u00a0]+$/, '');
		if (line.trim() === '') {
			flush();
			continue;
		}
		if (current.length > 0) current.push({ type: 'hardBreak' });
		current.push({ type: 'text', text: line });
	}
	flush();
	return { doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph', content: [] }] }, blocks: content.length, truncated };
}
