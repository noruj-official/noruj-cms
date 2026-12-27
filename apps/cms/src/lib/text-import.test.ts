import { describe, expect, it } from 'vitest';
import { MAX_TEXT_BLOCKS, textToDoc } from './text-import.js';

const para = (...lines: string[]) => ({ type: 'paragraph', content: lines.flatMap((t, i) => (i ? [{ type: 'hardBreak' }, { type: 'text', text: t }] : [{ type: 'text', text: t }])) });

describe('textToDoc', () => {
	it('blank lines separate paragraphs; lines inside a block are joined by line breaks', () => {
		const r = textToDoc('First line\nsecond line\n\n\nNext block\r\nwith CRLF\r\n\rLast');
		expect(r.doc).toEqual({ type: 'doc', content: [para('First line', 'second line'), para('Next block', 'with CRLF'), para('Last')] });
		expect(r.blocks).toBe(3);
		expect(r.truncated).toBe(false);
	});

	it('keeps text exactly: no Markdown, no HTML, no trimming of the left side', () => {
		const r = textToDoc('# not a heading\n**not bold** <b>x</b> [a](b)\n\n    indented');
		expect(r.doc.content[0]).toEqual(para('# not a heading', '**not bold** <b>x</b> [a](b)'));
		expect(r.doc.content[1]).toEqual(para('    indented'));
	});

	it('drops trailing blanks and NUL bytes, and whitespace-only lines are blank lines', () => {
		expect(textToDoc('a   \n \t \nb\u0000c\n').doc.content).toEqual([para('a'), para('bc')]);
	});

	it('an empty or blank file is one empty paragraph', () => {
		for (const t of ['', '   \n\n \t\n']) {
			const r = textToDoc(t);
			expect(r.blocks).toBe(0);
			expect(r.doc.content).toEqual([{ type: 'paragraph', content: [] }]);
		}
	});

	it('is bounded: a very long list of one-line blocks is cut, and says so', () => {
		const r = textToDoc(Array.from({ length: MAX_TEXT_BLOCKS + 5 }, (_, i) => `l${i}`).join('\n\n'));
		expect(r.blocks).toBe(MAX_TEXT_BLOCKS);
		expect(r.truncated).toBe(true);
	});

	it('is fast on a 2 MB file', () => {
		const t0 = Date.now();
		textToDoc('x'.repeat(100) + '\n'.repeat(1) + 'y\n\n'.repeat(500_000));
		expect(Date.now() - t0).toBeLessThan(2000);
	});
});
