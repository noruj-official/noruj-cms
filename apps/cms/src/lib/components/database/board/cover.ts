// The cover picture of a board card: the first image of the media property the view names (`view.cover`), else the row's own
// cover (a preset gradient or an uploaded image). Same rule as the gallery, so a database looks alike in both layouts.

import type { RowSummary, View } from '#lib/db/types.js';
import { iconFileKey } from '#lib/page-icon.js';
import { COVER_PRESETS, type CoverPreset } from '#lib/page-settings.js';
import { COVER_CLASS } from '../../page/covers.js';

export type CardCover = { kind: 'preset'; cls: string } | { kind: 'file'; key: string };

export function cardCover(row: Pick<RowSummary, 'props' | 'cover'>, view: Pick<View, 'cover'>): CardCover | null {
	if (view.cover && view.cover !== 'page') {
		const value = row.props[view.cover];
		if (Array.isArray(value) && typeof value[0] === 'string') {
			const key = iconFileKey(value[0]);
			if (key) return { kind: 'file', key };
		}
	}
	if (row.cover) {
		if ((COVER_PRESETS as readonly string[]).includes(row.cover)) return { kind: 'preset', cls: COVER_CLASS[row.cover as CoverPreset] };
		const key = iconFileKey(row.cover);
		if (key) return { kind: 'file', key };
	}
	return null;
}
