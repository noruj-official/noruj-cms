import type { ThemeAccent, ThemeMode } from './theme.js';

export type SiteTemplateId =
	| 'editorial-lab'
	| 'studio-float'
	| 'swiss-minimal'
	| 'tech-terminal'
	| 'magazine-serif'
	| 'bold-creator';

export type TemplateGenre =
	| 'Editorial'
	| 'SaaS & Product'
	| 'Portfolio'
	| 'Engineering'
	| 'Publishing'
	| 'Media & Video';

export interface SiteTemplate {
	id: SiteTemplateId;
	name: string;
	genre: TemplateGenre;
	description: string;
	defaultAccent: ThemeAccent;
	defaultMode: ThemeMode;
	tags: readonly string[];
	preview: {
		lightBg: string;
		lightSurface: string;
		darkBg: string;
		darkSurface: string;
		radius: string;
		headingStyle: 'sans' | 'serif' | 'mono';
		hasDots: boolean;
		floating: boolean;
	};
}

export const SITE_TEMPLATES: readonly SiteTemplate[] = [
	{
		id: 'editorial-lab',
		name: 'Editorial Lab',
		genre: 'Editorial',
		description: 'Warm paper canvas, italic Instrument Serif accents, balanced 16px cards, and calm hairline borders.',
		defaultAccent: 'terracotta',
		defaultMode: 'system',
		tags: ['Warm', 'Balanced', 'Default'],
		preview: {
			lightBg: '#faf9f5',
			lightSurface: '#ffffff',
			darkBg: '#111112',
			darkSurface: '#171719',
			radius: '12px',
			headingStyle: 'serif',
			hasDots: false,
			floating: false
		}
	},
	{
		id: 'studio-float',
		name: 'Studio Float',
		genre: 'SaaS & Product',
		description: 'Recessed backdrop with floating 20px rounded surfaces, pill navigation, dot-grid texture, and crisp elevation.',
		defaultAccent: 'violet',
		defaultMode: 'dark',
		tags: ['Floating', 'Dot Grid', 'Pill UI'],
		preview: {
			lightBg: '#eeede9',
			lightSurface: '#ffffff',
			darkBg: '#09090b',
			darkSurface: '#141417',
			radius: '16px',
			headingStyle: 'sans',
			hasDots: true,
			floating: true
		}
	},
	{
		id: 'swiss-minimal',
		name: 'Swiss Minimal',
		genre: 'Portfolio',
		description: 'Crisp pure-white canvas, razor-sharp 6px corners, flat architectural borders, and zero drop shadows.',
		defaultAccent: 'blue',
		defaultMode: 'light',
		tags: ['Sharp', 'Flat', 'Minimal'],
		preview: {
			lightBg: '#ffffff',
			lightSurface: '#f8f9fa',
			darkBg: '#0c0d10',
			darkSurface: '#14161b',
			radius: '4px',
			headingStyle: 'sans',
			hasDots: false,
			floating: false
		}
	},
	{
		id: 'tech-terminal',
		name: 'Tech Terminal',
		genre: 'Engineering',
		description: 'High-contrast obsidian surfaces, monospace display metadata, subtle blueprint grid, and sharp 8px cards.',
		defaultAccent: 'emerald',
		defaultMode: 'dark',
		tags: ['Monospace', 'Grid', 'Developer'],
		preview: {
			lightBg: '#f4f6f5',
			lightSurface: '#ffffff',
			darkBg: '#0a0d0b',
			darkSurface: '#101613',
			radius: '6px',
			headingStyle: 'mono',
			hasDots: true,
			floating: false
		}
	},
	{
		id: 'magazine-serif',
		name: 'Magazine Serif',
		genre: 'Publishing',
		description: 'Classic literary journal feel with warm parchment tones, prominent serif headlines, and airy spacing.',
		defaultAccent: 'amber',
		defaultMode: 'light',
		tags: ['Literary', 'Airy', 'Serif'],
		preview: {
			lightBg: '#f7f3eb',
			lightSurface: '#fffdf9',
			darkBg: '#14110e',
			darkSurface: '#1d1914',
			radius: '10px',
			headingStyle: 'serif',
			hasDots: false,
			floating: false
		}
	},
	{
		id: 'bold-creator',
		name: 'Bold Creator',
		genre: 'Media & Video',
		description: 'Expressive creator showcase with generous 22px rounded cards, pill buttons, and tactile hover lift.',
		defaultAccent: 'rose',
		defaultMode: 'system',
		tags: ['Expressive', 'Rounded', 'Showcase'],
		preview: {
			lightBg: '#faf7f8',
			lightSurface: '#ffffff',
			darkBg: '#120e11',
			darkSurface: '#1b1519',
			radius: '18px',
			headingStyle: 'sans',
			hasDots: false,
			floating: true
		}
	}
] as const;

export const TEMPLATE_GENRES: readonly TemplateGenre[] = [
	'Editorial',
	'SaaS & Product',
	'Portfolio',
	'Engineering',
	'Publishing',
	'Media & Video'
] as const;

export const DEFAULT_SITE_TEMPLATE: SiteTemplateId = 'editorial-lab';

export const VALID_SITE_TEMPLATES = new Set<string>(SITE_TEMPLATES.map((t) => t.id));

export function isSiteTemplate(value: unknown): value is SiteTemplateId {
	return typeof value === 'string' && VALID_SITE_TEMPLATES.has(value);
}

export function getSiteTemplate(id: SiteTemplateId | string | undefined | null): SiteTemplate {
	return SITE_TEMPLATES.find((t) => t.id === id) ?? SITE_TEMPLATES[0];
}
