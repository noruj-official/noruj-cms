import { fetchFlowSite } from "#lib/server/flow-api";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const site = await fetchFlowSite();
	const siteUrl = (site.content.seo.siteUrl || SITE.url).replace(/\/+$/, "");
	const securityEmail = site.content.seo.securityEmail.trim();
	const contact = securityEmail ? `mailto:${securityEmail}` : `${siteUrl}/about#contact`;

	const body = [
		`Contact: ${contact}`,
		`Expires: 2027-12-18T00:00:00.000Z`,
		`Preferred-Languages: en`,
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
