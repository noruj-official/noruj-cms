import { building, dev } from "$app/env";
import { env } from "cloudflare:workers";
import { resolveCmsUrl } from "./resolve-cms-url.js";

export function getFlowBaseUrl(): string {
	// The worker binding is available at request time, even after a build without .env.
	const runtimeUrl = building ? undefined : (env as { CMS_API_URL?: string }).CMS_API_URL;
	return resolveCmsUrl(runtimeUrl, process.env.CMS_API_URL, dev || building);
}
