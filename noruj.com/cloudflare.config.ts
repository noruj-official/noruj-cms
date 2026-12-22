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
			DB: bindings.d1({
				name: "noruj-lab",
				id: "8e572e16-3d03-42e2-8601-2fafe1b6967f",
			}),
			ASSETS: bindings.assets(),
			PUBLIC_BASE_URL: bindings.secret(),
			PUBLIC_TURNSTILE_SITE_KEY: bindings.secret(),
			TURNSTILE_SECRET_KEY: bindings.secret(),
			YOUTUBE_API_KEY: bindings.secret(),
			IMAGEKIT_PRIVATE_KEY: bindings.secret(),
			IMAGEKIT_URL_ENDPOINT: bindings.secret(),
			GOOGLE_CLIENT_ID: bindings.secret(),
			GOOGLE_CLIENT_SECRET: bindings.secret(),
			ADMIN_EMAIL: bindings.secret(),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
