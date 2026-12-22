import { describe, expect, it } from 'vitest';
import { formatBytes, relativeTime } from './relative-time.js';

const now = Date.UTC(2026, 11, 21, 12, 0, 0);
describe('relativeTime', () => {
	it('reads naturally across scales', () => {
		expect(relativeTime(now - 5_000, now)).toBe('just now');
		expect(relativeTime(now + 60_000, now)).toBe('just now'); // clock skew
		expect(relativeTime(now - 60_000, now)).toBe('1 minute ago');
		expect(relativeTime(now - 5 * 60_000, now)).toBe('5 minutes ago');
		expect(relativeTime(now - 3_600_000, now)).toBe('1 hour ago');
		expect(relativeTime(now - 5 * 3_600_000, now)).toBe('5 hours ago');
		expect(relativeTime(now - 26 * 3_600_000, now)).toBe('1 day ago');
		expect(relativeTime(now - 3 * 86_400_000, now)).toBe('3 days ago');
		expect(relativeTime(now - 90 * 86_400_000, now)).toMatch(/\d{4}/);
	});
});
describe('formatBytes', () => {
	it('formats', () => {
		expect(formatBytes(0)).toBe('0 B');
		expect(formatBytes(999)).toBe('999 B');
		expect(formatBytes(1536)).toBe('1.5 KB');
		expect(formatBytes(48_000)).toBe('48 KB');
		expect(formatBytes(1_400_000)).toBe('1.4 MB');
	});
});
