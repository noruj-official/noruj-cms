import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';

const uiDir = fileURLToPath(new URL('../../packages/ui/src', import.meta.url));
const mcpDir = fileURLToPath(new URL('../../packages/mcp/src', import.meta.url));
const libDir = fileURLToPath(new URL('./src/lib', import.meta.url));
const bitsUiEntry = fileURLToPath(new URL('./node_modules/bits-ui/dist/index.js', import.meta.url));
const lucideEntry = fileURLToPath(new URL('./node_modules/@lucide/svelte/dist/lucide-svelte.js', import.meta.url));

// Content-Security-Policy for built apps (the dev server is exempt: Vite's HMR injects inline scripts).
// SvelteKit adds a per-request nonce for its own inline bootstrap script, so scripts stay strictly same-origin.
// 'style-src-attr' allows style="" attributes (Svelte/ProseMirror set a few); stylesheets are still same-origin only.
type Csp = NonNullable<NonNullable<Parameters<typeof sveltekit>[0]>['csp']>;
const csp: Csp = {
	mode: 'auto',
	directives: {
		'default-src': ['none'],
		'script-src': ['self'],
		'style-src': ['self'],
		'style-src-attr': ['unsafe-inline'],
		'img-src': ['self', 'data:', 'blob:', 'https:'],
		'font-src': ['self'],
		'connect-src': ['self'],
		'frame-src': ['https://www.youtube-nocookie.com'],
		'manifest-src': ['self'],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['self'],
		'frame-ancestors': ['none']
	}
};

export default defineConfig(({ command }) => ({
	resolve: {
		alias: [
			{ find: '#ui', replacement: uiDir },
			{ find: '#mcp', replacement: mcpDir },
			{ find: '#lib', replacement: libDir },
			{ find: /^bits-ui$/, replacement: bitsUiEntry },
			{ find: /^@lucide\/svelte$/, replacement: lucideEntry }
		],
		dedupe: ['svelte', 'bits-ui', '@lucide/svelte']
	},
	server: {
		fs: {
			allow: [uiDir, mcpDir]
		}
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			csp: command === 'build' ? csp : undefined,
			// Kit's built-in check rejects Origin-less OAuth token exchanges
			// before hooks run and has no per-route exceptions. hooks.server.ts
			// enforces the equivalent form check with two stateless exceptions.
			csrf: { trustedOrigins: ['*'] },
			adapter: process.env.VITEST ? undefined : adapter()
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', '../../packages/mcp/src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
}));
