import type { SiteTemplateId } from './templates.js';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ThemeAccent = 'terracotta' | 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';

export type SiteWidthPreset = 'narrow' | 'standard' | 'wide' | 'xl' | 'full';

export interface SiteDesignTokens {
	accentColor?: string;
	bgColor?: string;
	surfaceColor?: string;
	textColor?: string;
	radius?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
	fontPreset?: 'default' | 'sans' | 'serif' | 'mono';
	maxWidth?: SiteWidthPreset;
}

export const SITE_WIDTH_OPTIONS: readonly { value: SiteWidthPreset; label: string; width: string; hint: string }[] = [
	{ value: 'narrow', label: 'Narrow', width: '960px', hint: 'Focused editorial width (960px)' },
	{ value: 'standard', label: 'Standard', width: '1220px', hint: 'Balanced default width (1220px)' },
	{ value: 'wide', label: 'Wide', width: '1440px', hint: 'Spacious layout width (1440px)' },
	{ value: 'xl', label: 'XL', width: '1600px', hint: 'Extra-wide showcase (1600px)' },
	{ value: 'full', label: 'Full', width: '100%', hint: 'Edge-to-edge fluid width' }
] as const;

export const SITE_WIDTH_VALUES: Record<SiteWidthPreset, string> = {
	narrow: '960px',
	standard: '1220px',
	wide: '1440px',
	xl: '1600px',
	full: '100%'
};

export interface SiteTheme {
	accent: ThemeAccent;
	defaultMode: ThemeMode;
	template?: SiteTemplateId;
	designTokens?: SiteDesignTokens;
	updatedAt: number | null;
}

export interface AccentOption {
	id: ThemeAccent;
	label: string;
	light: string;
	bright: string;
	dark: string;
	softLight: string;
	softDark: string;
}

export const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark'] as const;

export const ACCENT_OPTIONS: readonly AccentOption[] = [
	{
		id: 'terracotta',
		label: 'Terracotta',
		light: '#ac3b05',
		bright: '#ea580c',
		dark: '#ff9156',
		softLight: '#ffeadc',
		softDark: '#332018'
	},
	{
		id: 'blue',
		label: 'Ocean Blue',
		light: '#1d4ed8',
		bright: '#2563eb',
		dark: '#60a5fa',
		softLight: '#dbeafe',
		softDark: '#172554'
	},
	{
		id: 'emerald',
		label: 'Emerald',
		light: '#047857',
		bright: '#059669',
		dark: '#34d399',
		softLight: '#d1fae5',
		softDark: '#064e3b'
	},
	{
		id: 'violet',
		label: 'Violet',
		light: '#6d28d9',
		bright: '#7c3aed',
		dark: '#a78bfa',
		softLight: '#ede9fe',
		softDark: '#2e1065'
	},
	{
		id: 'amber',
		label: 'Amber',
		light: '#b45309',
		bright: '#d97706',
		dark: '#fbbf24',
		softLight: '#fef3c7',
		softDark: '#451a03'
	},
	{
		id: 'rose',
		label: 'Rose',
		light: '#be123c',
		bright: '#e11d48',
		dark: '#fb7185',
		softLight: '#ffe4e6',
		softDark: '#4c0519'
	}
] as const;

export const VALID_ACCENTS = new Set<string>(ACCENT_OPTIONS.map((a) => a.id));

export const DEFAULT_SITE_THEME: SiteTheme = {
	accent: 'terracotta',
	defaultMode: 'system',
	template: 'editorial-lab',
	updatedAt: null
};

export const THEME_COLOR_LIGHT = '#faf9f5';
export const THEME_COLOR_DARK = '#111112';

export function isThemeAccent(value: unknown): value is ThemeAccent {
	return typeof value === 'string' && VALID_ACCENTS.has(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
	return value === 'system' || value === 'light' || value === 'dark';
}

export function getAccentOption(id: ThemeAccent): AccentOption {
	return ACCENT_OPTIONS.find((a) => a.id === id) ?? ACCENT_OPTIONS[0];
}

export function themeColorForMode(mode: ThemeMode | 'light' | 'dark'): string {
	return mode === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const VALID_RADII = new Set(['none', 'sm', 'md', 'lg', 'xl']);
const VALID_FONT_PRESETS = new Set(['default', 'sans', 'serif', 'mono']);
const VALID_MAX_WIDTHS = new Set<string>(SITE_WIDTH_OPTIONS.map((o) => o.value));

const RADIUS_VALUES: Record<NonNullable<SiteDesignTokens['radius']>, string> = {
	none: '0px',
	sm: '4px',
	md: '8px',
	lg: '14px',
	xl: '20px'
};

const FONT_PRESET_VALUES: Record<Exclude<NonNullable<SiteDesignTokens['fontPreset']>, 'default'>, string> = {
	sans: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
	serif: '"Instrument Serif", Georgia, Cambria, serif',
	mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace'
};

/** Strictly sanitizes CSP-safe custom design tokens (hex colors, radius preset, font preset). */
export function sanitizeDesignTokens(raw: unknown): SiteDesignTokens {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const input = raw as Record<string, unknown>;
	const out: SiteDesignTokens = {};
	for (const key of ['accentColor', 'bgColor', 'surfaceColor', 'textColor'] as const) {
		const val = input[key];
		if (typeof val === 'string' && HEX_COLOR_RE.test(val.trim())) {
			out[key] = val.trim().toLowerCase();
		}
	}
	if (typeof input.radius === 'string' && VALID_RADII.has(input.radius)) {
		out.radius = input.radius as SiteDesignTokens['radius'];
	}
	if (typeof input.fontPreset === 'string' && VALID_FONT_PRESETS.has(input.fontPreset)) {
		out.fontPreset = input.fontPreset as SiteDesignTokens['fontPreset'];
	}
	if (typeof input.maxWidth === 'string' && VALID_MAX_WIDTHS.has(input.maxWidth)) {
		out.maxWidth = input.maxWidth as SiteWidthPreset;
	}
	return out;
}

/** Converts sanitized design tokens into safe inline CSS custom properties. */
export function designTokensToStyle(tokens: SiteDesignTokens | undefined): string {
	if (!tokens) return '';
	const decls: string[] = [];
	if (tokens.accentColor && HEX_COLOR_RE.test(tokens.accentColor)) {
		decls.push(`--accent:${tokens.accentColor}`);
	}
	if (tokens.bgColor && HEX_COLOR_RE.test(tokens.bgColor)) {
		decls.push(`--bg:${tokens.bgColor}`);
	}
	if (tokens.surfaceColor && HEX_COLOR_RE.test(tokens.surfaceColor)) {
		decls.push(`--surface:${tokens.surfaceColor}`);
	}
	if (tokens.textColor && HEX_COLOR_RE.test(tokens.textColor)) {
		decls.push(`--text:${tokens.textColor}`);
	}
	if (tokens.radius && tokens.radius in RADIUS_VALUES) {
		decls.push(`--radius:${RADIUS_VALUES[tokens.radius]}`);
	}
	if (tokens.fontPreset && tokens.fontPreset !== 'default' && tokens.fontPreset in FONT_PRESET_VALUES) {
		decls.push(`--font-sans:${FONT_PRESET_VALUES[tokens.fontPreset]}`);
	}
	if (tokens.maxWidth && tokens.maxWidth in SITE_WIDTH_VALUES) {
		decls.push(`--max-w:${SITE_WIDTH_VALUES[tokens.maxWidth]}`);
	}
	return decls.join(';');
}
