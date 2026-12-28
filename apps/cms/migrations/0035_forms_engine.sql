-- Forms & Data Collection Engine (Option C: dedicated engine + optional Workspace Database sync).
-- Every row is strictly scoped by user_id for tenant isolation.

CREATE TABLE IF NOT EXISTS forms (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	slug TEXT NOT NULL,
	title TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
	fields_json TEXT NOT NULL DEFAULT '[]',
	settings_json TEXT NOT NULL DEFAULT '{}',
	actions_json TEXT NOT NULL DEFAULT '{}',
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	published_at INTEGER,
	UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_forms_user_status ON forms(user_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS form_submissions (
	id TEXT PRIMARY KEY,
	form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'spam', 'archived')),
	data_json TEXT NOT NULL DEFAULT '{}',
	notes TEXT NOT NULL DEFAULT '',
	meta_json TEXT NOT NULL DEFAULT '{}',
	ip_hash TEXT,
	synced_row_id TEXT,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_form_submissions_form_created
	ON form_submissions(user_id, form_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_form_submissions_form_status
	ON form_submissions(user_id, form_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS form_rate_limits (
	form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
	bucket_key TEXT NOT NULL,
	window_start INTEGER NOT NULL,
	count INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY (form_id, bucket_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_form_rate_limits_window ON form_rate_limits(window_start);
