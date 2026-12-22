-- Configurable public taxonomy labels (e.g. "Category" / "Categories" or "Domain" / "Domains"),
-- controlled from flow.noruj.com/categories and exposed to noruj.com via /api/public/*.
-- Scoped per user_id in authenticated Flow queries; public site API reads the latest row.

CREATE TABLE IF NOT EXISTS site_settings (
	user_id TEXT PRIMARY KEY,
	category_label TEXT NOT NULL DEFAULT 'Category',
	category_label_plural TEXT NOT NULL DEFAULT 'Categories',
	updated_at INTEGER NOT NULL
);
