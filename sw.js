/* Fuel Log service worker — app-shell cache so the logbook
 * works offline in the garage. Version the cache name on release. */
var CACHE_PREFIX = 'fuel-log-';
var CACHE = CACHE_PREFIX + 'v13';
var ASSETS = [
  './bike-families.js',
  './bike-art.js',
  './bike-picker.js',
  './', './styles.css', './polish.css', './app.js', './polish.js', './bike-hero.js',
  './sw-update.js', './bike-profile.js',
  './manifest.webmanifest',
  './assets/hero-fuel-log.svg',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); })
  );
});

/* Update button (sw-update.js): the waiting worker takes over only
 * when the user taps — no skipWaiting on install, or the button
 * would never get a waiting worker to show for. */
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      /* Cache Storage is per-origin and every Pocket Garage app
       * shares this origin: delete only THIS app's old caches
       * (same prefix, not the current version), never a sibling's. */
      return Promise.all(keys.filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(function (cached) {
      return cached || fetch(event.request).catch(function () {
        return event.request.mode === 'navigate' ? caches.match('./', { ignoreSearch: true }) : Response.error();
      });
    })
  );
});
