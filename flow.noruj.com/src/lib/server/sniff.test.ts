import { describe, expect, it } from 'vitest';
import { sniffImage } from './sniff.js';

const bytes = (...b: number[]) => Uint8Array.from(b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe('sniffImage', () => {
	it('recognises the supported formats by magic bytes', () => {
		expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
		expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
		expect(sniffImage(bytes(...ascii('GIF89a')))).toBe('image/gif');
		expect(sniffImage(bytes(...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')))).toBe('image/webp');
		expect(sniffImage(bytes(0, 0, 0, 0x1c, ...ascii('ftypavif')))).toBe('image/avif');
	});

	it('refuses SVG, HTML, scripts, text and truncated input regardless of what the client claims', () => {
		expect(sniffImage(bytes(...ascii('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')))).toBeNull();
		expect(sniffImage(bytes(...ascii('<?xml version="1.0"?><svg/>')))).toBeNull();
		expect(sniffImage(bytes(...ascii('<script>alert(1)</script>')))).toBeNull();
		expect(sniffImage(bytes(...ascii('GIF')))).toBeNull();
		expect(sniffImage(bytes(0x89, 0x50, 0x4e))).toBeNull();
		expect(sniffImage(new Uint8Array())).toBeNull();
	});

	it('does not accept a RIFF container that is not WebP, or an ISO-BMFF file that is not AVIF', () => {
		expect(sniffImage(bytes(...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')))).toBeNull();
		expect(sniffImage(bytes(0, 0, 0, 0x18, ...ascii('ftypmp42')))).toBeNull();
	});
});
