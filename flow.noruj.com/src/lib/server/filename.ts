// File names for downloads. Titles are user text, so they are never trusted: path separators, control characters, line
// breaks and bidi overrides are removed before a name goes anywhere near a response header. Pure; unit-tested.

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A safe base name (no extension) made from a page title. */
export function safeFilename(title: string, fallback = 'Untitled', maxChars = 80): string {
	let out = '';
	for (const ch of (title ?? '').normalize('NFC')) {
		const c = ch.codePointAt(0)!;
		const bad =
			c < 32 || (c >= 127 && c <= 159) || // control characters, CR and LF included
			'\\/:*?"<>|%'.includes(ch) ||
			c === 0x2028 || c === 0x2029 || // line / paragraph separators
			(c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x200e || c === 0x200f || c === 0x061c || // bidi controls
			c === 0xfeff || c === 0xfffd;
		out += bad ? ' ' : ch;
	}
	// one space between words, no leading/trailing dots or spaces (hidden files, Windows trimming)
	out = out.replace(/\s+/g, ' ').trim();
	out = Array.from(out).slice(0, maxChars).join('').replace(/^[ .]+/, '').replace(/[ .]+$/, '');
	if (!out) out = fallback;
	return RESERVED.test(out) ? `_${out}` : out;
}

/** RFC 5987 percent-encoding (stricter than encodeURIComponent: also * ' ( ) ). */
function encodeValue(s: string): string {
	return encodeURIComponent(s).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** `attachment; filename*=UTF-8''<name>.<ext>` (`ext` is a fixed, trusted string). */
export function attachment(title: string, ext: string, fallback?: string): string {
	return `attachment; filename*=UTF-8''${encodeValue(`${safeFilename(title, fallback)}.${ext}`)}`;
}

/** Headers shared by every download: it is a file, never a page, and never cached. */
export function downloadHeaders(contentType: string, title: string, ext: string, fallback?: string): Headers {
	return new Headers({
		'Content-Type': contentType,
		'Content-Disposition': attachment(title, ext, fallback),
		'X-Content-Type-Options': 'nosniff',
		'Cache-Control': 'no-store',
		'Content-Security-Policy': "default-src 'none'; sandbox"
	});
}

/**
 * A file name for an archive entry: the sanitised title plus `.ext`, never one that is already in `used` (compared
 * case-insensitively, as most file systems do): "Notes.md", then "Notes (2).md", "Notes (3).md". Adds the name to `used`.
 */
export function uniqueName(title: string, ext: string, used: Set<string>, fallback = 'Untitled'): string {
	const base = safeFilename(title, fallback);
	let name = `${base}.${ext}`;
	for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).${ext}`;
	used.add(name.toLowerCase());
	return name;
}
