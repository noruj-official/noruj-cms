# YouTube Configuration & Content Specification

Preserved from `src/lib/config/site.ts`, `src/lib/features/youtube/services/youtube-service.ts`, `src/lib/features/youtube/utils/duration.ts`, `src/lib/features/youtube/types.ts`, `src/routes/videos/+page.server.ts`, and `src/env.ts`.

---

## Environment & Channel Identity

- **API Key Env Var:** `YOUTUBE_API_KEY` (YouTube Data API v3 key, stored in `.env` / `.env.production` / Cloudflare Secrets)
- **Channel Handle:** `@noruj-official` (`https://www.youtube.com/@noruj-official`)
- **API Base URL:** `https://www.googleapis.com/youtube/v3`

---

## Content Fetched from YouTube

### 1. Channel Stats (`getChannelStats`)
- **Endpoint:** `GET /channels?part=snippet,statistics&forHandle=noruj-official`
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
- **Uploads Playlist ID:** Derived from `channelId` by replacing leading `UC` with `UU` (`UU${channelId.slice(2)}`).
- **Step 1 (Playlist Items):** `GET /playlistItems?part=contentDetails&playlistId=UU...&maxResults=50` (+ `pageToken` for pagination)
- **Step 2 (Video Details):** `GET /videos?part=snippet,statistics,contentDetails&id=<comma-separated-ids>`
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
- **Failure Cache TTL:** `1` minute (`60 * 1000` ms)
- **Request Timeout:** `5000` ms

---

## Editorial / Era Configuration (from `src/lib/config/site.ts`)

- **`DIARY_START`:** `"2026-01-01"` - The diary starts with the career video; older channel uploads (repair, Hindi) stay on `/videos`.
- **`VIDEO_ERAS`:**
  1. From `2026-01-01` - **Recent years**: Support night shifts, honest AI tool tests, and career updates.
  2. From `2017-01-01` - **Repair-bench years**: Where the channel started: phone, battery, gadget, and PC fixes filmed at the workbench, some in Hindi.
- **`START_HERE`:**
  - Title: `"My IT Career is in Danger: The Reality of 6 Years in Support"`
  - URL: `https://www.youtube.com/watch?v=GGVKcAL6mmQ`
  - Note: `"15-min video · the honest story behind this site"`
