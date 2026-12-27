import { fetchFlowSite } from "#lib/server/flow-api";
import { YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async () => {
	const site = await fetchFlowSite();
	const youtubeHandle = site.youtube.channelHandle || YOUTUBE_CHANNEL_HANDLE;
	const youtubeUrl = youtubeHandle
		? `https://www.youtube.com/${youtubeHandle.startsWith("@") ? youtubeHandle : `@${youtubeHandle}`}`
		: "https://www.youtube.com";
	return {
		navLinks: site.navLinks,
		routes: site.routes,
		categoryLabels: site.categoryLabels,
		theme: site.theme,
		youtubeHandle,
		youtubeUrl,
	};
};
