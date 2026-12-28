-- Phase 4: CSP-safe custom design tokens on site_theme and rich builder blocks / per-entry SEO on lab_entries.

ALTER TABLE site_theme ADD COLUMN design_tokens_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE lab_entries ADD COLUMN layout_mode TEXT NOT NULL DEFAULT 'markdown'
	CHECK (layout_mode IN ('markdown', 'blocks', 'hybrid'));
ALTER TABLE lab_entries ADD COLUMN blocks_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE lab_entries ADD COLUMN seo_json TEXT NOT NULL DEFAULT '{}';
