import { describe, expect, it } from 'vitest';
import { isAllowedEmail } from './allowlist.js';

describe('isAllowedEmail', () => {
	const list = 'me@example.com, Other@Example.com ,';

	it('matches exact addresses case-insensitively and ignores whitespace and empty entries', () => {
		expect(isAllowedEmail(list, 'me@example.com')).toBe(true);
		expect(isAllowedEmail(list, 'ME@EXAMPLE.COM')).toBe(true);
		expect(isAllowedEmail(list, ' other@example.com ')).toBe(true);
	});

	it('rejects everything else', () => {
		expect(isAllowedEmail(list, 'someone@example.com')).toBe(false);
		expect(isAllowedEmail(list, 'me@example.com.evil.test')).toBe(false);
		expect(isAllowedEmail(list, 'xme@example.com')).toBe(false);
	});

	it('has no wildcards: a pattern in the list matches nobody', () => {
		expect(isAllowedEmail('*@example.com', 'me@example.com')).toBe(false);
		expect(isAllowedEmail('*', 'me@example.com')).toBe(false);
	});

	it('fails closed when the list or the email is missing or empty', () => {
		expect(isAllowedEmail(undefined, 'me@example.com')).toBe(false);
		expect(isAllowedEmail('', 'me@example.com')).toBe(false);
		expect(isAllowedEmail(' , ', '')).toBe(false);
		expect(isAllowedEmail(list, null)).toBe(false);
		expect(isAllowedEmail(list, undefined)).toBe(false);
	});
});
