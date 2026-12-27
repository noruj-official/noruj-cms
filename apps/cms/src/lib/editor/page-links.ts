// Page links inside a document: the inline `pageMention` and the block `subPage`. Pure (no DOM, no Tiptap), so the Worker
// (backlinks), the editor and unit tests share one definition of "this document links to that page".
//
// A link stores the page's id ONLY (`attrs.id`, a lowercase uuid). The title and icon are looked up live when the link is
// shown, so renaming a page never leaves stale text behind, and nothing user-visible (a title) is ever copied into a
// document by a link.

// `databaseView` is an embedded database (see database-embed.ts): it too names a page by id only, so "Linked from" lists the
// documents that embed a database exactly like the ones that mention a page.
export const PAGE_LINK_TYPES = ['pageMention', 'subPage', 'databaseView'] as const;
export type PageLinkType = (typeof PAGE_LINK_TYPES)[number];

/** A page id as the server generates it (crypto.randomUUID(): lowercase). */
export const PAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The id when `v` is a valid page id, else null. Anything that is not exactly a lowercase uuid is refused. */
export const validPageId = (v: unknown): string | null => (typeof v === 'string' && PAGE_ID.test(v) ? v : null);

const isLinkType = (t: unknown): t is PageLinkType => t === 'pageMention' || t === 'subPage' || t === 'databaseView';

/** Upper bound on nodes visited per document: a document is capped at 1.5 MB, so this is never reached legitimately. */
const MAX_NODES = 500_000;

type Visit = (type: PageLinkType, id: string) => boolean | void;

/** Walks a document iteratively (a hostile, deeply nested document cannot overflow the stack). `visit` returns true to stop. */
function walk(doc: unknown, visit: Visit): void {
	const stack: unknown[] = [doc];
	let seen = 0;
	while (stack.length > 0 && seen++ < MAX_NODES) {
		const node = stack.pop();
		if (!node || typeof node !== 'object') continue;
		const { type, attrs, content } = node as { type?: unknown; attrs?: unknown; content?: unknown };
		if (isLinkType(type)) {
			const id = attrs && typeof attrs === 'object' ? validPageId((attrs as { id?: unknown }).id) : null;
			if (id && visit(type, id) === true) return;
		}
		if (Array.isArray(content)) for (let i = content.length - 1; i >= 0; i--) stack.push(content[i]);
	}
}

/** True when the document holds a mention or sub-page block that points at exactly this page. Text that merely contains the id does not count. */
export function docLinksTo(doc: unknown, id: string): boolean {
	if (!validPageId(id)) return false;
	let found = false;
	walk(doc, (_type, linked) => (found = linked === id));
	return found;
}

/** Every page the document links to, in document order, without duplicates. */
export function linkedPageIds(doc: unknown): string[] {
	const ids = new Set<string>();
	walk(doc, (_type, id) => void ids.add(id));
	return [...ids];
}
