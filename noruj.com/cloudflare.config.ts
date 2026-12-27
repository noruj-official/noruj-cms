import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bindings, defineConfig } from "cf/config";

interface SiteConfig {
	siteDomain?: string;
	cmsDomain?: string;
	accountId?: string;
	siteWorkerName?: string;
}

function loadSiteConfig(): SiteConfig {
	const file = resolve(process.cwd(), "../site.config.json");
	if (!existsSync(file)) return {};
	try {
		return JSON.parse(readFileSync(file, "utf8")) as SiteConfig;
	} catch {
		return {};
	}
}

const cfg = loadSiteConfig();
const ACCOUNT_ID =
	process.env.CLOUDFLARE_ACCOUNT_ID || cfg.accountId || "eb90c8072673f0be9cf5f37918100885";
const SITE_DOMAIN = process.env.SITE_DOMAIN || cfg.siteDomain || "www.noruj.com";
const CMS_DOMAIN = process.env.CMS_DOMAIN || cfg.cmsDomain || "flow.noruj.com";
const WORKER_NAME = process.env.SITE_WORKER_NAME || cfg.siteWorkerName || "noruj-com";
const FLOW_API_URL = process.env.FLOW_API_URL || `https://${CMS_DOMAIN}`;

export default defineConfig((ctx) => ({
	accountId: ACCOUNT_ID,
	worker: {
		name: WORKER_NAME,
		...(ctx.mode === "production" && cfg.siteDomain ? { domains: [SITE_DOMAIN] } : {}),
		compatibilityDate: "2026-11-01",
		compatibilityFlags: ["nodejs_compat"],
		observability: {
			enabled: true,
		},
		env: {
			ASSETS: bindings.assets(),
			FLOW_API_URL: bindings.text(FLOW_API_URL),
			PUBLIC_BASE_URL: bindings.secret(),
			PUBLIC_TURNSTILE_SITE_KEY: bindings.secret(),
			TURNSTILE_SECRET_KEY: bindings.secret(),
			YOUTUBE_API_KEY: bindings.secret(),
		},
	},
}));
