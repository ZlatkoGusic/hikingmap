const C = 'hike-v103';
const PRECACHE = [
  './', 'index.html', 'manifest.json', 'hike-math.js',
  'css/leaflet.css', 'css/base.css', 'css/overlays.css', 'css/features.css',
  'css/modern-ui.css', 'css/theme-core.css', 'css/theme-views.css',
  'css/architects-daughter-latin.woff2', 'css/architects-daughter-latin-ext.woff2',
  'js/leaflet.min.js', 'js/app-core.js', 'js/app-alptopo.js', 'js/app-search.js', 'js/app-offline.js',
  'js/app-nav.js', 'js/app-ui.js', 'js/app-horizon.js', 'js/app-terrain3d.js', 'js/app-boot.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => Promise.all(PRECACHE.map(u => c.add(u).catch(() => {}))))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
