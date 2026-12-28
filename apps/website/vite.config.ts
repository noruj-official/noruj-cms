import adapter from "@sveltejs/adapter-cloudflare";
import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const rootDir = fileURLToPath(new URL("../..", import.meta.url));
const uiDir = fileURLToPath(new URL("../../packages/ui/src", import.meta.url));
const bitsUiEntry = fileURLToPath(new URL("./node_modules/bits-ui/dist/index.js", import.meta.url));
const lucideEntry = fileURLToPath(new URL("./node_modules/@lucide/svelte/dist/lucide-svelte.js", import.meta.url));

export default defineConfig(({ command, mode }) => {
	if (command === "serve") {
		const env = loadEnv(mode, rootDir, "");
		for (const [key, value] of Object.entries(env)) {
			if (process.env[key] === undefined) {
				process.env[key] = value;
			}
		}
	}

	return {
		envDir: rootDir,
		resolve: {
			alias: [
				{ find: "#ui", replacement: uiDir },
				{ find: /^bits-ui$/, replacement: bitsUiEntry },
				{ find: /^@lucide\/svelte$/, replacement: lucideEntry },
			],
			dedupe: ["svelte", "bits-ui", "@lucide/svelte"],
		},
		server: {
			fs: {
				allow: [uiDir],
			},
		},
		plugins: [
			tailwindcss(),
			sveltekit({
				preprocess: vitePreprocess(),
				adapter: adapter(),
			}),
		],
	};
});
