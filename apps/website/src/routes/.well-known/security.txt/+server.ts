import { fetchCmsSite } from "#lib/server/cms-api";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const site = await fetchCmsSite();
	const siteUrl = (site.content.seo.siteUrl || SITE.url).replace(/\/+$/, "");
	const securityEmail = site.content.seo.securityEmail.trim();
	const contact = securityEmail ? `mailto:${securityEmail}` : `${siteUrl}/about#contact`;

	const expires =
		site.content.seo.securityExpires?.trim() ||
		new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
	const preferredLanguages = site.content.seo.preferredLanguages?.trim() || "en";

	const body = [
		`Contact: ${contact}`,
		`Expires: ${expires}`,
		`Preferred-Languages: ${preferredLanguages}`,
		`Canonical: ${siteUrl}/.well-known/security.txt`,
		"",
	].join("\n");

	return new Response(body, {
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "public, max-age=3600",
		},
	});
};
