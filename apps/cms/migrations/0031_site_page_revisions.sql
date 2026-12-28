-- Public readers keep using site_pages. A private overlay can never change their
-- content, URL, sort order, timestamps or publication state until promotion.
ALTER TABLE site_pages ADD COLUMN draft_json TEXT CHECK (draft_json IS NULL OR json_valid(draft_json));
ALTER TABLE site_pages ADD COLUMN draft_updated_at INTEGER;

CREATE VIEW site_page_edits AS
SELECT id, user_id, created_at, published_at, is_system, source_project_id,
       CASE WHEN status = 'published' THEN slug END AS live_slug,
       CASE WHEN draft_json IS NULL THEN status ELSE 'draft' END AS status,
       coalesce(draft_updated_at, updated_at) AS updated_at,
       coalesce(json_extract(draft_json, '$.title'), title) AS title,
       coalesce(json_extract(draft_json, '$.slug'), slug) AS slug,
       coalesce(json_extract(draft_json, '$.description'), description) AS description,
       coalesce(json_extract(draft_json, '$.sort_order'), sort_order) AS sort_order,
       coalesce(json_extract(draft_json, '$.show_in_nav'), show_in_nav) AS show_in_nav,
       coalesce(json_extract(draft_json, '$.seo_json'), seo_json) AS seo_json,
       coalesce(json_extract(draft_json, '$.blocks_json'), blocks_json) AS blocks_json
FROM site_pages;

-- Reserve pending URLs as well as current ones for the same owner.
CREATE UNIQUE INDEX site_page_draft_slug ON site_pages(user_id, json_extract(draft_json, '$.slug'))
WHERE draft_json IS NOT NULL;

CREATE TRIGGER site_page_check_insert BEFORE INSERT ON site_pages
WHEN EXISTS (SELECT 1 FROM site_pages WHERE user_id = NEW.user_id AND json_extract(draft_json, '$.slug') = NEW.slug)
BEGIN
  SELECT RAISE(ABORT, 'Slug reserved by draft');
END;

CREATE TRIGGER site_page_check_update BEFORE UPDATE OF slug, draft_json ON site_pages
WHEN EXISTS (
  SELECT 1 FROM site_pages WHERE user_id = NEW.user_id AND id <> NEW.id AND
  (slug = json_extract(NEW.draft_json, '$.slug') OR json_extract(draft_json, '$.slug') = NEW.slug)
)
BEGIN
  SELECT RAISE(ABORT, 'Slug reserved by draft');
END;

-- Keep the previous 30 public versions in the same transaction as each release.
-- The existing live row is the current version, including for pre-migration pages.
CREATE TABLE site_page_revisions (
  user_id TEXT NOT NULL,
  page_id TEXT NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  show_in_nav INTEGER NOT NULL,
  sort_order INTEGER NOT NULL,
  seo_json TEXT NOT NULL,
  blocks_json TEXT NOT NULL,
  PRIMARY KEY (user_id, page_id, revision)
);

CREATE TRIGGER archive_site_page BEFORE UPDATE OF updated_at ON site_pages
WHEN OLD.status = 'published' AND OLD.updated_at <> NEW.updated_at
BEGIN
  INSERT INTO site_page_revisions
    (user_id,page_id,revision,slug,title,description,show_in_nav,sort_order,seo_json,blocks_json)
  VALUES
    (OLD.user_id,OLD.id,OLD.updated_at,OLD.slug,OLD.title,OLD.description,OLD.show_in_nav,
     OLD.sort_order,OLD.seo_json,OLD.blocks_json);
  DELETE FROM site_page_revisions
  WHERE user_id = OLD.user_id AND page_id = OLD.id AND revision IN (
    SELECT revision FROM site_page_revisions
    WHERE user_id = OLD.user_id AND page_id = OLD.id
    ORDER BY revision DESC LIMIT -1 OFFSET 30
  );
END;
