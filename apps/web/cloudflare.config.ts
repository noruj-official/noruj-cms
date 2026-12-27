import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bindings, defineConfig } from "cf/config";

interface SiteConfig {
	siteDomain?: string;
	cmsDomain?: string;
	cmsUrl?: string;
	accountId?: string;
	siteWorkerName?: string;
}

function loadSiteConfig(): SiteConfig {
	const file = resolve(process.cwd(), "../../site.config.json");
	if (!existsSync(file)) return {};
	try {
		return JSON.parse(readFileSync(file, "utf8")) as SiteConfig;
	} catch {
		return {};
	}
}

const cfg = loadSiteConfig();
const secretKeys = process.env.NORUJ_SECRET_KEYS?.split(",");
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || cfg.accountId || "";
const SITE_DOMAIN = (process.env.SITE_DOMAIN || cfg.siteDomain || "").trim();
const CMS_DOMAIN = (process.env.CMS_DOMAIN || cfg.cmsDomain || "").trim();
const WORKER_NAME = process.env.SITE_WORKER_NAME || cfg.siteWorkerName || "noruj-cms-site";
const CMS_API_URL = (
	process.env.CMS_API_URL ||
	cfg.cmsUrl ||
	(CMS_DOMAIN ? `https://${CMS_DOMAIN}` : "http://localhost:5173")
).replace(/\/+$/, "");

export default defineConfig((ctx) => ({
	...(ACCOUNT_ID ? { accountId: ACCOUNT_ID } : {}),
	worker: {
		name: WORKER_NAME,
		...(ctx.mode === "production" && SITE_DOMAIN ? { domains: [SITE_DOMAIN] } : {}),
		compatibilityDate: "2026-11-01",
		compatibilityFlags: ["nodejs_compat"],
		observability: {
			enabled: true,
		},
		env: {
			ASSETS: bindings.assets(),
			CMS_API_URL: bindings.text(CMS_API_URL),
			PUBLIC_BASE_URL: bindings.secret(),
			...(!secretKeys || secretKeys.includes("PUBLIC_TURNSTILE_SITE_KEY")
				? { PUBLIC_TURNSTILE_SITE_KEY: bindings.secret() } : {}),
			...(!secretKeys || secretKeys.includes("TURNSTILE_SECRET_KEY")
				? { TURNSTILE_SECRET_KEY: bindings.secret() } : {}),
		},
	},
}));
