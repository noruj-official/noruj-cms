# YouTube configuration

In the CMS, open **Web → Integrations** or **Studio → Site settings → Integrations**. Use **Test connection** to verify the channel and key without changing the public site. Enable the integration, enter the channel handle or its YouTube handle URL, and save. The integration handle takes precedence over the social link. The public site reads the current CMS settings and published Home blocks on refresh. A Home page explicitly published from Builder overrides the standard Home layout, including its automatic video feed.

The CMS uses the API key saved with the channel, falling back to `YOUTUBE_API_KEY` from the root `.env` and CMS Worker secrets. The public web app reads the catalog from `/api/public/videos` over `CMS_API_URL`. Neither the site configuration nor the video response includes the API key.

## Content Fetched from YouTube

### 1. Channel Stats (`getChannelStats`)
- **Endpoint:** `GET /channels?part=id,snippet,statistics,contentDetails&forHandle=<configured-handle>`
- **Fields Extracted (`YouTubeChannelStats`):**
  - `channelId` (`channel.id`, e.g. `UC...`)
  - `channelTitle` (`snippet.title`)
  - `channelDescription` (`snippet.description`)
  - `channelThumbnail` (`snippet.thumbnails.medium.url || default.url`)
  - `subscriberCount` (`statistics.subscriberCount`)
  - `hiddenSubscriberCount` (`statistics.hiddenSubscriberCount`)
  - `videoCount` (`statistics.videoCount`)
  - `viewCount` (`statistics.viewCount`)

### 2. Channel Uploads (`uploadsPage` -> `getChannelVideos` / `getAllChannelVideos`)
- **Uploads Playlist ID:** Read from `contentDetails.relatedPlaylists.uploads`, with a derived ID for older responses.
- **Step 1 (Playlist Items):** `GET /playlistItems?part=id,contentDetails&playlistId=UU...&maxResults=50` (+ `pageToken` for pagination)
- **Step 2 (Video Details):** `GET /videos?part=id,snippet,statistics,contentDetails&id=<comma-separated-ids>`
- **Fields Extracted (`YouTubeVideo`):**
  - `id`
  - `title` (`snippet.title`)
  - `description` (`snippet.description`)
  - `thumbnailUrl` (`medium || high || default`)
  - `thumbnailWidth` / `thumbnailHeight` (`medium.width || 320`, `medium.height || 180`)
  - `publishedAt` (`snippet.publishedAt`)
  - `viewCount` (`statistics.viewCount`)
  - `likeCount` (`statistics.likeCount`)
  - `duration` (`contentDetails.duration`, ISO 8601 e.g. `PT15M20S`)
  - `channelTitle` (`snippet.channelTitle`)
  - `isShort` (optional boolean from Shorts probing)
- **Limits:**
  - `PAGE_SIZE`: `50`
  - `MAX_VIDEOS`: `200` (for `getAllChannelVideos`)
  - `MAX_PAGES`: `8`

### 3. Long-Form Videos vs. Shorts Detection
- **Short Rule (`isShortDuration`):** `duration > 0 && duration <= 60` seconds.
- **Borderline Probe (`probeShorts`):** On the first page of uploads, videos with `60 < duration <= 180` seconds (up to `20` videos, `3000ms` timeout) are probed via `HEAD https://www.youtube.com/shorts/<id>` (`redirect: "manual"`):
  - HTTP `200` -> `isShort = true`
  - HTTP `3xx` redirecting to `/watch` -> `isShort = false`
  - Otherwise left unset (falls back to 60s rule)
- **Tabs on `/videos`:**
  - `videos`: All long-form uploads (`!isShortVideo(video)`), up to `200`, sortable by `timeline` (newest first) or `popular` (by views).
  - `shorts`: Shorts from the newest 50 uploads (`isShortVideo(video)`), up to `24`.
  - `playlists`: Channel playlists, up to `24`.

### 4. Playlists (`getChannelPlaylists`)
- **Endpoint:** `GET /playlists?part=snippet,contentDetails&channelId=<channelId>&maxResults=24`
- **Fields Extracted (`YouTubePlaylist`):**
  - `id`
  - `title` (`snippet.title`)
  - `description` (`snippet.description`)
  - `thumbnailUrl` (`medium || high || default`)
  - `itemCount` (`contentDetails.itemCount`)
  - `publishedAt` (`snippet.publishedAt`)

### 5. Caching & Timeouts
- **Success Cache TTL:** `30` minutes (`30 * 60 * 1000` ms)
- Failed upstream requests are retried on the next load.
- **Request Timeout:** `5000` ms


## Troubleshooting a missing catalog

**Test connection** checks the proposed key against YouTube and tests the uploads playlist and first video when available. It neither saves settings nor uses cached results. Check the CMS Worker logs for the failing API operation and HTTP status. The public response omits upstream error details.

A playlist-list failure or a failed later uploads page leaves earlier uploads visible. If a configured channel fails to load, the CMS tries its public Atom feed. This fallback groups recent uploads together because the feed lacks duration and playlist metadata. If both sources fail, the CMS returns HTTP 502 and the public page links directly to the channel.
