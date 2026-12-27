const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/;

export function parseIsoDuration(value: string): number | null {
	const match = ISO_DURATION.exec(value);
	if (!match || value === "P" || value.endsWith("T")) return null;
	const [, d = "0", h = "0", m = "0", s = "0"] = match;
	return Number(d) * 86400 + Number(h) * 3600 + Number(m) * 60 + Math.floor(Number(s));
}

export function formatDuration(value: string): string {
	const total = parseIsoDuration(value);
	if (total === null) return "";
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
		: `${minutes}:${seconds}`;
}

export function extractYoutubeId(rawUrl: string | null | undefined): string | null {
	if (!rawUrl) return null;
	try {
		const url = new URL(rawUrl);
		const host = url.hostname.toLowerCase();
		if (host === "youtu.be") {
			const id = url.pathname.slice(1).split("/")[0];
			return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
		}
		if (
			host === "youtube.com" ||
			host === "www.youtube.com" ||
			host === "m.youtube.com" ||
			host === "www.youtube-nocookie.com"
		) {
			if (url.pathname.startsWith("/shorts/") || url.pathname.startsWith("/embed/")) {
				const id = url.pathname.split("/")[2] ?? "";
				return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
			}
			const id = url.searchParams.get("v") ?? "";
			return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
		}
		return null;
	} catch {
		return null;
	}
}
