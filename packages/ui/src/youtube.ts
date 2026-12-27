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

export interface YouTubeCatalog {
	configured: boolean;
	recentOnly?: boolean;
	stats: YouTubeChannelStats | null;
	videos: YouTubeVideo[];
	shorts: YouTubeVideo[];
	playlists: YouTubePlaylist[];
}

const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/;

export function parseIsoDuration(value: string): number | null {
	const match = ISO_DURATION.exec(value);
	if (!match || value === "P" || value.endsWith("T")) return null;
	const [, d = "0", h = "0", m = "0", s = "0"] = match;
	return Number(d) * 86400 + Number(h) * 3600 + Number(m) * 60 + Math.floor(Number(s));
}

