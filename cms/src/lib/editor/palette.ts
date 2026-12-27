// Fixed vocabularies for everything the editor stores as an attribute. Documents are plain JSON that anyone with
// API access could hand-edit, so every attribute that ends up in the DOM is validated against these lists when it is
// parsed and again when it is rendered; anything else is dropped. Colours are stored as names ("red"), never as CSS:
// the actual colours live in layout.css, with a variant per colour scheme.

export const TEXT_COLORS = ['gray', 'red', 'orange', 'green', 'blue', 'purple'] as const;
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const;
export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export const IMAGE_ALIGNS = ['left', 'center', 'right'] as const;
export const IMAGE_SIZES = ['small', 'medium', 'full'] as const;
export const CALLOUT_ICONS = ['💡', 'ℹ️', '⚠️', '✅', '❗', '📌'] as const;
export const DEFAULT_CALLOUT_ICON = '💡';

/** [stored value, label]; `null` is the plain, unhighlighted-code case. */
export const CODE_LANGUAGES = [
	[null, 'Plain text'],
	['js', 'JavaScript'],
	['ts', 'TypeScript'],
	['json', 'JSON'],
	['html', 'HTML'],
	['css', 'CSS'],
	['python', 'Python'],
	['bash', 'Bash'],
	['sql', 'SQL'],
	['rust', 'Rust']
] as const;

export type TextColor = (typeof TEXT_COLORS)[number];
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];
export type TextAlign = (typeof TEXT_ALIGNS)[number];
export type ImageAlign = (typeof IMAGE_ALIGNS)[number];
export type ImageSize = (typeof IMAGE_SIZES)[number];

/** Returns `value` when it is one of `allowed`, otherwise `null`. */
export function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | null {
	return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

const LANGUAGE_VALUES = CODE_LANGUAGES.map(([v]) => v).filter((v): v is NonNullable<typeof v> => v !== null);
/** A stored code-block language if it is one we offer, else `null` (plain text). */
export const codeLanguage = (value: unknown): string | null => oneOf(LANGUAGE_VALUES, value);

/** A callout icon: any short emoji-ish string without markup characters; falls back to the default. */
export function calloutIcon(value: unknown): string {
	if (typeof value !== 'string') return DEFAULT_CALLOUT_ICON;
	const v = value.trim();
	return v.length > 0 && v.length <= 16 && !/[<>&"'`\s]/.test(v) ? v : DEFAULT_CALLOUT_ICON;
}

/** Links may only be http(s) or mailto (anything else, notably `javascript:`, is refused). */
export const isAllowedLinkUrl = (url: string): boolean => /^(https?:\/\/|mailto:)/i.test(url);

/** What a user typed into the link box, trimmed; `null` if it is empty or not an allowed link. */
export function normaliseLinkInput(raw: string): string | null {
	const url = raw.trim();
	return url !== '' && isAllowedLinkUrl(url) ? url : null;
}
