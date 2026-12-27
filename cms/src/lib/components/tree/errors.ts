import { ApiError } from '#lib/api.js';

// The server may reduce its 4xx messages to "Request rejected" / "Not found" (see handleError in hooks.server.ts), so
// the messages shown for failed tree actions come from the status code unless the server sent something specific.
const GENERIC = new Set(['Request rejected', 'Not found', 'Bad Request', 'Conflict']);

export function describeError(e: unknown): string {
	if (!(e instanceof ApiError)) return e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.';
	if (e.message && !GENERIC.has(e.message)) return e.message;
	switch (e.status) {
		case 400:
			return 'That change is not allowed here.';
		case 404:
			return 'That page no longer exists.';
		case 409:
			return 'The page was changed or trashed elsewhere. Try again.';
		case 413:
		case 422:
			return 'There is too much to copy in one go. Duplicate it without its sub-pages, or in smaller parts.';
		case 423:
			return 'This page is locked. Unlock it to make changes.';
		default:
			return 'Something went wrong. Try again.';
	}
}
