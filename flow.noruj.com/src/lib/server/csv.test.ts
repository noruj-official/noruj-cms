import { describe, expect, it } from 'vitest';
import {
	CsvError,
	coerceCell,
	csvEscape,
	csvHeader,
	csvLine,
	csvRow,
	detectDelimiter,
	exportCell,
	guardFormula,
	IMPORTABLE_PROPERTY_TYPES,
	inferColumnType,
	isIsoDate,
	parseCsv,
	previewCsv,
	toCsv,
	unguardFormula
} from './csv.js';

describe('parseCsv', () => {
	it('reads plain records with LF, CRLF and CR line ends and no final newline', () => {
		const want = [['a', 'b'], ['1', '2']];
		expect(parseCsv('a,b\n1,2\n')).toEqual(want);
		expect(parseCsv('a,b\r\n1,2\r\n')).toEqual(want);
		expect(parseCsv('a,b\r1,2\r')).toEqual(want);
		expect(parseCsv('a,b\n1,2')).toEqual(want);
	});

	it('strips a UTF-8 byte order mark', () => {
		expect(parseCsv('\uFEFFName,Age\nAda,36')).toEqual([['Name', 'Age'], ['Ada', '36']]);
	});

	it('reads quoted fields with commas, doubled quotes and line breaks (RFC 4180)', () => {
		expect(parseCsv('a,"b,c","say ""hi""","line1\r\nline2"\n')).toEqual([['a', 'b,c', 'say "hi"', 'line1\r\nline2']]);
		expect(parseCsv('"",x\n')).toEqual([['', 'x']]);
		expect(parseCsv('"a""",b')).toEqual([['a"', 'b']]);
	});

	it('keeps empty fields, including a trailing delimiter', () => {
		expect(parseCsv('a,,c\n,,\nx,')).toEqual([['a', '', 'c'], ['', '', ''], ['x', '']]);
	});

	it('skips blank lines but not lines of empty fields', () => {
		expect(parseCsv('a\n\n\nb\n')).toEqual([['a'], ['b']]);
		expect(parseCsv('\n\n')).toEqual([]);
		expect(parseCsv('')).toEqual([]);
	});

	it('is lenient about stray quotes in unquoted fields and text after a closing quote', () => {
		expect(parseCsv('5" pipe,ok')).toEqual([['5" pipe', 'ok']]);
		expect(parseCsv('"abc"def,x')).toEqual([['abcdef', 'x']]);
	});

	it('rejects a quoted value that is never closed', () => {
		expect(() => parseCsv('a,"oops\nb,c')).toThrow(CsvError);
	});

	it('detects semicolon and tab separated files, ignoring delimiters inside quotes', () => {
		expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
		expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
		expect(detectDelimiter('"a;b;c",d\n1;2')).toBe(',');
		expect(detectDelimiter('a,b;c\n')).toBe(',');
		expect(detectDelimiter('single\n')).toBe(',');
	});

	it('keeps formula text as it is (the guard is only applied on the way out)', () => {
		expect(parseCsv('=1+1,"@x"\n')).toEqual([['=1+1', '@x']]);
	});

	it('enforces row, column and cell limits with a 413', () => {
		const status = (fn: () => unknown) => {
			try {
				fn();
			} catch (e) {
				return e instanceof CsvError ? e.status : 'other';
			}
			return 'no error';
		};
		expect(status(() => parseCsv('a\nb\nc', { maxRecords: 2 }))).toBe(413);
		expect(parseCsv('a\nb', { maxRecords: 2 })).toHaveLength(2);
		expect(status(() => parseCsv('a,b,c', { maxCols: 2 }))).toBe(413);
		expect(parseCsv('a,b', { maxCols: 2 })).toHaveLength(1);
		expect(status(() => parseCsv('x'.repeat(11), { maxCellChars: 10 }))).toBe(413);
		expect(status(() => parseCsv('a,"unterminated'))).toBe(400);
	});

	it('is linear on hostile input', () => {
		const MB2 = 2_000_000;
		const inputs: Record<string, string> = {
			'only commas': ','.repeat(MB2),
			'only quotes': '"'.repeat(MB2),
			'alternating quote and comma': '",'.repeat(MB2 / 2),
			'one giant field': 'x'.repeat(MB2),
			'many short records': 'a,b\n'.repeat(MB2 / 4),
			'many CRs': '\r'.repeat(MB2),
			'quoted giant field': `"${'x'.repeat(MB2)}"`,
			'doubled quotes': `"${'""'.repeat(MB2 / 2 - 2)}"`
		};
		for (const [name, text] of Object.entries(inputs)) {
			const t0 = performance.now();
			try {
				parseCsv(text, { maxRecords: Number.MAX_SAFE_INTEGER, maxCols: Number.MAX_SAFE_INTEGER, maxCellChars: Number.MAX_SAFE_INTEGER });
			} catch (e) {
				expect(e).toBeInstanceOf(CsvError);
			}
			expect(performance.now() - t0, name).toBeLessThan(3000);
		}
		// with the real limits they are refused almost immediately
		for (const text of [','.repeat(MB2), 'a\n'.repeat(MB2 / 2)]) {
			const t0 = performance.now();
			expect(() => parseCsv(text)).toThrow(CsvError);
			expect(performance.now() - t0).toBeLessThan(1000);
		}
	}, 30_000);
});

describe('writing', () => {
	it('quotes only what needs it and doubles quotes', () => {
		expect(csvEscape('plain')).toBe('plain');
		expect(csvEscape('a,b')).toBe('"a,b"');
		expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
		expect(csvEscape('two\nlines')).toBe('"two\nlines"');
		expect(csvEscape('cr\rhere')).toBe('"cr\rhere"');
		expect(csvEscape('')).toBe('');
		expect(csvEscape(' padded ')).toBe(' padded ');
	});

	it('protects cells that a spreadsheet would run as a formula', () => {
		for (const bad of ['=SUM(A1:A9)', '+1', '-1', '@cmd', '\tx', '\rx', '=HYPERLINK("http://evil","x")', '-2+3']) {
			expect(guardFormula(bad), JSON.stringify(bad)).toBe(`'${bad}`);
		}
		for (const fine of ['a=1', 'plain', '', ' =x', "'quoted", '1-2', 'x@y']) expect(guardFormula(fine)).toBe(fine);
		expect(guardFormula("'=x")).toBe("''=x"); // so that unguarding cannot mistake it for a guard
	});

	it('unguards exactly what guardFormula guarded', () => {
		for (const s of ['=SUM(A1)', '+1', '-1', '@cmd', '\tx', '\rx', 'plain', "'quoted", "'-"]) expect(unguardFormula(guardFormula(s)), JSON.stringify(s)).toBe(s);
		expect(unguardFormula("'normal text")).toBe("'normal text");
	});

	it('writes a record with guarding and quoting, leaving real numbers alone', () => {
		expect(csvLine(['=1+1', 'a,b', { text: '-5', numeric: true }, { text: '-5' }, ''])).toBe(`'=1+1,"a,b",-5,'-5,`);
		expect(csvLine(['\tx'])).toBe("'\tx"); // a tab does not need quoting
		expect(csvLine(['\rx'])).toBe(`"'\rx"`);
	});

	it('writes whole tables with CRLF line ends', () => {
		expect(toCsv(['a', 'b'], [['1', '2'], ['3', '4']])).toBe('a,b\r\n1,2\r\n3,4\r\n');
		expect(toCsv(['a'], [])).toBe('a\r\n');
	});

	it('round-trips awkward text through write and parse', () => {
		const rows = [
			['plain', 'with,comma', 'with "quotes"', 'multi\nline', 'crlf\r\ninside', ''],
			['=cmd|calc', '+1', '-1', '@x', 'ünïcödé 日本語 🚀', ' lead and trail '],
			['"', '""', ',', '\n', "'", "'=x"]
		];
		const text = toCsv(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], rows);
		const back = parseCsv(text);
		expect(back[0]).toEqual(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
		expect(back.slice(1).map((r) => r.map(unguardFormula))).toEqual(rows);
	});
});

describe('database cells', () => {
	const options = [
		{ id: 'todo', name: 'To do' },
		{ id: 'done', name: 'Done; really' }
	];
	it('formats each property type', () => {
		expect(exportCell({ id: 'a', name: 'A', type: 'title' }, 'Hello, "world"')).toEqual({ text: 'Hello, "world"' });
		expect(exportCell({ id: 'a', name: 'A', type: 'text' }, undefined)).toEqual({ text: '' });
		expect(exportCell({ id: 'a', name: 'A', type: 'text' }, null)).toEqual({ text: '' });
		expect(exportCell({ id: 'n', name: 'N', type: 'number' }, -3.5)).toEqual({ text: '-3.5', numeric: true });
		expect(exportCell({ id: 'n', name: 'N', type: 'number' }, 'x')).toEqual({ text: '' });
		expect(exportCell({ id: 'c', name: 'C', type: 'checkbox' }, true)).toEqual({ text: 'true' });
		expect(exportCell({ id: 'c', name: 'C', type: 'checkbox' }, undefined)).toEqual({ text: 'false' });
		expect(exportCell({ id: 'c', name: 'C', type: 'checkbox' }, false)).toEqual({ text: 'false' });
		expect(exportCell({ id: 'd', name: 'D', type: 'date' }, '2026-12-31')).toEqual({ text: '2026-12-31' });
		expect(exportCell({ id: 's', name: 'S', type: 'select', options }, 'todo')).toEqual({ text: 'To do' });
		expect(exportCell({ id: 's', name: 'S', type: 'select', options }, 'removed-option')).toEqual({ text: 'removed-option' });
		expect(exportCell({ id: 'm', name: 'M', type: 'multi_select', options }, ['todo', 'done', 'gone'])).toEqual({ text: 'To do; Done; really; gone' });
		expect(exportCell({ id: 'm', name: 'M', type: 'multi_select', options }, [])).toEqual({ text: '' });
		expect(exportCell({ id: 'u', name: 'U', type: 'url' }, 'https://example.com')).toEqual({ text: 'https://example.com' });
	});

	it('writes a header and rows, escaping and guarding user text everywhere', () => {
		const props = [
			{ id: 'title', name: 'Name', type: 'title' },
			{ id: 'n', name: '=Count', type: 'number' },
			{ id: 'tags', name: 'Tags', type: 'multi_select', options },
			{ id: 'ok', name: 'Done?', type: 'checkbox' }
		];
		expect(csvHeader(props)).toBe("Name,'=Count,Tags,Done?");
		expect(csvRow(props, { title: '=HYPERLINK("x")', n: -2, tags: ['todo', 'done'], ok: true })).toBe(`"'=HYPERLINK(""x"")",-2,To do; Done; really,true`);
		expect(csvRow(props, {})).toBe(',,,false');
	});
});

describe('inferColumnType', () => {
	it('numbers: integers and decimals only', () => {
		expect(inferColumnType(['1', '2.5', '-3', '0', '0.25', ''])).toBe('number');
		for (const bad of [['007'], ['1e5'], ['1,000'], ['+1'], ['.5'], ['5.'], ['0x10'], ['1', 'two'], ['1234567890123456'], ['-'], ['NaN'], ['Infinity']]) expect(inferColumnType(bad), JSON.stringify(bad)).toBe('text');
	});
	it('checkboxes: true/false in any case, nothing else', () => {
		expect(inferColumnType(['true', 'FALSE', 'False', ''])).toBe('checkbox');
		for (const bad of [['yes', 'no'], ['true', 'maybe'], ['1', '0']]) expect(inferColumnType(bad)).not.toBe('checkbox');
	});
	it('dates: real ISO calendar dates only', () => {
		expect(inferColumnType(['2026-12-31', '2024-02-29'])).toBe('date');
		for (const bad of [['2026-02-30'], ['2026-13-01'], ['12/31/2026'], ['2026-1-5'], ['2026-12-31T10:00:00Z'], ['2026-12-31', 'soon']]) expect(inferColumnType(bad), JSON.stringify(bad)).toBe('text');
		expect(isIsoDate('2023-02-29')).toBe(false);
		expect(isIsoDate('2000-02-29')).toBe(true);
	});
	it('stays text for empty columns and mixed values', () => {
		expect(inferColumnType([])).toBe('text');
		expect(inferColumnType(['', '  '])).toBe('text');
		expect(inferColumnType(['1', 'true'])).toBe('text');
		expect(inferColumnType(['  42  '])).toBe('number');
	});
});

describe('cells that are not stored in the row values', () => {
	const at = Date.UTC(2026, 0, 2, 3, 4, 5);
	it('exports created / last edited time from the row timestamps as ISO text', () => {
		const meta = { created_at: at, updated_at: at + 60_000 };
		expect(exportCell({ id: 'c', name: 'C', type: 'created_time' }, undefined, meta)).toEqual({ text: '2026-01-02T03:04:05.000Z' });
		expect(exportCell({ id: 'l', name: 'L', type: 'last_edited_time' }, undefined, meta)).toEqual({ text: '2026-01-02T03:05:05.000Z' });
		expect(exportCell({ id: 'c', name: 'C', type: 'created_time' }, undefined)).toEqual({ text: '' });
		expect(exportCell({ id: 'c', name: 'C', type: 'created_time' }, undefined, { created_at: Number.NaN })).toEqual({ text: '' });
	});

	it('exports relations as the titles of the linked rows, leaving out rows it cannot find', () => {
		const a = '11111111-1111-4111-8111-111111111111';
		const b = '22222222-2222-4222-8222-222222222222';
		const gone = '33333333-3333-4333-8333-333333333333';
		const titles = new Map([[a, 'Alpha'], [b, '=Beta']]);
		const meta = { relationTitle: (id: string) => titles.get(id) };
		expect(exportCell({ id: 'r', name: 'R', type: 'relation' }, [a, gone, b], meta)).toEqual({ text: 'Alpha, =Beta' });
		expect(exportCell({ id: 'r', name: 'R', type: 'relation' }, [gone], meta)).toEqual({ text: '' });
		expect(exportCell({ id: 'r', name: 'R', type: 'relation' }, [a])).toEqual({ text: '' });
		// the guard still applies to the finished line: a linked title that looks like a formula is neutralised
		expect(csvRow([{ id: 'r', name: 'R', type: 'relation' }], { r: [b] }, meta)).toBe("'=Beta");
		expect(csvRow([{ id: 'c', name: 'C', type: 'created_time' }], {}, { created_at: at })).toBe('2026-01-02T03:04:05.000Z');
	});

	it('exports checklists with their marks, one item per line', () => {
		const items = [{ id: '1', text: 'one', done: true }, { id: '2', text: '=two', done: false }];
		expect(exportCell({ id: 'k', name: 'K', type: 'checklist' }, items)).toEqual({ text: '[x] one\n[ ] =two' });
		expect(csvRow([{ id: 'k', name: 'K', type: 'checklist' }], { k: items })).toBe('"[x] one\n[ ] =two"');
	});
});

describe('coerceCell', () => {
	it('numbers: plain integers and decimals; anything else does not fit', () => {
		expect(coerceCell('number', '42')).toBe(42);
		expect(coerceCell('number', ' -3.5 ')).toBe(-3.5);
		expect(coerceCell('number', '007')).toBe(7);
		for (const bad of ['1,000', '1e3', 'abc', '5%', '$5', '0x10', '']) expect(coerceCell('number', bad), bad).toBeUndefined();
	});
	it('checkboxes: only a true is stored, false stores nothing', () => {
		expect(coerceCell('checkbox', 'TRUE')).toBe(true);
		expect(coerceCell('checkbox', ' true ')).toBe(true);
		expect(coerceCell('checkbox', 'false')).toBeNull();
		expect(coerceCell('checkbox', 'yes')).toBeUndefined();
	});
	it('dates: ISO calendar days only', () => {
		expect(coerceCell('date', '2026-02-28')).toBe('2026-02-28');
		expect(coerceCell('date', ' 2026-02-28 ')).toBe('2026-02-28');
		for (const bad of ['2026-02-30', '28/02/2026', '2026-2-8', 'soon']) expect(coerceCell('date', bad), bad).toBeUndefined();
	});
	it('urls are kept as text up to 2000 characters, text is clipped to the limit', () => {
		expect(coerceCell('url', ' https://example.com ')).toBe('https://example.com');
		expect(coerceCell('url', `https://example.com/${'x'.repeat(2000)}`)).toBeUndefined();
		expect(coerceCell('text', 'abcdef', 3)).toBe('abc');
		expect(coerceCell('title', 'abc')).toBe('abc');
	});
	it('only types with a text form can be imported into', () => {
		for (const t of ['title', 'text', 'number', 'checkbox', 'date', 'url', 'select', 'multi_select']) expect(IMPORTABLE_PROPERTY_TYPES).toContain(t);
		for (const t of ['checklist', 'relation', 'media', 'created_time', 'last_edited_time']) expect(IMPORTABLE_PROPERTY_TYPES).not.toContain(t);
	});
});

describe('previewCsv', () => {
	it('reports rows, a cleaned name, the inferred type and up to three samples per column', () => {
		const records = parseCsv('Name,  Qty ,Done,When,Site,Zip,\nA,1,true,2026-01-01,https://a.test,01234,\nB,2,false,2026-01-02,mailto:x@y.test,02345,\nC,,,,,,\nD,4,TRUE,2026-01-04,http://d.test,0999,x\n');
		const { rows, columns } = previewCsv(records);
		expect(rows).toBe(4);
		expect(columns.map((c) => c.name)).toEqual(['Name', 'Qty', 'Done', 'When', 'Site', 'Zip', 'Column 7']);
		expect(columns.map((c) => c.inferred)).toEqual(['text', 'number', 'checkbox', 'date', 'url', 'text', 'text']);
		expect(columns[1]!.samples).toEqual(['1', '2', '4']);
		expect(columns[0]!.samples).toEqual(['A', 'B', 'C']);
		expect(columns[5]!.samples).toEqual(['01234', '02345', '0999']);
		expect(columns[6]!.samples).toEqual(['x']);
	});
	it('does not count lines of empty cells and undoes the export guard', () => {
		const { rows, columns } = previewCsv([["'=Total", 'n'], ["'=SUM(A1)", '1'], ['', ''], [' ', ' ']]);
		expect(rows).toBe(1);
		expect(columns[0]!.name).toBe('=Total');
		expect(columns[0]!.samples).toEqual(['=SUM(A1)']);
	});
	it('refuses an empty file and clips long samples', () => {
		expect(() => previewCsv([])).toThrow(CsvError);
		expect(previewCsv([['a'], ['x'.repeat(200)]]).columns[0]!.samples[0]).toHaveLength(60);
	});
});
