import { json } from "@sveltejs/kit";
import { getYouTubeCatalog } from "#lib/server/youtube";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ setHeaders }) => {
	try {
		const catalog = await getYouTubeCatalog();
		setHeaders({
			"cache-control": "no-store",
		});
		return json(catalog);
	} catch (err) {
		console.error("[api/videos] failed:", err);
		setHeaders({ "cache-control": "no-store" });
		return json(
			{ configured: false, stats: null, videos: [], shorts: [], playlists: [], error: "YouTube fetch failed" },
			{ status: 502 },
		);
	}
};
