const C = 'hike-v136';
const MVT_CACHE = 'hike-mvt-v1';
const DEM_CACHE = 'hike-dem-v1';
const FONT_CACHE = 'hike-fonts-v1';
const RENDERED_CACHE = 'hike-alptopo-rendered-v1';
const PERSISTENT_CACHES = new Set([C, MVT_CACHE, DEM_CACHE, FONT_CACHE, RENDERED_CACHE]);
const PRECACHE = [
  './', 'index.html', 'manifest.json', 'hike-math.js',
  'js/math/constants.js', 'js/math/geo.js', 'js/math/compass.js', 'js/math/protractor.js',
  'js/math/weather.js', 'js/math/weather-search.js', 'js/math/search-parse.js', 'js/math/search-rank.js',
  'js/math/route-core.js', 'js/math/route-geometry.js',
  'js/math/roundabout.js', 'js/math/turns-parse.js', 'js/math/turns-nav.js',
  'js/math/car-snap.js', 'js/math/car-motion.js',
  'js/math/mvt-peaks.js', 'js/math/mvt-decoder.js', 'js/math/road-labels.js',
  'js/math/offline-catalog.js', 'js/math/offline-tiles.js', 'js/math/offline-cache.js',
  'js/math/horizon-catalog.js', 'js/math/horizon-profile.js', 'js/math/horizon-targets.js', 'js/math/horizon-layout.js',
  'js/math/alptopo-relief.js', 'js/math/alptopo-contours.js', 'js/math/alptopo-classify.js', 'js/math/alptopo-labels.js',
  'js/math/alptopo-style-palette.js', 'js/math/alptopo-style-base.js', 'js/math/alptopo-style-roads.js', 'js/math/alptopo-style-labels.js', 'js/math/alptopo-style.js',
  'js/math/terrain-3d.js', 'js/math/ui-state.js', 'js/math/map-viewport.js',
  'css/maplibre-gl.css', 'css/base.css', 'css/overlays.css', 'css/features.css',
  'css/modern-ui.css', 'css/theme-core.css', 'css/theme-views.css',
  'css/architects-daughter-latin.woff2', 'css/architects-daughter-latin-ext.woff2',
  'js/maplibre-gl.mjs', 'js/maplibre-gl-worker.mjs', 'js/maplibre-contour.min.js', 'js/maplibre-bridge.js',
  'js/app-core.js', 'js/app-alptopo.js', 'js/app-search.js', 'js/app-offline.js',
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

function canonicalTileKey(reqUrl, sourceId) {
  if (sourceId === 'alptopo-vec') {
    const m = String(reqUrl || '').match(/\/(\d+)\/(\d+)\/(\d+)\.pbf(?:$|[?#])/i);
    if (m) return '/__alptopo_cache__/alptopo-vec/' + m[1] + '/' + m[2] + '/' + m[3];
  } else if (sourceId === 'alptopo-dem') {
    const m = String(reqUrl || '').match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png(?:$|[?#])/i);
    if (m) return '/__alptopo_cache__/alptopo-dem/' + m[1] + '/' + m[2] + '/' + m[3];
  } else if (sourceId === 'alptopo-glyph') {
    const m = String(reqUrl || '').match(/\/fonts\/([^/]+)\/(\d+-\d+\.pbf)(?:$|[?#])/i);
    if (m) {
      try {
        return '/__alptopo_cache__/alptopo-glyph/' + encodeURIComponent(decodeURIComponent(m[1])) + '/' + m[2];
      } catch (e) {
        return '/__alptopo_cache__/alptopo-glyph/' + m[1] + '/' + m[2];
      }
    }
  }
  return '';
}

function isValidTileBuffer(sourceId, status, buf) {
  if (status !== 200 || !buf || buf.byteLength <= 0) return false;
  if (sourceId === 'alptopo-dem') {
    if (buf.byteLength < 64) return false;
    const b = new Uint8Array(buf);
    if (b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return false;
  }
  return true;
}

async function cacheFirstTile(req, cacheName, sourceId) {
  const cache = await caches.open(cacheName);
  const canonKey = canonicalTileKey(req.url, sourceId);

  // 1) Fast O(1) lookup by normalized sourceId/z/x/y key
  if (canonKey) {
    const canonHit = await cache.match(canonKey);
    if (canonHit && canonHit.status === 200) return canonHit;
  }

  // 2) Legacy exact-URL fallback (backward compatibility with previously cached tiles)
  const direct = await cache.match(req);
  if (direct && direct.status === 200) return direct;

  // 3) Legacy versioned MVT suffix fallback (when OpenFreeMap updates its planet version stamp)
  if (sourceId === 'alptopo-vec') {
    const m = req.url.match(/\/(\d+\/\d+\/\d+\.pbf)(?:\?|$)/);
    if (m) {
      const suffix = '/' + m[1];
      const keys = await cache.keys();
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].url.endsWith(suffix)) {
          const hit = await cache.match(keys[i]);
          if (hit && hit.status === 200) return hit;
        }
      }
    }
  }

  // 4) Network fallback when online; strictly cache ONLY HTTP 200 with non-empty (and valid PNG for DEM) body
  const resp = await fetch(req);
  if (resp && resp.ok && resp.status === 200) {
    try {
      const ab = await resp.clone().arrayBuffer();
      if (isValidTileBuffer(sourceId, resp.status, ab)) {
        const storeKey = canonKey || req;
        const ct = resp.headers.get('content-type') || (sourceId === 'alptopo-dem' ? 'image/png' : 'application/octet-stream');
        cache.put(storeKey, new Response(ab, { status: 200, headers: { 'Content-Type': ct } })).catch(() => {});
      }
    } catch (e) {}
  }
  return resp;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);

  // Cache-First for MapLibre SDF font glyphs (.pbf) from OpenFreeMap
  if (u.hostname === 'tiles.openfreemap.org' && u.pathname.startsWith('/fonts/') && u.pathname.endsWith('.pbf')) {
    e.respondWith(cacheFirstTile(e.request, FONT_CACHE, 'alptopo-glyph'));
    return;
  }

  // Cache-First with canonical sourceId/z/x/y normalization for Alpska Topo MVT vector tiles + TileJSON
  if ((u.hostname === 'tiles.openfreemap.org' && (u.pathname.endsWith('.pbf') || u.pathname === '/planet')) ||
      /\/\d+\/\d+\/\d+\.pbf$/i.test(u.pathname)) {
    e.respondWith(cacheFirstTile(e.request, MVT_CACHE, u.pathname.endsWith('.pbf') ? 'alptopo-vec' : ''));
    return;
  }

  // Cache-First with canonical sourceId/z/x/y normalization for AWS Terrarium DEM tiles
  if ((u.hostname === 's3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/terrarium/')) ||
      /\/terrarium\/\d+\/\d+\/\d+\.png$/i.test(u.pathname)) {
    e.respondWith(cacheFirstTile(e.request, DEM_CACHE, 'alptopo-dem'));
    return;
  }

  // Cache-First for Google Fonts CSS & .woff2 glyphs (Noto Sans for UI/labels)
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(cacheFirstTile(e.request, FONT_CACHE, ''));
    return;
  }

  // Same-origin app shell (Network-First with offline fallback to precache; ignoreSearch supports ?v=6.21.0 worker URLs)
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
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
