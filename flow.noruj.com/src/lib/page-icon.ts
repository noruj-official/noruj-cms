// A page icon is stored as one string: an emoji ("🚀", at most 16 UTF-16 units) or an uploaded image, `file:<key>` where
// <key> is the R2 key of one of the user's own uploads (`<user id>/<uuid>`, the same shape covers use). Shared by the
// server (validation, the unused-image sweep) and the client (PageIcon, the picker).

export const ICON_FILE_PREFIX = 'file:';
/** The largest image that may be used as an icon (checked in the browser before uploading and on the server from the files table). */
export const MAX_ICON_BYTES = 2 * 1024 * 1024;
export const MAX_EMOJI_ICON_LENGTH = 16;
/** Upper bound for any icon string: `file:` + a key (64 + 1 + 36). */
export const MAX_ICON_LENGTH = 110;

// Same shape as src/lib/server/files.ts KEY_RE: `<user id>/<uuid>`.
const FILE_KEY = /^[A-Za-z0-9_-]{8,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ParsedIcon = { kind: 'emoji'; text: string } | { kind: 'file'; key: string };

/** `file:<key>` for an uploaded image's key. */
export const fileIcon = (key: string): string => `${ICON_FILE_PREFIX}${key}`;

/**
 * The meaning of a stored icon, or null for nothing usable (no icon, an empty string, a malformed `file:` value). A
 * `file:` value is only accepted when its key has exactly the shape of one of our upload keys, so it can never point
 * anywhere else than `/api/files/<key>`.
 */
export function parseIcon(icon: string | null | undefined): ParsedIcon | null {
	if (!icon) return null;
	if (icon.startsWith(ICON_FILE_PREFIX)) {
		const key = icon.slice(ICON_FILE_PREFIX.length);
		return FILE_KEY.test(key) ? { kind: 'file', key } : null;
	}
	return icon.length <= MAX_EMOJI_ICON_LENGTH ? { kind: 'emoji', text: icon } : null;
}

/** The R2 key an icon refers to, or null when it is an emoji / empty / malformed. */
export function iconFileKey(icon: string | null | undefined): string | null {
	const p = parseIcon(icon);
	return p?.kind === 'file' ? p.key : null;
}

/** True for a string the API may store as an icon (an emoji, or a well-formed `file:` value). */
export const isValidIcon = (icon: string): boolean => icon.length <= MAX_ICON_LENGTH && parseIcon(icon) !== null;
