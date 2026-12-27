-- Add selectable frontend design template to site_theme.
ALTER TABLE site_theme ADD COLUMN template TEXT NOT NULL DEFAULT 'editorial-lab';
