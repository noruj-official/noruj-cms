// A document reduced to what a read-only preview needs: a small, bounded, typed tree that a template renders as escaped
// text (never as HTML). Anything the editor can produce is understood; anything else keeps its text. Never throws.

export type Run = { text: string; bold?: true; italic?: true; strike?: true; underline?: true; code?: true };
export type Block =
	| { t: 'p' | 'h1' | 'h2' | 'h3'; runs: Run[] }
	| { t: 'list'; ordered: boolean; start: number; items: Block[][] }
	| { t: 'tasks'; items: { checked: boolean; blocks: Block[] }[] }
	| { t: 'quote'; blocks: Block[] }
	| { t: 'callout'; icon: string; blocks: Block[] }
	| { t: 'toggle'; summary: Run[]; blocks: Block[] }
	| { t: 'table'; rows: { header: boolean; cells: Run[][] }[] }
	| { t: 'code'; text: string }
	| { t: 'hr' }
	| { t: 'image'; src: string | null; alt: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const kids = (n: unknown): unknown[] => (isObj(n) && Array.isArray(n.content) ? n.content : []);
const typeOf = (n: unknown): string => (isObj(n) && typeof n.type === 'string' ? n.type : '');
const attrs = (n: unknown): Obj => (isObj(n) && isObj(n.attrs) ? n.attrs : {});

const MAX_DEPTH = 10;
const MAX_BLOCKS = 400;
const MAX_CELLS = 400;
const FILE_SRC = /^\/api\/files\/[A-Za-z0-9_-]{8,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function runs(nodes: unknown[], into: Run[] = [], budget = { n: 2000 }): Run[] {
	for (const n of nodes) {
		if (budget.n-- <= 0 || !isObj(n)) continue;
		if (typeof n.text === 'string') {
			const run: Run = { text: n.text };
			for (const m of Array.isArray(n.marks) ? n.marks : []) {
				const t = typeOf(m);
				if (t === 'bold') run.bold = true;
				else if (t === 'italic') run.italic = true;
				else if (t === 'strike') run.strike = true;
				else if (t === 'underline') run.underline = true;
				else if (t === 'code') run.code = true;
			}
			into.push(run);
		} else if (typeOf(n) === 'hardBreak') into.push({ text: ' ' });
		else if (kids(n).length) runs(kids(n), into, budget); // unknown inline node: its text
		else for (const k of ['label', 'title', 'text']) if (typeof attrs(n)[k] === 'string') return (into.push({ text: String(attrs(n)[k]).slice(0, 200) }), into);
	}
	return into;
}

/** Text of everything below a node, as runs (for table cells and toggle summaries). */
function flatRuns(node: unknown, depth = 0): Run[] {
	const out: Run[] = [];
	for (const k of kids(node)) {
		if (typeOf(k) === 'paragraph' || typeOf(k) === 'heading') {
			if (out.length) out.push({ text: ' ' });
			runs(kids(k), out);
		} else if (depth < 4 && kids(k).length) flatRuns(k, depth + 1).forEach((r) => out.push(r));
	}
	return out.length ? out : runs(kids(node));
}

function blocks(nodes: unknown[], depth: number, count: { n: number }): Block[] {
	const out: Block[] = [];
	for (const n of nodes) {
		if (count.n >= MAX_BLOCKS || !isObj(n)) break;
		const t = typeOf(n);
		count.n++;
		switch (t) {
			case 'paragraph':
				out.push({ t: 'p', runs: runs(kids(n)) });
				break;
			case 'heading': {
				const l = Number(attrs(n).level);
				out.push({ t: l === 2 ? 'h2' : l === 3 ? 'h3' : 'h1', runs: runs(kids(n)) });
				break;
			}
			case 'bulletList':
			case 'orderedList':
				if (depth < MAX_DEPTH) out.push({ t: 'list', ordered: t === 'orderedList', start: Math.max(1, Math.trunc(Number(attrs(n).start)) || 1), items: kids(n).map((i) => blocks(kids(i), depth + 1, count)) });
				break;
			case 'taskList':
				if (depth < MAX_DEPTH) out.push({ t: 'tasks', items: kids(n).map((i) => ({ checked: attrs(i).checked === true, blocks: blocks(kids(i), depth + 1, count) })) });
				break;
			case 'blockquote':
				if (depth < MAX_DEPTH) out.push({ t: 'quote', blocks: blocks(kids(n), depth + 1, count) });
				break;
			case 'callout': {
				const icon = typeof attrs(n).icon === 'string' ? (attrs(n).icon as string).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 16) : '';
				if (depth < MAX_DEPTH) out.push({ t: 'callout', icon: icon || '💡', blocks: blocks(kids(n), depth + 1, count) });
				break;
			}
			case 'details': {
				const summary = kids(n).find((k) => typeOf(k) === 'detailsSummary');
				const body = kids(n).find((k) => typeOf(k) === 'detailsContent');
				if (depth < MAX_DEPTH) out.push({ t: 'toggle', summary: runs(kids(summary)), blocks: blocks(kids(body), depth + 1, count) });
				break;
			}
			case 'table': {
				let cells = 0;
				const rows: { header: boolean; cells: Run[][] }[] = [];
				for (const row of kids(n)) {
					if (typeOf(row) !== 'tableRow') continue;
					const cs = kids(row).filter((c) => typeOf(c) === 'tableCell' || typeOf(c) === 'tableHeader');
					cells += cs.length;
					if (cells > MAX_CELLS) break;
					rows.push({ header: cs.length > 0 && cs.every((c) => typeOf(c) === 'tableHeader'), cells: cs.map((c) => flatRuns(c)) });
				}
				if (rows.length) out.push({ t: 'table', rows });
				break;
			}
			case 'codeBlock': {
				let text = '';
				for (const k of kids(n)) if (isObj(k) && typeof k.text === 'string') text += k.text;
				out.push({ t: 'code', text: text.slice(0, 4000) });
				break;
			}
			case 'horizontalRule':
				out.push({ t: 'hr' });
				break;
			case 'image': {
				const a = attrs(n);
				out.push({ t: 'image', src: typeof a.src === 'string' && FILE_SRC.test(a.src) ? a.src : null, alt: typeof a.alt === 'string' ? a.alt.slice(0, 200) : '' });
				break;
			}
			default: {
				// unknown block: what it holds (blocks), else its text as a paragraph
				if (depth >= MAX_DEPTH) break;
				const inner = kids(n);
				if (inner.some((k) => ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'table', 'blockquote'].includes(typeOf(k)))) out.push(...blocks(inner, depth + 1, count));
				else {
					const r = runs(inner.length ? inner : [n]);
					if (r.length) out.push({ t: 'p', runs: r });
				}
			}
		}
	}
	return out;
}

/** The blocks of a document for preview; an empty document gives []. */
export function previewBlocks(doc: unknown): Block[] {
	const nodes = typeOf(doc) === 'doc' ? kids(doc) : [];
	return blocks(nodes, 0, { n: 0 });
}

/** True when a preview would show nothing: no blocks, or only empty paragraphs. */
export const isEmptyPreview = (b: Block[]): boolean => b.every((x) => x.t === 'p' && x.runs.every((r) => r.text.trim() === ''));
