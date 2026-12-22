import { describe, expect, it } from 'vitest';
import { crc32, dosDateTime, readZipDirectory, readZipEntry, ZipWriter, ZIP_MAX_ENTRIES } from './zip.js';

const enc = new TextEncoder();
const build = (files: [string, Uint8Array][], now = new Date('2026-05-06T07:08:10Z')) => {
	const w = new ZipWriter(now);
	const parts: Uint8Array[] = [];
	for (const [name, data] of files) parts.push(w.begin(name, data.length, crc32(data)), data);
	parts.push(w.finish());
	const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
	let at = 0;
	for (const p of parts) (out.set(p, at), (at += p.length));
	return { zip: out, writer: w };
};

describe('crc32', () => {
	it('matches the well-known check values', () => {
		expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
		expect(crc32(new Uint8Array())).toBe(0);
		expect(crc32(enc.encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
	});
	it('can be continued over chunks', () => {
		const whole = enc.encode('hello, chunked world');
		expect(crc32(whole.subarray(5), crc32(whole.subarray(0, 5)))).toBe(crc32(whole));
	});
});

describe('dosDateTime', () => {
	it('packs date and time as ZIP does (2-second resolution)', () => {
		const { time, date } = dosDateTime(new Date('2026-05-06T07:08:10Z'));
		expect(date).toBe(((2026 - 1980) << 9) | (5 << 5) | 6);
		expect(time).toBe((7 << 11) | (8 << 5) | 5);
		expect(dosDateTime(new Date('1970-01-01T00:00:00Z')).date >> 9).toBe(0); // before 1980 -> 1980
	});
});

describe('ZipWriter', () => {
	it('writes a directory every reader can follow, with names, sizes and checksums', () => {
		const files: [string, Uint8Array][] = [
			['Notes.md', enc.encode('# Notes\n')],
			['Table.csv', enc.encode('a,b\r\n1,2\r\n')],
			['files/pic.png', new Uint8Array([137, 80, 78, 71, 0, 1, 2, 255])],
			['Empty.md', new Uint8Array()],
			['Ünïcode ✓.md', enc.encode('ü')]
		];
		const { zip, writer } = build(files);
		expect(writer.count).toBe(5);
		const list = readZipDirectory(zip);
		expect(list.map((e) => e.name)).toEqual(files.map(([n]) => n));
		list.forEach((e, i) => {
			expect(e.method).toBe(0);
			expect(e.flags & 0x0800).toBe(0x0800);
			expect([...readZipEntry(zip, e)]).toEqual([...files[i]![1]]);
		});
		expect(writer.offset).toBe(zip.length - (22 + list.reduce((s, e) => s + 46 + enc.encode(e.name).length, 0)));
	});

	it('an empty archive is just the end record', () => {
		const { zip } = build([]);
		expect(zip.length).toBe(22);
		expect(readZipDirectory(zip)).toEqual([]);
	});

	it('a corrupted byte is caught by the CRC check', () => {
		const { zip } = build([['a.txt', enc.encode('abcdef')]]);
		const e = readZipDirectory(zip)[0]!;
		zip[e.offset + 30 + 5] ^= 1;
		expect(() => readZipEntry(zip, e)).toThrow(/CRC/);
	});

	it('refuses what it cannot represent', () => {
		const w = new ZipWriter();
		expect(() => w.begin('', 1, 0)).toThrow();
		expect(() => w.begin('a'.repeat(70_000), 1, 0)).toThrow();
		expect(() => w.begin('big', 0x1_0000_0000, 0)).toThrow(/ZIP64/);
		expect(ZIP_MAX_ENTRIES).toBe(65_535);
	});

	it('the reader rejects a truncated or foreign file', () => {
		const { zip } = build([['a.txt', enc.encode('x')]]);
		expect(() => readZipDirectory(zip.subarray(0, zip.length - 3))).toThrow();
		expect(() => readZipDirectory(enc.encode('not a zip file at all, just some text bytes'))).toThrow();
	});
});
