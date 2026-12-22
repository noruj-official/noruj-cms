import { fetchFlowSitemap } from "#lib/server/flow-api";
import { escapeXml, getEntryPath } from "#lib/shared/seo";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const { entries } = await fetchFlowSitemap();
	const sorted = [...entries]
		.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
		.slice(0, 50);

	const lastBuildDate = (sorted[0]?.updatedAt ?? sorted[0]?.publishedAt ?? new Date()).toUTCString();

	const items = sorted.map((entry) => {
		const link = `${SITE.url}${getEntryPath(entry)}`;
		const desc = entry.summary || entry.title;
		return `    <item>
      <title>${escapeXml(entry.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${entry.publishedAt.toUTCString()}</pubDate>
      <category>${escapeXml(entry.category)}</category>
      <description>${escapeXml(desc)}</description>
    </item>`;
	});

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE.title)}</title>
    <link>${escapeXml(SITE.url)}</link>
    <description>${escapeXml(SITE.description)}</description>
    <language>en-in</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${escapeXml(`${SITE.url}/rss.xml`)}" rel="self" type="application/rss+xml" />
${items.join("\n")}
  </channel>
</rss>`;

	return new Response(xml, {
		headers: {
			"content-type": "application/rss+xml; charset=utf-8",
			"cache-control": "public, max-age=3600, stale-while-revalidate=86400",
		},
	});
};
