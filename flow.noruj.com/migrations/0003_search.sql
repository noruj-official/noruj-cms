-- Search index columns. Plain columns (not an FTS5 virtual table) on purpose: D1 cannot `export` a database that
-- contains virtual tables, which would break the documented backup path. The app writes these on every save:
--   search_title / search_body / search_text hold the title / document text / row text, Unicode-lowercased.
-- Queries match each word with instr(); see src/lib/server/search.ts.

ALTER TABLE pages ADD COLUMN search_title TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN search_body TEXT NOT NULL DEFAULT '';
ALTER TABLE db_rows ADD COLUMN search_text TEXT NOT NULL DEFAULT '';

-- Best-effort backfill for databases that already hold data (ASCII-only lowercasing; every later edit rewrites these
-- columns with the exact value). A fresh database has no rows, so this does nothing there.
UPDATE pages
   SET search_title = lower(title),
       search_body  = substr(lower(coalesce((SELECT group_concat(value, ' ') FROM json_tree(pages.content) WHERE key = 'text' AND type = 'text'), '')), 1, 100000);

UPDATE db_rows
   SET search_text = substr(lower(coalesce((SELECT group_concat(value, ' ') FROM json_tree(db_rows.props) WHERE type = 'text'), '')), 1, 20000);
