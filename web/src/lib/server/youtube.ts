import { z } from "zod";
import { fetchFlowSite } from "#lib/server/flow-api";
import { parseEnv } from "#lib/shared/env";
import { YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";
import { parseIsoDuration } from "#lib/shared/youtube";

export interface YouTubeChannelStats {
	subscriberCount: number;
	hiddenSubscriberCount?: boolean;
	videoCount: number;
	viewCount: number;
	channelId: string;
	channelTitle: string;
	channelThumbnail: string;
	channelDescription: string;
}

export interface YouTubeVideo {
	id: string;
	title: string;
	description: string;
	thumbnailUrl: string;
	thumbnailWidth: number;
	thumbnailHeight: number;
	publishedAt: string;
	viewCount: number;
	likeCount: number;
	duration: string;
	channelTitle: string;
	isShort?: boolean;
}

export interface YouTubePlaylist {
	id: string;
	title: string;
	description: string;
	thumbnailUrl: string;
	itemCount: number;
	publishedAt: string;
}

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

const TTL_SECONDS = TTL_MS / 1000;
const CACHE_ORIGIN = "https://cache.noruj-cms.internal";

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
			? new Request(`${CACHE_ORIGIN}/${encodeURIComponent(key)}`)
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

async function ytApi(
	apiKey: string,
	endpoint: string,
	params: Record<string, string>,
): Promise<z.infer<typeof ListResponse>> {
	const url = new URL(`${API}/${endpoint}`);
	url.search = new URLSearchParams({ ...params, key: apiKey }).toString();
	const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!response.ok) {
		throw new Error(`YouTube API ${endpoint}: HTTP ${response.status}`);
	}
	const parsed = ListResponse.safeParse(await response.json());
	if (!parsed.success) {
		throw new Error(`YouTube API ${endpoint}: unexpected response`);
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

export async function getChannelStats(rawEnv: object | undefined): Promise<YouTubeChannelStats | null> {
	const env = parseEnv(rawEnv);
	if (!env.YOUTUBE_API_KEY) return null;
	const apiKey = env.YOUTUBE_API_KEY;

	const site = await fetchFlowSite();
	const handle = (site.youtube.channelHandle || YOUTUBE_CHANNEL_HANDLE).replace(/^@/, "");
	if (!handle) return null;

	return cached(`yt:channel:${handle}`, async () => {
		const { items } = await ytApi(apiKey, "channels", {
			part: "snippet,statistics",
			forHandle: handle,
		});
		const channel = items[0];
		if (!channel) return null;
		const stats = channel.statistics;
		return {
			channelId: channel.id,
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
	channelId: string,
	pageToken?: string,
): Promise<{ videos: YouTubeVideo[]; nextPageToken?: string }> {
	return cached(`yt:uploads:${channelId}:${pageToken ?? "first"}`, async () => {
		const page = await ytApi(apiKey, "playlistItems", {
			part: "contentDetails",
			playlistId: `UU${channelId.slice(2)}`,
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

export async function getYouTubeCatalog(
	rawEnv: object | undefined,
): Promise<{
	configured: boolean;
	stats: YouTubeChannelStats | null;
	videos: YouTubeVideo[];
	shorts: YouTubeVideo[];
	playlists: YouTubePlaylist[];
}> {
	const env = parseEnv(rawEnv);
	if (!env.YOUTUBE_API_KEY) {
		return { configured: false, stats: null, videos: [], shorts: [], playlists: [] };
	}
	const apiKey = env.YOUTUBE_API_KEY;
	const stats = await getChannelStats(rawEnv);
	if (!stats) {
		return { configured: true, stats: null, videos: [], shorts: [], playlists: [] };
	}

	const [allVideos, playlists] = await Promise.all([
		cached(`yt:all-videos:${stats.channelId}`, async () => {
			const videos: YouTubeVideo[] = [];
			let pageToken: string | undefined;
			let pages = 0;
			do {
				const page = await uploadsPage(apiKey, stats.channelId, pageToken);
				videos.push(...page.videos);
				pageToken = page.nextPageToken;
				pages++;
			} while (pageToken && videos.length < MAX_VIDEOS && pages < MAX_PAGES);
			return videos.slice(0, MAX_VIDEOS);
		}),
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
