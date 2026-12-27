// A minimal ZIP writer and reader with no dependencies: STORE only (no compression), no ZIP64, UTF-8 names. Pure
// (typed arrays only), so it runs in the Worker, the browser and the unit tests.
//
// Writing: for every file call `writer.begin(name, size, crc)` and send the header it returns, then the data; at the end
// send `writer.finish()` (central directory + end record). The CRC-32 and the size go into the local header, so every
// ZIP tool can read the result, and it needs the data of one file in memory at a time.

export const ZIP_MAX_ENTRIES = 65_535;

const TABLE = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

/** CRC-32 (IEEE) of `bytes`; pass the previous result as `previous` to continue over the next chunk of the same file. */
export function crc32(bytes: Uint8Array, previous = 0): number {
	let c = (previous ^ 0xffffffff) >>> 0;
	for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

/** MS-DOS date and time (the only kind a ZIP stores), in UTC. Years before 1980 are stored as 1980. */
export function dosDateTime(d: Date): { time: number; date: number } {
	const year = Math.max(1980, d.getUTCFullYear());
	return {
		time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
		date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()
	};
}

type Entry = { name: Uint8Array; crc: number; size: number; offset: number };

export class ZipWriter {
	/** Bytes handed out so far (headers and data announced by `begin`). */
	offset = 0;
	#entries: Entry[] = [];
	#stamp: { time: number; date: number };

	constructor(now: Date = new Date()) {
		this.#stamp = dosDateTime(now);
	}

	get count(): number {
		return this.#entries.length;
	}

	/** The local file header of a stored file of `size` bytes with checksum `crc`; the `size` bytes of data follow it. */
	begin(name: string, size: number, crc: number): Uint8Array {
		const n = encoder.encode(name);
		if (n.length === 0 || n.length > 65_535) throw new RangeError('invalid ZIP entry name');
		if (size < 0 || size > 0xfffffffe || this.offset > 0xfffffffe) throw new RangeError('ZIP64 is not supported');
		if (this.#entries.length >= ZIP_MAX_ENTRIES) throw new RangeError('too many ZIP entries');
		const h = new Uint8Array(30 + n.length);
		const v = new DataView(h.buffer);
		v.setUint32(0, 0x04034b50, true);
		v.setUint16(4, 20, true); // version needed
		v.setUint16(6, 0x0800, true); // flags: names are UTF-8
		v.setUint16(8, 0, true); // method: stored
		v.setUint16(10, this.#stamp.time, true);
		v.setUint16(12, this.#stamp.date, true);
		v.setUint32(14, crc, true);
		v.setUint32(18, size, true);
		v.setUint32(22, size, true);
		v.setUint16(26, n.length, true);
		v.setUint16(28, 0, true);
		h.set(n, 30);
		this.#entries.push({ name: n, crc, size, offset: this.offset });
		this.offset += h.length + size;
		return h;
	}

	/** The central directory and the end record. Call once, after the last file's data. */
	finish(): Uint8Array {
		const total = this.#entries.reduce((s, e) => s + 46 + e.name.length, 0);
		const out = new Uint8Array(total + 22);
		const v = new DataView(out.buffer);
		let at = 0;
		for (const e of this.#entries) {
			v.setUint32(at, 0x02014b50, true);
			v.setUint16(at + 4, 20, true); // made by
			v.setUint16(at + 6, 20, true); // version needed
			v.setUint16(at + 8, 0x0800, true);
			v.setUint16(at + 10, 0, true);
			v.setUint16(at + 12, this.#stamp.time, true);
			v.setUint16(at + 14, this.#stamp.date, true);
			v.setUint32(at + 16, e.crc, true);
			v.setUint32(at + 20, e.size, true);
			v.setUint32(at + 24, e.size, true);
			v.setUint16(at + 28, e.name.length, true);
			// extra length, comment length, disk number, internal and external attributes: all zero
			v.setUint32(at + 42, e.offset, true);
			out.set(e.name, at + 46);
			at += 46 + e.name.length;
		}
		v.setUint32(at, 0x06054b50, true);
		v.setUint16(at + 8, this.#entries.length, true);
		v.setUint16(at + 10, this.#entries.length, true);
		v.setUint32(at + 12, total, true);
		v.setUint32(at + 16, this.offset, true);
		return out;
	}
}

// ------------------------------------------------------------------------------------------------ reading (tests, tools)

export type ZipListing = { name: string; size: number; crc: number; method: number; flags: number; offset: number };

/** Reads the central directory of a ZIP (found through the end record). Throws on anything malformed. */
export function readZipDirectory(zip: Uint8Array): ZipListing[] {
	const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
	let eocd = -1;
	for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65_535); i--) {
		if (v.getUint32(i, true) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error('no end-of-central-directory record');
	const count = v.getUint16(eocd + 10, true);
	const size = v.getUint32(eocd + 12, true);
	let at = v.getUint32(eocd + 16, true);
	if (at + size !== eocd) throw new Error('the central directory does not end where the end record begins');
	const out: ZipListing[] = [];
	for (let i = 0; i < count; i++) {
		if (v.getUint32(at, true) !== 0x02014b50) throw new Error(`bad central directory entry ${i}`);
		const nameLength = v.getUint16(at + 28, true);
		const extra = v.getUint16(at + 30, true);
		const comment = v.getUint16(at + 32, true);
		out.push({
			name: new TextDecoder('utf-8', { fatal: true }).decode(zip.subarray(at + 46, at + 46 + nameLength)),
			flags: v.getUint16(at + 8, true),
			method: v.getUint16(at + 10, true),
			crc: v.getUint32(at + 16, true),
			size: v.getUint32(at + 24, true),
			offset: v.getUint32(at + 42, true)
		});
		at += 46 + nameLength + extra + comment;
	}
	if (at !== eocd) throw new Error('the central directory has extra bytes');
	return out;
}

/** The data of one stored entry, after checking its local header against the directory and its CRC-32. */
export function readZipEntry(zip: Uint8Array, entry: ZipListing): Uint8Array {
	const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
	if (v.getUint32(entry.offset, true) !== 0x04034b50) throw new Error(`${entry.name}: no local header at ${entry.offset}`);
	if (entry.method !== 0) throw new Error(`${entry.name}: not stored`);
	const start = entry.offset + 30 + v.getUint16(entry.offset + 26, true) + v.getUint16(entry.offset + 28, true);
	const data = zip.subarray(start, start + entry.size);
	if (data.length !== entry.size) throw new Error(`${entry.name}: truncated`);
	if (v.getUint32(entry.offset + 14, true) !== entry.crc || crc32(data) !== entry.crc) throw new Error(`${entry.name}: bad CRC`);
	return data;
}
