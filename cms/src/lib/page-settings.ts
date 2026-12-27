import { z } from 'zod';

// Per-page appearance. Shared by the server (validation, storage) and the page UI. Only enums and booleans are
// accepted, and unknown keys are rejected, so nothing user-controlled ever reaches a class name or a style.

export const FONTS = ['sans', 'serif', 'mono'] as const;
export const COVER_PRESETS = ['sunset', 'ocean', 'forest', 'lavender', 'rose', 'slate'] as const;

export type Font = (typeof FONTS)[number];
export type CoverPreset = (typeof COVER_PRESETS)[number];

export type PageSettings = {
	fullWidth: boolean;
	smallText: boolean;
	font: Font;
	coverPreset: CoverPreset | null;
	/** A locked page is read-only everywhere; the server refuses every write to it (HTTP 423) until it is unlocked. */
	locked: boolean;
};

export const DEFAULT_PAGE_SETTINGS: Readonly<PageSettings> = { fullWidth: false, smallText: false, font: 'sans', coverPreset: null, locked: false };

/** What PUT /api/pages/:id/settings accepts: any subset of the fields; anything else is rejected. */
export const pageSettingsSchema = z
	.object({
		fullWidth: z.boolean(),
		smallText: z.boolean(),
		font: z.enum(FONTS),
		coverPreset: z.enum(COVER_PRESETS).nullable(),
		locked: z.boolean()
	})
	.partial()
	.strict();

/** Stored JSON (or anything else) -> a complete, valid settings object. Unknown or invalid values fall back to defaults. */
export function normalizeSettings(raw: unknown): PageSettings {
	const out: PageSettings = { ...DEFAULT_PAGE_SETTINGS };
	if (!raw || typeof raw !== 'object') return out;
	const r = raw as Record<string, unknown>;
	if (typeof r.fullWidth === 'boolean') out.fullWidth = r.fullWidth;
	if (typeof r.smallText === 'boolean') out.smallText = r.smallText;
	if ((FONTS as readonly unknown[]).includes(r.font)) out.font = r.font as Font;
	if ((COVER_PRESETS as readonly unknown[]).includes(r.coverPreset)) out.coverPreset = r.coverPreset as CoverPreset;
	if (typeof r.locked === 'boolean') out.locked = r.locked;
	return out;
}
