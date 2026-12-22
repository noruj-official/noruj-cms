-- Published theme & accent settings for noruj.com, controlled from flow.noruj.com Settings.
-- Scoped per user_id in authenticated Flow queries; public site API reads the latest row.

CREATE TABLE IF NOT EXISTS site_theme (
	user_id TEXT PRIMARY KEY,
	accent TEXT NOT NULL DEFAULT 'terracotta' CHECK (accent IN ('terracotta', 'blue', 'emerald', 'violet', 'amber', 'rose')),
	default_mode TEXT NOT NULL DEFAULT 'system' CHECK (default_mode IN ('system', 'light', 'dark')),
	updated_at INTEGER NOT NULL
);
