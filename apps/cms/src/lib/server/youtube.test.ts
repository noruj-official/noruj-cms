import { afterEach, expect, it, vi } from 'vitest';
import { publicSiteOwnerEmail } from './public-owner.js';
import { getPublicYouTubeConfig, normalizeYouTubeHandle, readSiteYouTubeSettings } from './site-settings.js';
import { getYouTubeCatalog, testYouTubeChannel } from './youtube.js';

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
