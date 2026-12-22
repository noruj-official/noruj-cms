// Pure helpers for the unused-image sweep. Documents are scanned as raw JSON text (no parsing, nothing is kept but the
// ids that were seen), so memory stays flat however large a document is.

/** The random part of an image key (`<user_id>/<uuid>`). */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * A GLOB pattern that every text containing a uuid matches (the middle three groups of a uuid, `-xxxx-xxxx-xxxx-`). The
 * database uses it to skip every page, row and version whose text cannot hold a uuid at all, so leaving them out changes
 * nothing in the result but saves reading (and sending to the worker) megabytes of unrelated documents. It is deliberately
 * short: D1 refuses LIKE/GLOB patterns longer than 50 bytes. It may match texts without a uuid; those are then scanned.
 */
export const UUID_GLOB = '*-????-????-????-*';

/** Adds every uuid mentioned anywhere in `text` (an image URL, a cover key, a pasted key ...) to `into`. */
export function collectImageIds(text: string | null | undefined, into: Set<string>): void {
	if (!text) return;
	for (const m of text.matchAll(UUID)) into.add(m[0].toLowerCase());
}

/** `<user_id>/<uuid>` -> its uuid, or null for anything else. */
export function imageIdOfKey(key: string): string | null {
	const slash = key.indexOf('/');
	if (slash <= 0) return null;
	const id = key.slice(slash + 1).toLowerCase();
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : null;
}

export type FileState = 'in-use' | 'recent' | 'unused';

/**
 * Decides what the sweep may do with one stored image. Anything referenced stays; anything younger than the grace period
 * stays even when nothing references it yet (it may be uploaded but not saved into a page); a key that is not this user's
 * or not shaped like ours is never touched.
 */
export function classifyFile(file: { key: string; created_at: number }, userId: string, used: Set<string>, now: number, graceMs: number): FileState | 'foreign' {
	if (!file.key.startsWith(`${userId}/`)) return 'foreign';
	const id = imageIdOfKey(file.key);
	if (id === null || used.has(id)) return 'in-use';
	return file.created_at > now - graceMs ? 'recent' : 'unused';
}
