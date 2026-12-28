-- Rename legacy Lab tables, indexes, triggers, and default route to Studio.

DROP TRIGGER IF EXISTS clear_promoted_lab_drafts;
DROP TRIGGER IF EXISTS archive_lab_entry;

ALTER TABLE lab_entries RENAME TO studio_entries;
ALTER TABLE lab_entry_drafts RENAME TO studio_entry_drafts;
ALTER TABLE lab_entry_revisions RENAME TO studio_entry_revisions;

DROP INDEX IF EXISTS lab_entries_status_published;
DROP INDEX IF EXISTS lab_entries_cat_status_published;
DROP INDEX IF EXISTS lab_entries_featured_status;
DROP INDEX IF EXISTS lab_entries_source_page_unique;
DROP INDEX IF EXISTS lab_entries_route_status;
DROP INDEX IF EXISTS lab_entries_source_row_unique;
DROP INDEX IF EXISTS lab_draft_entry;

CREATE INDEX IF NOT EXISTS studio_entries_status_published ON studio_entries(status, published_at);
CREATE INDEX IF NOT EXISTS studio_entries_cat_status_published ON studio_entries(category, status, published_at);
CREATE INDEX IF NOT EXISTS studio_entries_featured_status ON studio_entries(featured, status);
CREATE UNIQUE INDEX IF NOT EXISTS studio_entries_source_page_unique ON studio_entries(source_page_id) WHERE source_page_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS studio_entries_route_status ON studio_entries(route_id, status, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS studio_entries_source_row_unique ON studio_entries(source_row_id) WHERE source_row_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS studio_draft_entry ON studio_entry_drafts(entry_id);

CREATE TRIGGER clear_promoted_studio_drafts AFTER UPDATE OF updated_at ON studio_entries
WHEN OLD.updated_at <> NEW.updated_at
BEGIN
  DELETE FROM studio_entry_drafts WHERE entry_id = NEW.id AND base_updated_at = OLD.updated_at;
END;

CREATE TRIGGER archive_studio_entry BEFORE UPDATE OF updated_at ON studio_entries
WHEN OLD.status = 'published' AND OLD.updated_at <> NEW.updated_at
BEGIN
  INSERT INTO studio_entry_revisions (
    entry_id, revision, source_page_id, source_row_id, route_id, slug, category,
    title, summary, problem, components_json, cost_inr, youtube_url, repo_url,
    cover_url, body_md, results, layout_mode, blocks_json, seo_json, featured
  ) VALUES (
    OLD.id, OLD.updated_at, OLD.source_page_id, OLD.source_row_id, OLD.route_id, OLD.slug, OLD.category,
    OLD.title, OLD.summary, OLD.problem, OLD.components_json, OLD.cost_inr, OLD.youtube_url, OLD.repo_url,
    OLD.cover_url, OLD.body_md, OLD.results, coalesce(OLD.layout_mode, 'markdown'),
    coalesce(OLD.blocks_json, '[]'), coalesce(OLD.seo_json, '{}'), OLD.featured
  );
  DELETE FROM studio_entry_revisions
  WHERE entry_id = OLD.id AND revision IN (
    SELECT revision FROM studio_entry_revisions
    WHERE entry_id = OLD.id
    ORDER BY revision DESC LIMIT -1 OFFSET 10
  );
END;

-- Promote default built-in 'lab' route to 'studio' safely respecting FK constraints.
INSERT OR IGNORE INTO site_routes (id, slug, label, description, kind, icon, sort_order, visible_in_nav, created_at, updated_at)
SELECT 'studio', 'studio', 'Studio', description, kind, icon, sort_order, visible_in_nav, created_at, updated_at
FROM site_routes
WHERE id = 'lab';

UPDATE studio_entries SET route_id = 'studio' WHERE route_id = 'lab';
UPDATE studio_entry_drafts SET route_id = 'studio' WHERE route_id = 'lab';
UPDATE studio_entry_revisions SET route_id = 'studio' WHERE route_id = 'lab';

DELETE FROM site_routes WHERE id = 'lab';
