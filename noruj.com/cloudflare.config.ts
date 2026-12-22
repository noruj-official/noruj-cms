import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	accountId: "eb90c8072673f0be9cf5f37918100885",
	worker: {
		name: "noruj-com",
		compatibilityDate: "2026-11-01",
		compatibilityFlags: ["nodejs_compat"],
		observability: {
			enabled: true,
		},
		env: {
			ASSETS: bindings.assets(),
			FLOW_API_URL: bindings.text("https://flow.noruj.com"),
			PUBLIC_BASE_URL: bindings.secret(),
			PUBLIC_TURNSTILE_SITE_KEY: bindings.secret(),
			TURNSTILE_SECRET_KEY: bindings.secret(),
			YOUTUBE_API_KEY: bindings.secret(),
		},
	},
});
