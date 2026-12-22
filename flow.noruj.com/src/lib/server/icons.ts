import { iconFileKey } from '#lib/page-icon.js';
import { imageIdOfKey } from './sweep-scan.js';

// An uploaded page icon (`pages.icon` = `file:<key>`) is an image reference like a cover. The unused-image sweep
// (sweep.ts) has to count it as IN USE, or the image would be deleted 24 hours after it was uploaded. In `referencedImages`:
//
//   1. select the column and match it like the others:
//        SELECT id, cover_key, icon, content, schema FROM pages
//         WHERE user_id = ?1 AND id > ?2 AND (cover_key IS NOT NULL OR icon GLOB ?4 OR content GLOB ?4 OR schema GLOB ?4) ...
//      (`UUID_GLOB` also matches `file:<user>/<uuid>`)
//   2. in the loop:  collectIconImageId(p.icon, used);

/** Adds the image id of an uploaded icon (`file:<user id>/<uuid>`) to `into`; emoji, empty and malformed icons add nothing. */
export function collectIconImageId(icon: string | null | undefined, into: Set<string>): void {
	const key = iconFileKey(icon);
	const id = key === null ? null : imageIdOfKey(key);
	if (id !== null) into.add(id);
}
