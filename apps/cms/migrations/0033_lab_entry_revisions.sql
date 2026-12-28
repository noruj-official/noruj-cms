-- Keep the previous 10 published versions of each Lab entry in the same
-- transaction as each release. The existing live row is the current version.
CREATE TABLE lab_entry_revisions (
  entry_id TEXT NOT NULL REFERENCES lab_entries(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  source_page_id TEXT,
  source_row_id TEXT,
  route_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  problem TEXT NOT NULL,
  components_json TEXT NOT NULL,
  cost_inr INTEGER NOT NULL,
  youtube_url TEXT NOT NULL,
  repo_url TEXT NOT NULL,
  cover_url TEXT NOT NULL,
  body_md TEXT NOT NULL,
  results TEXT NOT NULL,
  layout_mode TEXT NOT NULL DEFAULT 'markdown',
  blocks_json TEXT NOT NULL DEFAULT '[]',
  seo_json TEXT NOT NULL DEFAULT '{}',
  featured INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (entry_id, revision)
);

CREATE TRIGGER archive_lab_entry BEFORE UPDATE OF updated_at ON lab_entries
WHEN OLD.status = 'published' AND OLD.updated_at <> NEW.updated_at
BEGIN
  INSERT INTO lab_entry_revisions (
    entry_id, revision, source_page_id, source_row_id, route_id, slug, category,
    title, summary, problem, components_json, cost_inr, youtube_url, repo_url,
    cover_url, body_md, results, layout_mode, blocks_json, seo_json, featured
  ) VALUES (
    OLD.id, OLD.updated_at, OLD.source_page_id, OLD.source_row_id, OLD.route_id, OLD.slug, OLD.category,
    OLD.title, OLD.summary, OLD.problem, OLD.components_json, OLD.cost_inr, OLD.youtube_url, OLD.repo_url,
    OLD.cover_url, OLD.body_md, OLD.results, coalesce(OLD.layout_mode, 'markdown'),
    coalesce(OLD.blocks_json, '[]'), coalesce(OLD.seo_json, '{}'), OLD.featured
  );
  DELETE FROM lab_entry_revisions
  WHERE entry_id = OLD.id AND revision IN (
    SELECT revision FROM lab_entry_revisions
    WHERE entry_id = OLD.id
    ORDER BY revision DESC LIMIT -1 OFFSET 10
  );
END;
