import { afterEach, expect, it, vi } from 'vitest';
import { publicSiteOwnerEmail } from './public-owner.js';
import { getPublicYouTubeConfig, normalizeYouTubeHandle, readSiteYouTubeSettings } from './site-settings.js';
import { getYouTubeCatalog, testYouTubeChannel, recentYouTubeUploads, youtubeDiagnostic } from './youtube.js';

vi.mock('cloudflare:workers', () => ({
	env: { ADMIN_EMAIL: 'owner@example.test', ALLOWED_EMAILS: 'editor@example.test,owner@example.test' }
}));

afterEach(() => vi.unstubAllGlobals());

it('selects the allowed publisher, never the last editor', () => {
	const allowed = { ALLOWED_EMAILS: 'editor@example.test,OWNER@example.test' };
	expect(publicSiteOwnerEmail(allowed)).toBe('editor@example.test');
	expect(publicSiteOwnerEmail({ ...allowed, ADMIN_EMAIL: 'Owner@example.test' })).toBe('owner@example.test');
	expect(publicSiteOwnerEmail({ ...allowed, ADMIN_EMAIL: 'unknown@example.test' })).toBe('');
});

it('selects owner credentials without exposing them in public settings', async () => {
	const first = vi.fn().mockResolvedValue({
		youtube_channel_handle: 'sample', youtube_enabled: 1, youtube_route_slug: 'watch', youtube_api_key: 'test-key'
	});
	const bind = vi.fn(() => ({ first }));
	const prepare = vi.fn(() => ({ bind }));
	const db = { prepare } as unknown as D1Database;
	expect(await getPublicYouTubeConfig(db)).toEqual({ enabled: true, channelHandle: '@sample', routeSlug: 'watch' });
	expect((await readSiteYouTubeSettings(db)).apiKey).toBe('test-key');
	expect(prepare).toHaveBeenCalledWith(expect.stringContaining('WHERE user_id ='));
	expect(bind).toHaveBeenCalledWith('owner@example.test');
	expect(normalizeYouTubeHandle('https://www.youtube.com/@sample?si=share')).toBe('@sample');
});

it('never calls YouTube for disabled or unconfigured channels and does not cache failures', async () => {
	const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 }))
		.mockResolvedValueOnce(Response.json({ items: [{ id: 'UCabc' }] }))
		.mockImplementation(() => Promise.resolve(Response.json({ items: [] })));
	vi.stubGlobal('fetch', fetch);
	expect((await getYouTubeCatalog('test-key', '')).configured).toBe(false);
	expect((await getYouTubeCatalog('', '@sample')).configured).toBe(false);
	expect(fetch).not.toHaveBeenCalled();
	await expect(getYouTubeCatalog('test-key', '@sample')).rejects.toThrow('503');
	const result = await getYouTubeCatalog('test-key', '@sample');
	expect(result.stats?.channelId).toBe('UCabc');
	expect(JSON.stringify(result)).not.toContain('test-key');
	expect(fetch.mock.calls[0][0].searchParams.get('forHandle')).toBe('sample');
	expect(fetch.mock.calls[0][1].headers['X-Goog-Api-Key']).toBe('test-key');
});


it('accepts handle URLs and rejects unsupported URL formats instead of saving a bogus handle', () => {
	expect(normalizeYouTubeHandle('https://m.youtube.com/@sample/videos')).toBe('@sample');
	expect(normalizeYouTubeHandle('  sample-name  ')).toBe('@sample-name');
	for (const raw of ['@', 'https://youtube.com/channel/UCabc', 'https://example.test/@other', 'bad handle']) {
		expect(normalizeYouTubeHandle(raw)).toBe('');
	}
});

it('tests each proposed key without using cached channel data or exposing credentials', async () => {
	const fetch = vi.fn()
		.mockResolvedValueOnce(Response.json({ items: [{ id: 'UCtest', snippet: { title: 'Test' }, statistics: { videoCount: '12' } }] }))
		.mockResolvedValueOnce(new Response('', { status: 403 }))
		.mockResolvedValueOnce(Response.json({ items: [] }));
	vi.stubGlobal('fetch', fetch);
	expect(await testYouTubeChannel('sample-key', '@sample')).toEqual({ title: 'Test', videos: 12 });
	await expect(testYouTubeChannel('replacement-key', '@sample')).rejects.toThrow('403');
	expect(await testYouTubeChannel('sample-key', '@missing')).toBeNull();
	expect(fetch.mock.calls[1][1].headers['X-Goog-Api-Key']).toBe('replacement-key');
	expect(fetch.mock.calls[1][0].href).not.toContain('replacement-key');
});

it('keeps uploads when playlists or a later page fail and accepts video IDs without playlist item IDs', async () => {
	const fetch = vi.fn(async (url: URL) => {
		const endpoint = url.pathname.split('/').at(-1);
		expect(url.searchParams.get('part')?.split(',')).toContain('id');
		if (endpoint === 'channels') return Response.json({ items: [{
			id: 'UCfull', contentDetails: { relatedPlaylists: { uploads: 'actualUploads' } }, statistics: { videoCount: '45' }
		}] });
		if (endpoint === 'playlistItems' && !url.searchParams.has('pageToken')) {
			expect(url.searchParams.get('playlistId')).toBe('actualUploads');
			return Response.json({ items: [{ contentDetails: { videoId: 'abc' } }, { contentDetails: { videoId: 'def' } }], nextPageToken: 'next' });
		}
		if (endpoint === 'videos') {
			expect(url.searchParams.get('id')).toBe('abc,def');
			return Response.json({ items: [
				{ id: 'abc', contentDetails: { duration: 'PT10M' } },
				{ id: 'def', contentDetails: { duration: 'PT20S' } }
			] });
		}
		return new Response('', { status: 503 });
	});
	vi.stubGlobal('fetch', fetch);
	const catalog = await getYouTubeCatalog('test-key', '@full');
	expect(catalog.videos.map(v => v.id)).toEqual(['abc']);
	expect(catalog.shorts.map(v => v.id)).toEqual(['def']);
	expect(catalog.playlists).toEqual([]);
});

it('recovers public recent uploads without passing credentials to the feed', async () => {
	const id = 'UC' + 'a'.repeat(22);
	const fetch = vi.fn().mockResolvedValueOnce(new Response(`<link rel="alternate" href="https://www.youtube.com/feeds/videos.xml?channel_id=${id}">`))
		.mockResolvedValueOnce(new Response('<feed><entry><yt:videoId>abc12345678</yt:videoId><title>Build &amp; test</title><published>2026-01-01</published><media:statistics views="123"/></entry></feed>'));
	vi.stubGlobal('fetch', fetch);
	const catalog = await recentYouTubeUploads('@feed');
	expect(catalog.recentOnly).toBe(true);
	expect(catalog.videos[0]).toMatchObject({ id: 'abc12345678', title: 'Build & test', viewCount: 123 });
	expect(fetch.mock.calls[1][0]).toBe('https://www.youtube.com/feeds/videos.xml?channel_id=' + id);
	expect(fetch.mock.calls[1][1].headers).toBeUndefined();
});

it('reports an uploads permission failure even when the channel lookup succeeds', async () => {
	vi.stubGlobal('fetch', vi.fn()
		.mockResolvedValueOnce(Response.json({ items: [{ id: 'UCtest', contentDetails: { relatedPlaylists: { uploads: 'UUtest' } } }] }))
		.mockResolvedValueOnce(Response.json({ error: { message: 'sensitive', errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 })));
	const result = await testYouTubeChannel('secret', '@preview').catch(youtubeDiagnostic);
	expect(result).toBe('YouTube API playlistItems: HTTP 403 (quotaExceeded)');
});

it('uses redirect manual for Workers compatibility and rejects 3xx redirects', async () => {
	const fetch = vi.fn()
		.mockResolvedValueOnce(new Response('', { status: 302, headers: { Location: 'https://evil.example' } }))
		.mockResolvedValueOnce(new Response('', { status: 301, headers: { Location: 'https://evil.example' } }));
	vi.stubGlobal('fetch', fetch);
	expect(await testYouTubeChannel('secret', '@redirect').catch(youtubeDiagnostic))
		.toBe('YouTube API channels: unexpected redirect (HTTP 302)');
	expect(fetch.mock.calls[0][1].redirect).toBe('manual');
	expect(await recentYouTubeUploads('@redirect').catch(youtubeDiagnostic))
		.toBe('YouTube public feed: unexpected redirect (HTTP 301)');
	expect(fetch.mock.calls[1][1].redirect).toBe('manual');
});
