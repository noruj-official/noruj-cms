import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const prerender = true;

export const GET: RequestHandler = () => {
	const body = [
		`Contact: ${SITE.url}/about#contact`,
		`Expires: 2027-12-18T00:00:00.000Z`,
		`Preferred-Languages: en`,
		`Canonical: ${SITE.url}/.well-known/security.txt`,
		"",
	].join("\n");

	return new Response(body, {
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "public, max-age=86400",
		},
	});
};
