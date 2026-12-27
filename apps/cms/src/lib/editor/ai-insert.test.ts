import { describe, expect, it } from 'vitest';
import { aiReplyContent } from './ai-insert.js';

type Node = { type: string; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[]; attrs?: Record<string, unknown>; content?: Node[] };

/** Every node in the content, depth first. */
function walk(nodes: Node[]): Node[] {
	return nodes.flatMap((n) => [n, ...walk(n.content ?? [])]);
}
const textOf = (nodes: Node[]) => walk(nodes).map((n) => n.text ?? '').join('');

describe('aiReplyContent', () => {
	it('returns null for an empty reply', () => {
		expect(aiReplyContent('')).toBeNull();
		expect(aiReplyContent('  \n \r\n ')).toBeNull();
	});

	it('plain text becomes inline text that joins the current line', () => {
		const c = aiReplyContent('Here is a short summary.') as Node[];
		expect(c).toHaveLength(1);
		expect(c[0]).toMatchObject({ type: 'text', text: 'Here is a short summary.' });
	});

	it('Markdown becomes real blocks and marks', () => {
		const c = aiReplyContent('## Plan\n\n- **first** step\n- second step') as Node[];
		const all = walk(c);
		expect(all.some((n) => n.type === 'heading')).toBe(true);
		expect(all.some((n) => n.type === 'bulletList')).toBe(true);
		expect(all.some((n) => n.marks?.some((m) => m.type === 'bold'))).toBe(true);
	});

	it('raw HTML in a reply stays literal text: no image, script or element nodes', () => {
		const reply = 'Done <img src="https://evil.example/x.png" onerror="alert(1)"> <script>alert(1)</script> <b>x</b>';
		const c = aiReplyContent(reply) as Node[];
		const types = new Set(walk(c).map((n) => n.type));
		expect([...types].every((t) => ['text', 'paragraph', 'doc'].includes(t))).toBe(true);
		expect(textOf(c)).toContain('<img src="https://evil.example/x.png"');
		expect(textOf(c)).toContain('<script>');
	});

	it('only http(s) and mailto links survive; external images are dropped', () => {
		const reply = 'a [ok](https://example.com) b [bad](javascript:alert(1)) c [mail](mailto:me@example.test) d ![p](https://evil.example/p.png)';
		const c = aiReplyContent(reply) as Node[];
		const hrefs = walk(c)
			.flatMap((n) => n.marks ?? [])
			.filter((m) => m.type === 'link')
			.map((m) => String(m.attrs?.href));
		expect(hrefs).toContain('https://example.com');
		expect(hrefs).toContain('mailto:me@example.test');
		expect(hrefs.some((h) => h.toLowerCase().startsWith('javascript:'))).toBe(false);
		expect(walk(c).some((n) => n.type === 'image')).toBe(false);
	});

	it('a reply that starts with a heading keeps it as a heading', () => {
		const c = aiReplyContent('# Title\n\nBody text here.') as Node[];
		expect(c[0]).toMatchObject({ type: 'heading' });
	});
});
