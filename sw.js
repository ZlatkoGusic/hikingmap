const C = 'hike-v111';
const MVT_CACHE = 'hike-mvt-v1';
const DEM_CACHE = 'hike-dem-v1';
const FONT_CACHE = 'hike-fonts-v1';
const PERSISTENT_CACHES = new Set([C, MVT_CACHE, DEM_CACHE, FONT_CACHE]);
const PRECACHE = [
  './', 'index.html', 'manifest.json', 'hike-math.js',
  'css/leaflet.css', 'css/base.css', 'css/overlays.css', 'css/features.css',
  'css/modern-ui.css', 'css/theme-core.css', 'css/theme-views.css',
  'css/architects-daughter-latin.woff2', 'css/architects-daughter-latin-ext.woff2',
  'js/leaflet.min.js', 'js/app-core.js', 'js/app-alptopo.js', 'js/app-search.js', 'js/app-offline.js',
  'js/app-nav.js', 'js/app-ui.js', 'js/app-horizon.js', 'js/app-terrain3d.js', 'js/app-boot.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(C).then(c => Promise.all(PRECACHE.map(u => c.add(u).catch(() => {}))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Never delete persistent offline map & font caches during app version upgrades!
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => !PERSISTENT_CACHES.has(k)).map(k => caches.delete(k))))
      .then(() => clients.claim())
  );
});

async function cacheFirstTile(req, cacheName, matchMvtSuffix) {
  const cache = await caches.open(cacheName);
  const direct = await cache.match(req);
  if (direct && direct.ok) return direct;
  if (matchMvtSuffix) {
    const m = req.url.match(/\/(\d+\/\d+\/\d+\.pbf)(?:\?|$)/);
    if (m) {
      const suffix = '/' + m[1];
      const keys = await cache.keys();
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].url.endsWith(suffix)) {
          const hit = await cache.match(keys[i]);
          if (hit && hit.ok) return hit;
        }
      }
    }
  }
  const resp = await fetch(req);
  if (resp && resp.ok) {
    cache.put(req, resp.clone()).catch(() => {});
  }
  return resp;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);

  // Cache-First for Alpska Topo & offline vector MVT tiles + OpenFreeMap TileJSON
  if (u.hostname === 'tiles.openfreemap.org' && (u.pathname.endsWith('.pbf') || u.pathname === '/planet')) {
    e.respondWith(cacheFirstTile(e.request, MVT_CACHE, u.pathname.endsWith('.pbf')));
    return;
  }

  // Cache-First for AWS Terrarium DEM tiles (hillshade + contours + 3D relief)
  if (u.hostname === 's3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/terrarium/')) {
    e.respondWith(cacheFirstTile(e.request, DEM_CACHE, false));
    return;
  }

  // Cache-First for Google Fonts CSS & .woff2 glyphs (Noto Sans & Noto Serif for Alpska Topo labels)
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(cacheFirstTile(e.request, FONT_CACHE, false));
    return;
  }

  // Same-origin app shell (Network-First with offline fallback to precache)
  if (u.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r && r.ok) {
          const cp = r.clone();
          caches.open(C).then(c => c.put(e.request, cp)).catch(() => {});
        }
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});
