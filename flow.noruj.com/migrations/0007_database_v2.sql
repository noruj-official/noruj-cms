-- Database v2: every row can have an icon and a cover of its own (same rules as a page icon / a page cover).
--   icon   an emoji (up to 16 characters) or "file:<key>" of one of the user's uploaded images; NULL = none
--   cover  a cover preset id (see src/lib/page-settings.ts COVER_PRESETS) or "file:<key>"; NULL = none
-- Both are validated by the API (src/lib/server/rows.ts); the columns have no default so existing rows read as NULL.
-- The row body (`content`) and the property values (`props`) are unchanged: schema v2 and the new cell shapes are
-- additive JSON and need no SQL.
ALTER TABLE db_rows ADD COLUMN icon TEXT;
ALTER TABLE db_rows ADD COLUMN cover TEXT;
