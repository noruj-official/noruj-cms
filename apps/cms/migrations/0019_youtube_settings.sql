-- Per-owner YouTube configuration managed from the CMS (/site).
-- Only youtube_channel_handle is exposed publicly via /api/public/site;
-- youtube_api_key is never returned in plaintext to browsers or public endpoints.

ALTER TABLE site_settings ADD COLUMN youtube_channel_handle TEXT NOT NULL DEFAULT '';
ALTER TABLE site_settings ADD COLUMN youtube_api_key TEXT NOT NULL DEFAULT '';
