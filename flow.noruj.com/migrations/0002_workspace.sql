-- Workspace data. Everything is owned by a user; every query MUST filter on user_id.

-- A page is either a rich-text document or a database (table/board of rows).
CREATE TABLE pages (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  parent_id   TEXT REFERENCES pages (id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('doc', 'database')),
  title       TEXT NOT NULL DEFAULT '',
  icon        TEXT,
  cover_key   TEXT,                 -- R2 key of the cover image (files.key)
  content     TEXT,                 -- doc: editor JSON document
  schema      TEXT,                 -- database: JSON {properties:[...], views:[...]}
  position    REAL NOT NULL DEFAULT 0,
  favorite    INTEGER NOT NULL DEFAULT 0,
  trashed_at  INTEGER,              -- unix ms; NULL = live. Descendants are trashed together.
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX pages_tree ON pages (user_id, parent_id, position);
CREATE INDEX pages_trash ON pages (user_id, trashed_at);

-- Rows of a database page.
CREATE TABLE db_rows (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  page_id     TEXT NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
  props       TEXT NOT NULL DEFAULT '{}',   -- JSON {propertyId: value}
  content     TEXT,                         -- optional row body (editor JSON)
  position    REAL NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX db_rows_page ON db_rows (page_id, position);

-- Index of objects stored in R2 (ownership checks + cleanup). R2 key = "<user_id>/<uuid>".
CREATE TABLE files (
  key           TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  filename      TEXT NOT NULL,
  content_type  TEXT NOT NULL,
  size          INTEGER NOT NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX files_user ON files (user_id);
