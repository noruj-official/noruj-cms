export function resolveCmsUrl(runtimeUrl: string | undefined, processUrl: string | undefined, local: boolean): string {
	const raw = runtimeUrl?.trim() || processUrl?.trim() || (local ? "http://localhost:5173" : "");
	if (!raw) throw new Error("CMS_API_URL is missing from the public site worker.");
	const url = new URL(raw);
	if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
		throw new Error("Invalid CMS_API_URL.");
	}
	return url.href.replace(/\/+$/, "");
}
