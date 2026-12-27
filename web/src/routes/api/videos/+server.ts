import { env as cfEnv } from "cloudflare:workers";
import { json } from "@sveltejs/kit";
import { getYouTubeCatalog } from "#lib/server/youtube";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ setHeaders }) => {
	try {
		const catalog = await getYouTubeCatalog(cfEnv as object);
		setHeaders({
			"cache-control": catalog.configured
				? "public, max-age=300, s-maxage=1800"
				: "no-store",
		});
		return json(catalog);
	} catch (err) {
		console.error("[api/videos] failed:", err);
		setHeaders({ "cache-control": "no-store" });
		return json(
			{ configured: true, stats: null, videos: [], shorts: [], playlists: [], error: "YouTube fetch failed" },
			{ status: 200 },
		);
	}
};
