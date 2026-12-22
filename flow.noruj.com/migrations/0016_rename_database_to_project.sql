-- Rename page & template kind from 'database' to 'project' across the workspace schema.
-- Rebuilds `pages` and `templates` so CHECK constraints allow ('doc', 'project').

PRAGMA foreign_keys = OFF;

CREATE TABLE pages_new (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  parent_id         TEXT REFERENCES pages (id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN ('doc', 'project')),
  title             TEXT NOT NULL DEFAULT '',
  icon              TEXT,
  cover_key         TEXT,
  content           TEXT,
  schema            TEXT,
  position          REAL NOT NULL DEFAULT 0,
  favorite          INTEGER NOT NULL DEFAULT 0,
  trashed_at        INTEGER,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  search_title      TEXT NOT NULL DEFAULT '',
  search_body       TEXT NOT NULL DEFAULT '',
  project_key       TEXT,
  next_issue_number INTEGER NOT NULL DEFAULT 1
);

INSERT INTO pages_new (
  id, user_id, parent_id, kind, title, icon, cover_key, content, schema,
  position, favorite, trashed_at, created_at, updated_at,
  search_title, search_body, project_key, next_issue_number
)
SELECT
  id, user_id, parent_id,
  CASE WHEN kind = 'database' THEN 'project' ELSE kind END,
  title, icon, cover_key, content, schema,
  position, favorite, trashed_at, created_at, updated_at,
  search_title, search_body, project_key, next_issue_number
FROM pages;

DROP TABLE pages;
ALTER TABLE pages_new RENAME TO pages;

CREATE INDEX pages_tree ON pages (user_id, parent_id, position);
CREATE INDEX pages_trash ON pages (user_id, trashed_at);
CREATE UNIQUE INDEX pages_user_project_key
  ON pages(user_id, project_key)
  WHERE project_key IS NOT NULL;

CREATE TABLE templates_new (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL CHECK (kind IN ('doc', 'project')),
  payload     TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

INSERT INTO templates_new (id, user_id, name, description, kind, payload, created_at)
SELECT
  id, user_id, name, description,
  CASE WHEN kind = 'database' THEN 'project' ELSE kind END,
  payload, created_at
FROM templates;

DROP TABLE templates;
ALTER TABLE templates_new RENAME TO templates;

CREATE INDEX templates_user ON templates (user_id, created_at DESC);

PRAGMA foreign_keys = ON;
