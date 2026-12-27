import { describe, expect, it } from 'vitest';
import { isForbiddenForm } from './form-origin.js';

const origin = 'https://cms.example.test';
const encoded = 'application/x-www-form-urlencoded; charset=utf-8';
function form(path: string, type = encoded, from?: string, method = 'POST') {
	const headers = new Headers();
	if (from) headers.set('origin', from);
	if (type) headers.set('content-type', type);
	return isForbiddenForm(new Request(origin + path, { method, headers }));
}

describe('CMS form origin policy', () => {
	it.each(['/api/mcp/oauth/token', '/api/mcp/oauth/revoke'])('accepts only exact OAuth form POSTs at %s', (path) => {
		expect(form(path)).toBe(false);
		expect(form(path, encoded, 'https://client.example.test')).toBe(false);
		expect(form(path, 'multipart/form-data')).toBe(true);
		expect(form(path, encoded, undefined, 'PUT')).toBe(true);
		expect(form(path + '/other')).toBe(true);
	});

	it.each(['', 'text/plain', 'Text/Ping', 'multipart/form-data; boundary=X', 'application/x-sveltekit-formdata', encoded])(
		'keeps origin checks for %s', (type) => {
			for (const path of ['/mcp/authorize', '/api/mcp/oauth/register', '/api/auth/sign-in/email', '/api/mcp/clients', '/mcp']) {
				expect(form(path, type)).toBe(true);
				expect(form(path, type, 'null')).toBe(true);
				expect(form(path, type, 'https://other.example.test')).toBe(true);
				expect(form(path, type, origin)).toBe(false);
			}
		}
	);
});
