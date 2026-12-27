import { describe, expect, it } from 'vitest';
import { formatIssueKey, parseIssueKey, projectKeySchema } from './projects.js';

describe('jira-lite project helpers', () => {
	it('normalizes valid project keys and rejects invalid ones', () => {
		expect(projectKeySchema.parse('nrj')).toBe('NRJ');
		expect(projectKeySchema.parse('lab2')).toBe('LAB2');
		expect(projectKeySchema.safeParse('a').success).toBe(false);
		expect(projectKeySchema.safeParse('123').success).toBe(false);
		expect(projectKeySchema.safeParse('TOO-LONG-KEY').success).toBe(false);
	});

	it('formats and parses issue keys cleanly', () => {
		expect(formatIssueKey('nrj', 42)).toBe('NRJ-42');
		expect(parseIssueKey('nrj-42')).toEqual({ projectKey: 'NRJ', number: 42 });
		expect(parseIssueKey('not-an-issue')).toBeNull();
	});
});
