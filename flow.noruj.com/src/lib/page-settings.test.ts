import { describe, expect, it } from 'vitest';
import { COVER_PRESETS, DEFAULT_PAGE_SETTINGS, normalizeSettings, pageSettingsSchema } from './page-settings.js';

describe('page settings', () => {
	it('accepts any subset of known enum/boolean fields', () => {
		expect(pageSettingsSchema.safeParse({}).success).toBe(true);
		expect(pageSettingsSchema.safeParse({ fullWidth: true, smallText: false, font: 'mono', coverPreset: 'ocean' }).success).toBe(true);
		expect(pageSettingsSchema.safeParse({ coverPreset: null }).success).toBe(true);
		expect(pageSettingsSchema.safeParse({ locked: true }).success).toBe(true);
		expect(pageSettingsSchema.safeParse({ locked: false, font: 'serif' }).success).toBe(true);
	});
	it('rejects unknown keys and wrong types or values', () => {
		for (const bad of [{ other: 1 }, { font: 'comic' }, { fullWidth: 'yes' }, { smallText: 1 }, { coverPreset: 'neon' }, { coverPreset: '<script>' }, { font: null }, { locked: 'yes' }, { locked: 1 }, { locked: null }]) {
			expect(pageSettingsSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
		}
	});
	it('has exactly six cover presets', () => expect(COVER_PRESETS).toHaveLength(6));
	it('normalises stored JSON: defaults for missing or invalid values, unknown keys dropped', () => {
		expect(normalizeSettings(null)).toEqual(DEFAULT_PAGE_SETTINGS);
		expect(normalizeSettings('x')).toEqual(DEFAULT_PAGE_SETTINGS);
		expect(normalizeSettings({ fullWidth: true, font: 'serif', evil: '<b>', coverPreset: 'nope', smallText: 'yes' })).toEqual({
			fullWidth: true,
			smallText: false,
			font: 'serif',
			coverPreset: null,
			locked: false
		});
	});
	it('reads the lock flag only when it is a real boolean', () => {
		expect(normalizeSettings({ locked: true }).locked).toBe(true);
		expect(normalizeSettings({ locked: false }).locked).toBe(false);
		for (const bad of ['true', 1, null, {}]) expect(normalizeSettings({ locked: bad }).locked, JSON.stringify(bad)).toBe(false);
		expect(DEFAULT_PAGE_SETTINGS.locked).toBe(false);
	});
});
