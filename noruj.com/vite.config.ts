import adapter from "@sveltejs/adapter-cloudflare";
import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
	if (command === "serve") {
		const env = loadEnv(mode, process.cwd(), "");
		for (const [key, value] of Object.entries(env)) {
			if (process.env[key] === undefined) {
				process.env[key] = value;
			}
		}
	}

	return {
		plugins: [
			tailwindcss(),
			sveltekit({
				preprocess: vitePreprocess(),
				adapter: adapter(),
			}),
		],
	};
});
