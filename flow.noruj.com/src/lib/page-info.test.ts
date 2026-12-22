import { describe, expect, it } from 'vitest';
import { docCharacters, readingTimeLabel } from './page-info.js';

const text = (t: string) => ({ type: 'text', text: t });
const p = (...c: object[]) => ({ type: 'paragraph', content: c });
const doc = (...c: object[]) => ({ type: 'doc', content: c });

describe('page info', () => {
	it('counts characters of text, spaces included, with one space between blocks', () => {
		expect(docCharacters(doc(p()))).toBe(0);
		expect(docCharacters(doc(p(text('hello world'))))).toBe(11);
		expect(docCharacters(doc(p(text('ab')), p(text('cd'))))).toBe(5); // "ab cd"
		expect(docCharacters(doc(p(text('a  b'), text('  c'))))).toBe(5); // white space runs collapse: "a b c"
		expect(docCharacters(null)).toBe(0);
		expect(docCharacters('nonsense')).toBe(0);
	});
	it('counts emoji and accents as the characters of the string', () => {
		expect(docCharacters(doc(p(text('héllo'))))).toBe(5);
	});
	it('words the reading time', () => {
		expect(readingTimeLabel(0)).toBe('None');
		expect(readingTimeLabel(1)).toBe('1 minute');
		expect(readingTimeLabel(7)).toBe('7 minutes');
	});
});
