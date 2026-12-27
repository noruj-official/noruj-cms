import { env } from "cloudflare:workers";
import { z } from "zod";
import { parseIsoDuration, type YouTubeCatalog, type YouTubeChannelStats, type YouTubeVideo } from "#ui/youtube.js";

import { decodeEntities, readHeadBytes } from './unfurl.js';

const API = "https://www.googleapis.com/youtube/v3";
const TTL_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 5000;
const PAGE_SIZE = 50;
const MAX_VIDEOS = 200;
const TAB_LIMIT = 24;
const MAX_PAGES = 8;
const SHORTS_PROBE_MAX_SECONDS = 180;
const SHORTS_PROBE_LIMIT = 20;

const Thumbnail = z.object({
	url: z.string().optional(),
	width: z.number().optional(),
	height: z.number().optional(),
});

const Item = z.object({
	id: z.string(),
	snippet: z
		.object({
			title: z.string().optional(),
			description: z.string().optional(),
			publishedAt: z.string().optional(),
			channelTitle: z.string().optional(),
			thumbnails: z
				.object({
					default: Thumbnail.optional(),
					medium: Thumbnail.optional(),
					high: Thumbnail.optional(),
				})
				.optional(),
		})
		.optional(),
	contentDetails: z
		.object({
			duration: z.string().optional(),
			itemCount: z.number().optional(),
			videoId: z.string().optional(),
			relatedPlaylists: z.object({ uploads: z.string().optional() }).optional(),
		})
		.optional(),
	statistics: z
		.object({
			viewCount: z.string().optional(),
			likeCount: z.string().optional(),
			subscriberCount: z.string().optional(),
			hiddenSubscriberCount: z.boolean().optional(),
			videoCount: z.string().optional(),
		})
		.optional(),
});

const ListResponse = z.object({
	items: z.array(Item).default([]),
	nextPageToken: z.string().optional(),
});

const UploadListResponse = ListResponse.extend({
	items: z.array(Item.extend({ id: z.string().default('') })).default([])
});

const TTL_SECONDS = TTL_MS / 1000;

const memoryCache = new Map<string, { value: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();

function getEdgeCache(): Cache | null {
	try {
		const cfCaches = (globalThis as { caches?: { default?: Cache } }).caches;
		return cfCaches?.default ?? null;
	} catch {
		return null;
	}
}

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
	const now = Date.now();
	const hit = memoryCache.get(key);
	if (hit && hit.expiresAt > now) {
		return hit.value as T;
	}

	const pending = inFlight.get(key);
	if (pending) {
		return pending as Promise<T>;
	}

	const promise = (async () => {
		const edgeCache = getEdgeCache();
		const cacheReq = edgeCache
			? new Request(new URL(`/__catalog-cache/${encodeURIComponent(key)}`, env.BETTER_AUTH_URL))
			: null;

		if (edgeCache && cacheReq) {
			try {
				const edgeHit = await edgeCache.match(cacheReq);
				if (edgeHit) {
					const value = (await edgeHit.json()) as T;
					memoryCache.set(key, { value, expiresAt: Date.now() + TTL_MS });
					return value;
				}
			} catch {
				// Ignore edge cache read failures and fall through to origin fetch
			}
		}

		const value = await loader();
		if (value == null) return value;
		const expiresAt = Date.now() + TTL_MS;
		if (memoryCache.size > 32) {
			for (const [k, v] of memoryCache) {
				if (v.expiresAt <= Date.now()) memoryCache.delete(k);
			}
		}
		memoryCache.set(key, { value, expiresAt });

		if (edgeCache && cacheReq) {
			const res = new Response(JSON.stringify(value), {
				headers: {
					"content-type": "application/json",
					"cache-control": `public, max-age=${TTL_SECONDS}`,
				},
			});
			void edgeCache.put(cacheReq, res).catch(() => {});
		}
		return value;
	})().finally(() => {
		inFlight.delete(key);
	});

	inFlight.set(key, promise);
	return promise;
}

function isShortDuration(value: string): boolean {
	const seconds = parseIsoDuration(value);
	return seconds !== null && seconds > 0 && seconds <= 60;
}

export function isShortVideo(video: { duration: string; isShort?: boolean }): boolean {
	return video.isShort ?? isShortDuration(video.duration);
}

async function probeShort(id: string): Promise<boolean | null> {
	try {
		const response = await fetch(`https://www.youtube.com/shorts/${encodeURIComponent(id)}`, {
			method: "HEAD",
			redirect: "manual",
			signal: AbortSignal.timeout(3000),
		});
		if (response.status === 200) return true;
		const location = response.headers.get("Location") ?? "";
		if (response.status >= 300 && response.status < 400 && /\/watch\b/.test(location)) {
			return false;
		}
		return null;
	} catch {
		return null;
	}
}

async function probeShorts(videos: YouTubeVideo[]): Promise<void> {
	const borderline = videos
		.filter((v) => {
			const seconds = parseIsoDuration(v.duration);
			return seconds !== null && seconds > 60 && seconds <= SHORTS_PROBE_MAX_SECONDS;
		})
		.slice(0, SHORTS_PROBE_LIMIT);

	await Promise.all(
		borderline.map(async (video) => {
			const result = await probeShort(video.id);
			if (result !== null) video.isShort = result;
		}),
	);
}

class YouTubeRequestError extends Error {}

// Never forward the upstream response body, URL or request credentials.
export function youtubeDiagnostic(cause: unknown): string {
	return cause instanceof YouTubeRequestError ? cause.message : 'YouTube request failed. Please retry.';
}

async function ytApi(
	apiKey: string,
	endpoint: string,
	params: Record<string, string>,
): Promise<z.infer<typeof ListResponse>> {
	const url = new URL(`${API}/${endpoint}`);
	url.search = new URLSearchParams({ ...params, part: 'id,' + params.part }).toString();
	const response = await fetch(url, {
		headers: { "X-Goog-Api-Key": apiKey },
		redirect: "manual",
		signal: AbortSignal.timeout(TIMEOUT_MS)
	}).catch(() => { throw new YouTubeRequestError(`YouTube API ${endpoint}: connection failed or timed out`); });
	if (response.status >= 300 && response.status < 400) {
		throw new YouTubeRequestError(`YouTube API ${endpoint}: unexpected redirect (HTTP ${response.status})`);
	}
	const body = await response.json().catch(() => null);
	if (!response.ok) {
		const failure = z.object({
			error: z.object({ errors: z.array(z.object({ reason: z.string() })) })
		}).safeParse(body);
		const reason = failure.data?.error.errors[0]?.reason ?? '';
		const known = ['quotaExceeded', 'dailyLimitExceeded', 'accessNotConfigured', 'keyInvalid', 'forbidden',
			'ipRefererBlocked', 'playlistNotFound', 'playlistItemsNotAccessible', 'rateLimitExceeded'];
		const hint = known.includes(reason) ? ' (' + reason + ')' : '';
		throw new YouTubeRequestError(`YouTube API ${endpoint}: HTTP ${response.status}${hint}`);
	}
	// Only contentDetails.videoId is used from playlist items. A playlist item
	// identifier, when present, is different from the uploaded video's ID.
	const parsed = (endpoint === 'playlistItems' ? UploadListResponse : ListResponse).safeParse(body);
	if (!parsed.success) {
		throw new YouTubeRequestError(`YouTube API ${endpoint}: unexpected response`);
	}
	return parsed.data;
}

const thumb = (item: z.infer<typeof Item>) => {
	const t = item.snippet?.thumbnails;
	return t?.high?.url || t?.medium?.url || t?.default?.url || "";
};

const count = (value: string | undefined) => Number.parseInt(value || "0", 10);

function toVideo(item: z.infer<typeof Item>): YouTubeVideo {
	const t = item.snippet?.thumbnails;
	const chosen = t?.high?.url ? t.high : t?.medium?.url ? t.medium : t?.default;
	return {
		id: item.id,
		title: item.snippet?.title || "",
		description: item.snippet?.description || "",
		thumbnailUrl: chosen?.url || "",
		thumbnailWidth: chosen?.width || 480,
		thumbnailHeight: chosen?.height || 360,
		publishedAt: item.snippet?.publishedAt || "",
		viewCount: count(item.statistics?.viewCount),
		likeCount: count(item.statistics?.likeCount),
		duration: item.contentDetails?.duration || "",
		channelTitle: item.snippet?.channelTitle || "",
	};
}

// Check credentials against YouTube itself, even when the catalog is cached.
export async function testYouTubeChannel(apiKey: string, channelHandle: string) {
	const { items } = await ytApi(apiKey, 'channels', {
		part: 'snippet,statistics,contentDetails',
		forHandle: channelHandle.replace(/^@/, '')
	});
	const channel = items[0];
	if (!channel) return null;
	const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
	if (uploads) {
		const page = await ytApi(apiKey, 'playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '1' });
		const id = page.items[0]?.contentDetails?.videoId;
		if (id) await ytApi(apiKey, 'videos', { part: 'snippet,statistics,contentDetails', id });
	}
	return { title: channel.snippet?.title || channelHandle, videos: count(channel.statistics?.videoCount) };
}

async function getChannelStats(apiKey: string, handle: string): Promise<(YouTubeChannelStats & { uploads: string }) | null> {
	return cached(`yt:channel-v2:${handle}`, async () => {
		const { items } = await ytApi(apiKey, "channels", {
			part: "snippet,statistics,contentDetails",
			forHandle: handle,
		});
		const channel = items[0];
		if (!channel) return null;
		const stats = channel.statistics;
		return {
			channelId: channel.id,
			uploads: channel.contentDetails?.relatedPlaylists?.uploads || `UU${channel.id.slice(2)}`,
			channelTitle: channel.snippet?.title || "",
			channelDescription: channel.snippet?.description || "",
			channelThumbnail:
				channel.snippet?.thumbnails?.medium?.url ||
				channel.snippet?.thumbnails?.default?.url ||
				"",
			subscriberCount: count(stats?.subscriberCount),
			hiddenSubscriberCount: stats?.hiddenSubscriberCount ?? false,
			videoCount: count(stats?.videoCount),
			viewCount: count(stats?.viewCount),
		};
	});
}

async function uploadsPage(
	apiKey: string,
	playlistId: string,
	pageToken?: string,
): Promise<{ videos: YouTubeVideo[]; nextPageToken?: string }> {
	return cached(`yt:uploads:${playlistId}:${pageToken ?? "first"}`, async () => {
		const page = await ytApi(apiKey, "playlistItems", {
			part: "contentDetails",
			playlistId,
			maxResults: String(PAGE_SIZE),
			...(pageToken ? { pageToken } : {}),
		});
		const ids = page.items
			.map((i) => i.contentDetails?.videoId)
			.filter(Boolean)
			.join(",");
		if (!ids) return { videos: [], nextPageToken: page.nextPageToken };

		const { items } = await ytApi(apiKey, "videos", {
			part: "snippet,statistics,contentDetails",
			id: ids,
		});
		const videos = items.map(toVideo);
		if (!pageToken) await probeShorts(videos);
		return { videos, nextPageToken: page.nextPageToken };
	});
}

export async function getYouTubeCatalog(apiKey: string, channelHandle: string): Promise<YouTubeCatalog> {
	const handle = channelHandle.trim().replace(/^@/, "");
	if (!apiKey || !handle) {
		return { configured: false, stats: null, videos: [], shorts: [], playlists: [] };
	}
	// Bound pagination so that a slow archive does not exhaust the web request.
	const deadline = Date.now() + 8_000;
	const channel = await getChannelStats(apiKey, handle);
	if (!channel) {
		return { configured: true, stats: null, videos: [], shorts: [], playlists: [] };
	}

	const { uploads, ...stats } = channel;
	const [allVideos, playlists] = await Promise.all([
		(async () => {
			const videos: YouTubeVideo[] = [];
			let pageToken: string | undefined;
			let pages = 0;
			do {
				const page: { videos: YouTubeVideo[]; nextPageToken?: string } | null = await uploadsPage(apiKey, uploads, pageToken).catch((cause) => {
					if (!videos.length && !stats.videoCount) throw cause;
					console.warn(youtubeDiagnostic(cause));
					return null;
				});
				if (!page) break;
				videos.push(...page.videos);
				pageToken = page.nextPageToken;
				pages++;
			} while (pageToken && videos.length < MAX_VIDEOS && pages < MAX_PAGES && Date.now() < deadline);
			return videos.slice(0, MAX_VIDEOS);
		})(),
		cached(`yt:playlists:${stats.channelId}`, async () => {
			const { items } = await ytApi(apiKey, "playlists", {
				part: "snippet,contentDetails",
				channelId: stats.channelId,
				maxResults: String(TAB_LIMIT),
			});
			return items.map((p) => ({
				id: p.id,
				title: p.snippet?.title || "",
				description: p.snippet?.description || "",
				thumbnailUrl: thumb(p),
				itemCount: p.contentDetails?.itemCount || 0,
				publishedAt: p.snippet?.publishedAt || "",
			}));
		}).catch((cause) => {
			console.warn(youtubeDiagnostic(cause));
			return [];
		}),
	]);

	return {
		configured: true,
		stats,
		videos: allVideos.filter((v) => !isShortVideo(v)),
		shorts: allVideos.filter((v) => isShortVideo(v)).slice(0, TAB_LIMIT),
		playlists,
	};
}

// The channel's public Atom feed provides recent uploads when the API is
// unavailable. Keep its entries separate from the full, classified catalog.
async function youtubeText(path: string): Promise<string> {
	const res = await fetch('https://www.youtube.com' + path, {
		redirect: 'manual', signal: AbortSignal.timeout(3000)
	});
	if (res.status >= 300 && res.status < 400) {
		throw new YouTubeRequestError(`YouTube public feed: unexpected redirect (HTTP ${res.status})`);
	}
	if (!res.ok) throw new YouTubeRequestError(`YouTube public feed: HTTP ${res.status}`);
	return readHeadBytes(res, 512 * 1024);
}

export async function recentYouTubeUploads(handle: string, channelId?: string): Promise<YouTubeCatalog> {
	return cached(`yt:recent:${handle}`, async () => {
		let id = channelId;
		if (!id) {
			const html = await youtubeText('/@' + encodeURIComponent(handle.replace(/^@/, '')));
			id = html.match(/<link\b[^>]*\/feeds\/videos\.xml\?channel_id=(UC[\w-]{22})["']/i)?.[1]
				?? html.match(/<meta\b[^>]*itemprop=["']channelId["'][^>]*content=["'](UC[\w-]{22})["']/i)?.[1]
				?? html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
		}
		if (!id || !/^UC[\w-]{22}$/.test(id)) throw new YouTubeRequestError('YouTube public feed: channel unavailable');
		const feed = await youtubeText('/feeds/videos.xml?channel_id=' + id);
		const videos: YouTubeVideo[] = [];
		for (const [entry] of feed.matchAll(/<entry>[\s\S]*?<\/entry>/g)) {
			const videoId = entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
			const title = entry.match(/<title>([^<]+)<\/title>/)?.[1];
			if (!videoId || !title || videos.some(video => video.id === videoId)) continue;
			videos.push({
				id: videoId, title: decodeEntities(title), description: '', channelTitle: handle,
				publishedAt: entry.match(/<published>([^<]+)<\/published>/)?.[1] ?? '',
				thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
				thumbnailWidth: 480, thumbnailHeight: 360, duration: '', likeCount: 0,
				viewCount: count(entry.match(/<media:statistics\b[^>]*views="(\d+)"/)?.[1])
			});
		}
		if (!videos.length) throw new YouTubeRequestError('YouTube public feed: no recent uploads');
		return { configured: true, recentOnly: true, stats: null, videos, shorts: [], playlists: [] };
	});
}
