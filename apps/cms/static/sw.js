// Minimal service worker for Flow PWA installability.
// Never caches /api/ responses, /s/ shared pages, or authenticated HTML documents.
const CACHE_NAME = 'flow-shell-v1';
const STATIC_ASSETS = ['/manifest.webmanifest'];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE_NAME)
			.then((cache) => cache.addAll(STATIC_ASSETS))
			.catch(() => {})
	);
	self.skipWaiting();
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;
	// Never cache private API data, auth, or shared pages.
	if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/s/')) return;
	if (url.pathname.startsWith('/_app/immutable/')) {
		event.respondWith(
			caches.match(req).then(
				(cached) =>
					cached ||
					fetch(req).then((res) => {
						if (res.ok) {
							const copy = res.clone();
							void caches.open(CACHE_NAME).then((c) => c.put(req, copy));
						}
						return res;
					})
			)
		);
	}
});
