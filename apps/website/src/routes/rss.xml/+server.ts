import { fetchCmsSite, fetchCmsSitemap } from "#lib/server/cms-api";
import { escapeXml, getEntryPath } from "#lib/shared/seo";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const [site, sitemap] = await Promise.all([fetchCmsSite(), fetchCmsSitemap()]);
	if (!site.content.social.rssEnabled) {
		return new Response("RSS feed is disabled.", {
			status: 404,
			headers: { "content-type": "text/plain; charset=utf-8" },
		});
	}

	const siteUrl = (site.content.seo.siteUrl || SITE.url).replace(/\/+$/, "");
	const feedTitle = site.content.seo.title || site.content.brand.name || SITE.title;
	const feedDescription = site.content.seo.description || SITE.description;

	const sorted = [...sitemap.entries]
		.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
		.slice(0, 50);

	const lastBuildDate = (sorted[0]?.updatedAt ?? sorted[0]?.publishedAt ?? new Date()).toUTCString();

	const items = sorted.map((entry) => {
		const link = `${siteUrl}${getEntryPath(entry)}`;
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
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(feedDescription)}</description>
    <language>${escapeXml(site.content.seo.language || "en-in")}</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${escapeXml(`${siteUrl}/rss.xml`)}" rel="self" type="application/rss+xml" />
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
