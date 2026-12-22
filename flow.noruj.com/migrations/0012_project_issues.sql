-- Phase 6: Jira-lite project spaces, auto issue keys (e.g. NRJ-1), sprints/cycles, and doc <-> issue backlinks.
-- All columns are nullable/defaulted so existing databases continue working with zero changes.

ALTER TABLE pages ADD COLUMN project_key TEXT;
ALTER TABLE pages ADD COLUMN next_issue_number INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS pages_user_project_key
	ON pages(user_id, project_key)
	WHERE project_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS sprints (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	goal TEXT NOT NULL DEFAULT '',
	status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'completed')),
	starts_at INTEGER,
	ends_at INTEGER,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sprints_page_status ON sprints(user_id, page_id, status);

ALTER TABLE db_rows ADD COLUMN issue_key TEXT;
ALTER TABLE db_rows ADD COLUMN sprint_id TEXT REFERENCES sprints(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS db_rows_user_issue_key ON db_rows(user_id, issue_key) WHERE issue_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS db_rows_sprint ON db_rows(user_id, sprint_id) WHERE sprint_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS doc_issue_links (
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
	row_id TEXT NOT NULL REFERENCES db_rows(id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (page_id, row_id)
);

CREATE INDEX IF NOT EXISTS doc_issue_links_row ON doc_issue_links(user_id, row_id);
