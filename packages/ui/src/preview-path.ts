export function previewPath(slug: string, videoSlug = 'videos'): string {
	switch (slug) {
		case 'home':
		case '_header':
		case '_footer':
			return '/';
		case '_blog':
			return '/studio';
		case '_videos':
			return '/' + encodeURIComponent(videoSlug || 'videos');
		default:
			return '/' + encodeURIComponent(slug);
	}
}

export function matchesPreview(kind: unknown, slug: string, path: string, videoSlug: string) {
	const chrome = ['_header', '_footer', '_blog', '_videos'].includes(slug);
	return kind === (chrome ? 'chrome' : 'page') && previewPath(slug, videoSlug) === (path.replace(/\/$/, '') || '/');
}
