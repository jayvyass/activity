/* PULSE Service Worker — basic offline-first cache */
const VERSION = 'pulse-v1.0.0';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/utils.js',
  './js/storage.js',
  './js/tracker.js',
  './js/map.js',
  './js/share.js',
  './js/app.js',
  './icons/icon.svg',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(CORE).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  // Map tiles - cache opportunistically (network-first, cache fallback)
  if (req.url.includes('basemaps.cartocdn.com') || req.url.includes('tile.openstreetmap')) {
    e.respondWith(
      fetch(req).then((res) => {
        const clone = res.clone();
        caches.open(VERSION + '-tiles').then((c) => c.put(req, clone));
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // App shell - cache-first
  e.respondWith(
    caches.match(req).then((cached) =>
      cached || fetch(req).then((res) => {
        const clone = res.clone();
        if (res.ok) caches.open(VERSION).then((c) => c.put(req, clone));
        return res;
      }).catch(() => caches.match('./index.html'))
    )
  );
});
