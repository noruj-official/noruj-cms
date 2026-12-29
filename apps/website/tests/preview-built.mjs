// Run after building the website. No network requests or live credentials.
import assert from 'node:assert/strict';
globalThis.__sveltekit_cloudflare_platform = { env: { CMS_API_URL: 'https://cms.example.test' } };
const root = '../.svelte-kit/output/server/entries/pages/';
const { load } = await import(root + '_layout.server.ts.js');
const locals = { site: {
	youtube: { enabled: true, routeSlug: 'watch', channelHandle: '' },
	content: { home: {}, social: { youtube: '' } }, routes: [], pages: [], navLinks: []
} };
let response;
globalThis.fetch = async input => {
	const url = new URL(input);
	if (url.pathname === '/api/public/preview') return response.clone();
	if (url.pathname.includes('/pages/')) return new Response(null, { status: 404 });
	return Response.json({ entries: [], categories: [], videos: [], shorts: [], playlists: [] });
};
for (const [slug, path, folder, key] of [
	['home', '/', '', 'homePage'],
	['about', '/about', 'about/', 'aboutPage'],
	['work', '/work', '_section_/', 'customPage'],
	['_header', '/', '', 'customHeader'],
	['_footer', '/', '', 'customFooter'],
	['_blog', '/studio', '_section_/', 'customPage'],
	['_videos', '/watch', '_section_/', 'customVideosPage'],
	['_videos', '/videos', 'videos/', 'customVideosPage']
]) {
	locals.site.youtube.routeSlug = path === '/videos' ? 'videos' : 'watch';
	response = Response.json({ kind: slug.startsWith('_') ? 'chrome' : 'page', page: {
		id: 'draft', slug, title: 'Draft', status: 'draft', blocks: [{ type: 'hero', headline: 'Draft content' }]
	} });
	const url = new URL(path + '?preview=sample', 'https://site.example.test');
	const layout = await load({ locals, url });
	const page = await import(root + folder + '_page.server.ts.js');
	const result = await page.load({ url, parent: async () => layout, params: { section: path.slice(1) }, locals, setHeaders() {} });
	assert.equal((result[key] ?? layout[key])?.blocks[0].headline, 'Draft content', slug);
	const publicLayout = await load({ locals, url: new URL(url.pathname, url) });
	assert.equal(publicLayout.previewPage, null);
	const publicResult = page.load({ url: new URL(url.pathname, url), parent: async () => publicLayout,
		params: { section: path.slice(1) }, locals, setHeaders() {} });
	if (slug === 'work' || slug === '_blog') await assert.rejects(publicResult, { status: 404 });
	else assert.equal((await publicResult)[key] ?? publicLayout[key] ?? null, null);
	await assert.rejects(load({ locals, url: new URL('/wrong?preview=sample', url) }), { status: 404 });
}
response = new Response(null, { status: 401 });
await assert.rejects(load({ locals, url: new URL('https://site.example.test/?preview=expired') }), { status: 403 });
console.log('Verified eight draft routes, subsequent public views, wrong paths and expired tokens.');
