import { COVER_PRESETS, type CoverPreset } from '#lib/page-settings.js';

// Cover presets are plain Tailwind classes (written out in full so the build keeps them): no upload, no inline style.
export const COVER_CLASS: Record<CoverPreset, string> = {
	sunset: 'bg-linear-to-r from-orange-400 via-rose-400 to-pink-500',
	ocean: 'bg-linear-to-r from-sky-400 to-indigo-500',
	forest: 'bg-linear-to-br from-emerald-400 to-teal-700',
	lavender: 'bg-linear-to-r from-violet-300 to-fuchsia-400',
	rose: 'bg-rose-300',
	slate: 'bg-slate-500'
};

export const COVER_LABEL: Record<CoverPreset, string> = {
	sunset: 'Sunset',
	ocean: 'Ocean',
	forest: 'Forest',
	lavender: 'Lavender',
	rose: 'Rose',
	slate: 'Slate'
};

export { COVER_PRESETS };
