import { Schema } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { MAX_MATCHES, findRanges, matchAtOrAfter, matchOffsets } from './find-replace.js';

const schema = new Schema({
	nodes: {
		doc: { content: 'block+' },
		paragraph: { group: 'block', content: 'inline*', toDOM: () => ['p', 0] },
		text: { group: 'inline' },
		mention: { group: 'inline', inline: true, atom: true, attrs: { id: { default: '' } }, toDOM: () => ['span'] }
	}
});
const p = (...c: (string | ReturnType<typeof schema.node>)[]) => schema.node('paragraph', null, c.map((x) => (typeof x === 'string' ? schema.text(x) : x)));
const doc = (...b: ReturnType<typeof p>[]) => schema.node('doc', null, b);
const textAt = (d: ReturnType<typeof doc>, r: { from: number; to: number }) => d.textBetween(r.from, r.to);

describe('matchOffsets', () => {
	it('finds every occurrence, ignoring case unless asked', () => {
		expect(matchOffsets('Cat cat CAT', 'cat', false)).toEqual([0, 4, 8]);
		expect(matchOffsets('Cat cat CAT', 'cat', true)).toEqual([4]);
	});
	it('does not overlap matches and ignores an empty query', () => {
		expect(matchOffsets('aaaa', 'aa', false)).toEqual([0, 2]);
		expect(matchOffsets('abc', '', false)).toEqual([]);
		expect(matchOffsets('', 'a', false)).toEqual([]);
		expect(matchOffsets('ab', 'abc', false)).toEqual([]);
	});
	it('treats a query as plain text, never as a pattern', () => {
		expect(matchOffsets('a.c abc a*c', 'a.c', false)).toEqual([0]);
		expect(matchOffsets('(x) x', '(x)', false)).toEqual([0]);
		expect(matchOffsets('a+b', 'a+b', false)).toEqual([0]);
	});
	it('keeps offsets right when lower-casing would change a length', () => {
		// "İ" lower-cases to two code units: matching falls back to exact so that no offset drifts.
		const text = 'İİ cat';
		expect(matchOffsets(text, 'cat', false)).toEqual([3]);
	});
	it('stops at the limit', () => {
		expect(matchOffsets('a'.repeat(5000), 'a', false)).toHaveLength(MAX_MATCHES);
		expect(matchOffsets('aaaaaa', 'a', false, 3)).toEqual([0, 1, 2]);
	});
});

describe('findRanges', () => {
	it('returns document positions that cover exactly the matched text', () => {
		const d = doc(p('Hello world'), p('say hello again'));
		const found = findRanges(d, 'HELLO', false);
		expect(found.map((r) => textAt(d, r))).toEqual(['Hello', 'hello']);
		expect(findRanges(d, 'HELLO', true)).toEqual([]);
	});
	it('does not match across two blocks, nor across an inline atom', () => {
		const d = doc(p('foo'), p('bar'), p('ab', schema.node('mention', { id: 'x' }), 'cd'));
		expect(findRanges(d, 'foobar', false)).toEqual([]);
		expect(findRanges(d, 'abcd', false)).toEqual([]);
		const around = findRanges(d, 'cd', false);
		expect(around.map((r) => textAt(d, r))).toEqual(['cd']);
	});
	it('keeps positions exact after an atom (it counts as one position)', () => {
		const d = doc(p('x', schema.node('mention', { id: 'x' }), 'target'));
		const [r] = findRanges(d, 'target', false);
		expect(textAt(d, r!)).toBe('target');
	});
	it('picks the first match at or after a position, wrapping around', () => {
		const matches = [{ from: 5, to: 6 }, { from: 10, to: 11 }];
		expect(matchAtOrAfter(matches, 0)).toBe(0);
		expect(matchAtOrAfter(matches, 6)).toBe(1);
		expect(matchAtOrAfter(matches, 11)).toBe(0);
		expect(matchAtOrAfter([], 3)).toBe(-1);
	});
});
