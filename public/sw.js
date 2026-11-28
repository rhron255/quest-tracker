// Quest Tracker service worker: makes the app installable and lets it open offline.
// Network-first, so an online device always gets the latest deploy; the cache is only
// a fallback. Only same-origin GETs are handled — Firebase traffic is left alone
// (Firestore has its own offline cache).
const CACHE = 'qt-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icons/icon-192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        // offline navigation to any route → the app shell
        if (req.mode === 'navigate') return (await caches.match('./')) ?? Response.error();
        return Response.error();
      }),
  );
});
