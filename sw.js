const C = 'hike-v192';
const MVT_CACHE = 'hike-mvt-v1';
const DEM_CACHE = 'hike-dem-v1';
const FONT_CACHE = 'hike-fonts-v1';
const RENDERED_CACHE = 'hike-alptopo-rendered-v1';
const PERSISTENT_CACHES = new Set([C, MVT_CACHE, DEM_CACHE, FONT_CACHE, RENDERED_CACHE]);
const PRECACHE = [
  './', 'index.html', 'privacy.html', 'terms.html', 'legal.css', 'manifest.json', 'hike-math.js',
  'js/math/constants.js', 'js/math/geo.js', 'js/math/compass.js', 'js/math/protractor.js',
  'js/math/weather.js', 'js/math/weather-search.js', 'js/math/search-parse.js', 'js/math/search-rank.js', 'js/math/travel-place-parse.js', 'js/math/travel-place-math.js',
  'js/math/route-core.js', 'js/math/route-routing.js', 'js/math/route-rank.js', 'js/math/route-hybrid.js', 'js/math/route-geometry.js', 'js/math/route-elevation.js',
  'js/math/roundabout.js', 'js/math/turns-parse.js', 'js/math/turns-osrm.js', 'js/math/turns-fallback.js', 'js/math/turns-nav.js',
  'js/math/car-snap.js', 'js/math/car-motion.js', 'js/math/car-zoom.js', 'js/math/nav-guard.js',
  'js/math/mvt-peaks.js', 'js/math/mvt-decoder.js', 'js/math/mvt-detail.js', 'js/math/road-labels.js',
  'js/math/offline-catalog.js', 'js/math/offline-catalog-i18n.js', 'js/math/offline-tiles.js', 'js/math/offline-cache.js',
  'js/math/tile-fetch.js', 'js/math/tile-recovery.js',
  'js/math/horizon-catalog.js', 'js/math/horizon-profile.js', 'js/math/horizon-los.js', 'js/math/horizon-render-math.js', 'js/math/horizon-targets.js', 'js/math/horizon-layout.js',
  'js/math/alptopo-relief-palette.js', 'js/math/alptopo-relief.js', 'js/math/alptopo-contours.js', 'js/math/alptopo-classify.js', 'js/math/alptopo-labels.js',
  'js/math/alptopo-style-palette.js', 'js/math/alptopo-ranges-world.js', 'js/math/alptopo-ranges-europe.js', 'js/math/alptopo-ranges-global.js', 'js/math/alptopo-style-ranges.js', 'js/math/alptopo-style-contours.js', 'js/math/alptopo-style-water.js', 'js/math/alptopo-style-terrain.js', 'js/math/alptopo-style-base.js', 'js/math/alptopo-style-trails.js', 'js/math/alptopo-style-roads.js', 'js/math/alptopo-style-pois.js', 'js/math/alptopo-style-peaks.js', 'js/math/alptopo-style-labels-places.js', 'js/math/alptopo-style-labels.js', 'js/math/alptopo-style.js',
  'js/math/terrain-3d.js', 'js/math/terrain-3d-camera.js', 'js/math/ui-state.js', 'js/math/ui-controls.js', 'js/math/map-viewport.js', 'js/math/dem-terrain.js', 'js/math/solar-horizon.js', 'js/math/bearing-calc.js', 'js/math/bearing-overlay-math.js', 'js/math/bearing-present.js', 'js/math/measure-calc.js', 'js/math/measure-present.js', 'js/math/radius-calc.js', 'js/math/radius-sample.js', 'js/math/radius-present.js', 'js/math/marker-presets.js', 'js/math/marker-model.js', 'js/math/marker-gpx.js', 'js/math/route-plan-model.js', 'js/math/route-plan-calc.js', 'js/math/route-plan-gpx.js', 'js/math/route-profile-geom.js', 'js/math/point-info-present.js', 'js/math/return-zone-model.js', 'js/math/return-zone-iso.js', 'js/math/return-zone-grid.js', 'js/math/return-zone-contour.js', 'js/math/return-zone-present.js', 'js/math/nav-alert-and-dedupe.js', 'js/math/offline-location.js', 'js/math/png-decode.js', 'js/math/map-perf.js', 'js/math/entitlements-math.js', 'js/math/i18n-math.js', 'js/math/tools-i18n-en.js', 'js/math/tools-i18n-bs.js', 'js/math/tools-i18n.js',
  'css/maplibre-gl.css', 'css/base.css', 'css/overlays.css', 'css/features.css',
  'css/modern-ui.css', 'css/theme-core.css', 'css/theme-views.css',
  'css/base/01-tokens-and-shell.css', 'css/base/02-deck-and-crosshair.css',
  'css/overlays/01-cockpit-windows.css', 'css/overlays/02-nav-and-placesign.css', 'css/overlays/03-keyboards-docks-and-search.css', 'css/overlays/04-touch-mode.css',
  'css/features/01-weather.css', 'css/features/02-oled-and-horizon.css', 'css/features/03-offline-and-terrain3d.css',
  'css/modern/01-bars-and-menu.css', 'css/modern/02-panels-and-views.css', 'css/modern/03-icons-frame-and-desktop.css',
  'css/core/00-vp-field-tokens.css', 'css/core/01-tokens-and-shell.css', 'css/core/02-menu-and-windows.css', 'css/core/03-buttons-and-search.css', 'css/core/04-popups-dock-and-calbar.css',
  'css/core/05-night-mode-polish.css', 'css/core/06-vp-host-and-glove.css', 'css/core/07-vp-card-head-and-pills.css', 'css/core/08-vp-body-solar-and-actions.css', 'css/core/08b-vp-point-info.css',
  'css/core/09-vp-bearing.css', 'css/core/08c-vp-bearing.css', 'css/core/10-vp-measure.css', 'css/core/11-vp-radius.css', 'css/core/12-vp-markers-card.css', 'css/core/12b-vp-markers-editor.css',
  'css/core/13-vp-markers-list-and-bridge.css', 'css/core/14-vp-route-plan-card.css', 'css/core/15-vp-route-plan-profile-and-glove.css', 'css/core/08d-vp-route.css', 'css/core/08e-vp-radius.css', 'css/core/08f-vp-measure.css', 'css/core/08g-vp-measure-profile.css', 'css/core/08h-vp-horizon.css', 'css/core/08i-vp-route-to.css', 'css/core/08j-vp-return-zone.css', 'css/core/08k-vp-rz-strip.css', 'css/core/16-vp-cross-menu.css', 'css/core/17-vp-account.css', 'css/core/18-vp-auth.css', 'css/core/19-vp-account-field.css', 'css/core/20-vp-chrome-field.css', 'css/core/21-vp-context-bar.css', 'css/core/22-vp-panels-field.css', 'css/core/23-vp-search-field.css', 'css/core/24-vp-info-field.css', 'css/core/25-vp-layers-offline-field.css', 'css/core/26-vp-tool-cards-field.css', 'css/core/27-vp-nav-field.css', 'css/core/28-vp-route-marker-field.css', 'css/core/29-vp-measure-azimuth-field.css', 'css/core/30-vp-radius-point-field.css', 'css/core/31-vp-overlay-pills-field.css', 'css/core/32-vp-horizon-weather-field.css',
  'css/views/01-nav-banner.css', 'css/views/02-car-nav-and-placesign.css', 'css/views/03-horizon-weather-offline.css', 'css/views/04-visibility-and-night-views.css',
  'css/architects-daughter-latin.woff2', 'css/architects-daughter-latin-ext.woff2',
  'js/maplibre-gl.mjs', 'js/maplibre-gl-worker.mjs', 'js/maplibre-contour.min.js', 'js/bridge/geometry.js', 'js/bridge/dem-dedup.js', 'js/bridge/dem-cache-core.js', 'js/bridge/contour-worker.js', 'js/bridge/contour-setup.js', 'js/bridge/relief-worker-rz.js', 'js/bridge/relief-worker.js', 'js/bridge/relief-worker-client.js', 'js/bridge/relief-protocol.js', 'js/bridge/protocols.js', 'js/bridge/sprites.js', 'js/bridge/overlays.js', 'js/bridge/marker.js', 'js/bridge/detail-sync.js', 'js/bridge/map-layers.js', 'js/bridge/camera-base.js', 'js/bridge/camera-carnav.js', 'js/bridge/map-events.js', 'js/bridge/map-adapter.js', 'js/maplibre-bridge.js',
  'js/i18n/en-shell.js', 'js/i18n/bs-shell.js', 'js/i18n/en-account.js', 'js/i18n/bs-account.js', 'js/i18n/en-nav.js', 'js/i18n/bs-nav.js', 'js/i18n/en-compass.js', 'js/i18n/bs-compass.js', 'js/i18n/en-tools.js', 'js/i18n/bs-tools.js', 'js/i18n/en-plan.js', 'js/i18n/bs-plan.js', 'js/i18n/en-offline.js', 'js/i18n/bs-offline.js', 'js/i18n/en-search.js', 'js/i18n/bs-search.js', 'js/i18n/en-horizon.js', 'js/i18n/bs-horizon.js',
  'js/map/map-exonyms-bs.js', 'js/map/map-lang.js',
  'js/core/state.js', 'js/core/icons.js', 'js/core/idb.js', 'js/core/i18n.js', 'js/core/entitlements.js', 'js/core/auth.js', 'js/core/sync-store.js', 'js/core/sync-transfer.js', 'js/core/sync.js', 'js/core/mvt-canvas.js', 'js/core/mvt-cache.js', 'js/core/map-init.js', 'js/core/profile.js', 'js/core/dem-worker-host.js', 'js/core/dem-query.js', 'js/core/travel-place-mvt.js', 'js/core/travel-place.js', 'js/core/gps-card.js', 'js/core/gps.js', 'js/core/bearing-overlay.js', 'js/core/protractor.js', 'js/core/radius.js', 'js/core/measure-overlay.js', 'js/core/measure-tool.js', 'js/core/radius-layer.js', 'js/core/radius-peaks.js', 'js/core/radius-tool.js', 'js/core/marker-layer.js', 'js/core/marker-store.js', 'js/core/marker-relocate.js', 'js/core/marker-draft.js', 'js/core/marker-tool.js', 'js/core/route-plan-layer.js', 'js/core/route-plan-router.js', 'js/core/route-plan-tool.js', 'js/core/return-zone-worker.js', 'js/core/return-zone-layer.js', 'js/core/return-zone-route-sync.js', 'js/core/return-zone-eval.js', 'js/core/return-zone-engine.js', 'js/core/tool-exports.js', 'js/core/tools.js', 'js/app-core.js', 'js/app-alptopo.js', 'js/search/state.js', 'js/search/text.js', 'js/search/recent-nav.js', 'js/search/local-index.js', 'js/search/providers.js', 'js/search/results-ui.js', 'js/search/live.js', 'js/search/tracks.js', 'js/search/power.js', 'js/search/recording.js', 'js/app-search.js', 'js/offline/state.js', 'js/offline/storage.js', 'js/offline/fetch.js', 'js/offline/pipeline.js', 'js/offline/hub-cards.js', 'js/offline/hub-actions.js', 'js/offline/hub-ui.js', 'js/offline/dl-dialog.js', 'js/offline/downloads.js', 'js/offline/frame-ui.js', 'js/offline/frame-dl.js', 'js/app-offline.js',
  'js/nav/state.js', 'js/nav/audio.js', 'js/nav/scale-sun-sos.js', 'js/nav/route-providers.js', 'js/nav/route-cache.js', 'js/nav/route-api.js', 'js/nav/nav-core.js', 'js/nav/compass-ui.js', 'js/nav/compass-heading.js', 'js/nav/compass-dial.js', 'js/nav/compass-sky-ui.js', 'js/nav/compass-sky.js', 'js/nav/route-card-format.js', 'js/nav/route-card.js', 'js/nav/route-map-draw.js', 'js/nav/route-view.js', 'js/nav/route-planner-fetch.js', 'js/nav/route-planner.js', 'js/nav/markers.js', 'js/nav/car-nav-ui.js', 'js/nav/car-nav.js', 'js/nav/nav-rz-camera.js', 'js/nav/nav-hud.js', 'js/nav/nav-update.js', 'js/nav/nav-session.js', 'js/app-nav.js', 'js/ui/state.js', 'js/ui/platform.js', 'js/ui/layers.js', 'js/ui/bottom-bar-tools.js', 'js/ui/bottom-bar-render.js', 'js/ui/bottom-bar-context.js', 'js/ui/sheet-dismiss.js', 'js/ui/tool-card-layout.js', 'js/ui/nav-banner-layout.js', 'js/ui/hud-bar.js', 'js/ui/snap.js', 'js/ui/weather-icons.js', 'js/ui/weather-chart-layers.js', 'js/ui/weather-chart.js', 'js/ui/weather-open.js', 'js/ui/hud-dom.js', 'js/ui/hud.js', 'js/ui/point-info-view.js', 'js/ui/point-info.js', 'js/ui/bearing-card-view.js', 'js/ui/bearing-card.js', 'js/ui/measure-profile-svg.js', 'js/ui/measure-card.js', 'js/ui/radius-card-view.js', 'js/ui/radius-card.js', 'js/ui/marker-icons.js', 'js/ui/marker-card-sheet.js', 'js/ui/marker-card-views.js', 'js/ui/glove-spatial-nav.js', 'js/ui/marker-card.js', 'js/ui/route-plan-svg.js', 'js/ui/route-plan-views.js', 'js/ui/route-plan-card.js', 'js/ui/return-zone-view.js', 'js/ui/return-zone-card.js', 'js/ui/radius-tracks.js', 'js/ui/keyboards.js', 'js/ui/touch-mode.js', 'js/ui/account-profile.js', 'js/ui/account-auth-view.js', 'js/ui/account-sync-view.js', 'js/ui/account-hub-view.js', 'js/ui/account-plan-view.js', 'js/ui/account-lang-view.js', 'js/ui/account-views.js', 'js/ui/account-sheet.js', 'js/ui/menu-cross.js', 'js/ui/menu-items.js', 'js/ui/theme-controller.js', 'js/ui/menu-core.js', 'js/ui/key-back.js', 'js/ui/key-dispatch.js', 'js/ui/deck-buttons.js', 'js/ui/menu-slide-keys.js', 'js/app-ui.js', 'js/horizon/state.js', 'js/horizon/dem.js', 'js/horizon/mvt-peaks.js', 'js/horizon/targets.js', 'js/horizon/map-sync.js', 'js/horizon/render-terrain.js', 'js/horizon/render.js', 'js/horizon/drawer.js', 'js/horizon/gestures.js', 'js/horizon/glove-nav.js', 'js/horizon/controls.js', 'js/app-horizon.js', 'js/terrain3d/gestures.js', 'js/app-terrain3d.js', 'js/app-boot.js',
  'js/legal/legal-page.js', 'js/legal/privacy-bs.js', 'js/legal/terms-bs.js',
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

const HTML_CT_RE = /text\/html|application\/xhtml/i;
const HTML_BODY_RE = /^\s*<(?:!doctype|!--|\?xml|html|head|body|title|h[1-6]|div|p|pre|center|script|meta|error)\b/i;
const mvtSuffixIndex = new Map();
let mvtSuffixReady = false;
let mvtSuffixPromise = null;

function isHtmlBuffer(contentType, buf) {
  if (contentType && HTML_CT_RE.test(String(contentType))) return true;
  if (!buf || buf.byteLength <= 0) return false;
  const u8 = new Uint8Array(buf);
  const len = Math.min(u8.length, 64);
  let i = 0;
  while (i < len && (u8[i] === 0x20 || u8[i] === 0x09 || u8[i] === 0x0a || u8[i] === 0x0d)) i++;
  if (i >= len || u8[i] !== 0x3c) return false;
  let head = '';
  for (let j = i; j < len; j++) head += String.fromCharCode(u8[j]);
  return HTML_BODY_RE.test(head);
}

function isValidTileBuffer(sourceId, status, buf, contentType) {
  if (status !== 200 || !buf || buf.byteLength <= 0) return false;
  if (sourceId === 'alptopo-dem') {
    if (buf.byteLength < 64) return false;
    const b = new Uint8Array(buf);
    if (b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return false;
  } else if (isHtmlBuffer(contentType, buf)) {
    return false;
  }
  return true;
}

async function matchMvtSuffixFallback(cache, reqUrl) {
  const m = String(reqUrl || '').match(/\/(\d+\/\d+\/\d+\.pbf)(?:$|[?#])/i);
  if (!m) return null;
  const suffix = '/' + m[1];
  if (!mvtSuffixReady) {
    if (!mvtSuffixPromise) {
      mvtSuffixPromise = cache.keys().then(keys => {
        for (let i = 0; i < keys.length; i++) {
          const u = keys[i].url;
          const km = u.match(/\/(\d+\/\d+\/\d+\.pbf)(?:$|[?#])/i);
          if (km) {
            const sfx = '/' + km[1];
            if (!mvtSuffixIndex.has(sfx) || u.indexOf('/__alptopo_cache__/') >= 0) mvtSuffixIndex.set(sfx, u);
          }
        }
        mvtSuffixReady = true;
      }).catch(() => { mvtSuffixReady = true; }).finally(() => { mvtSuffixPromise = null; });
    }
    await mvtSuffixPromise;
  }
  const altUrl = mvtSuffixIndex.get(suffix);
  if (!altUrl) return null;
  const hit = await cache.match(altUrl);
  if (hit && hit.status === 200 && !HTML_CT_RE.test(hit.headers.get('content-type') || '')) return hit;
  return null;
}

async function cacheFirstTile(req, cacheName, sourceId) {
  const cache = await caches.open(cacheName);
  const canonKey = canonicalTileKey(req.url, sourceId);

  // 1) Fast O(1) lookup by normalized sourceId/z/x/y key
  if (canonKey) {
    const canonHit = await cache.match(canonKey);
    if (canonHit && canonHit.status === 200 && !HTML_CT_RE.test(canonHit.headers.get('content-type') || '')) {
      return canonHit;
    }
  }

  // 2) Legacy exact-URL fallback (O(1))
  const direct = await cache.match(req);
  if (direct && direct.status === 200 && !HTML_CT_RE.test(direct.headers.get('content-type') || '')) {
    return direct;
  }

  // 3) Network fetch when online (never run O(N) cache.keys() on the online miss path!)
  try {
    const resp = await fetch(req);
    if (resp && resp.ok && resp.status === 200) {
      const ct = resp.headers.get('content-type') || '';
      try {
        const ab = await resp.clone().arrayBuffer();
        if (isValidTileBuffer(sourceId, resp.status, ab, ct)) {
          const storeKey = canonKey || req;
          const storeCt = ct || (sourceId === 'alptopo-dem' ? 'image/png' : 'application/octet-stream');
          cache.put(storeKey, new Response(ab, { status: 200, headers: { 'Content-Type': storeCt } })).catch(() => {});
          if (sourceId === 'alptopo-vec' && canonKey) {
            const sm = req.url.match(/\/(\d+\/\d+\/\d+\.pbf)(?:$|[?#])/i);
            if (sm) mvtSuffixIndex.set('/' + sm[1], canonKey);
          }
        }
      } catch (e) {}
      return resp;
    }
    // Non-200 response: check legacy MVT suffix cache as fallback before returning error response
    if (sourceId === 'alptopo-vec') {
      const sfxHit = await matchMvtSuffixFallback(cache, req.url);
      if (sfxHit) return sfxHit;
    }
    return resp;
  } catch (err) {
    // Offline / network failure: fall back to indexed legacy MVT suffix lookup
    if (sourceId === 'alptopo-vec') {
      const sfxHit = await matchMvtSuffixFallback(cache, req.url).catch(() => null);
      if (sfxHit) return sfxHit;
    }
    return new Response('', { status: 503, statusText: 'Offline' });
  }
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

  // Same-origin legal documents (/privacy, /terms with optional trailing slash or ?lang= query -> never index.html)
  if (u.origin !== location.origin) return;
  // Network-only bypass for all Worker API routes (including /api/auth/* — never cached)
  const p = u.pathname;
  if (p === '/api' || p.startsWith('/api/')) return;
  const legalDoc = (p === '/privacy' || p === '/privacy/' || p === '/privacy.html')
    ? 'privacy.html'
    : ((p === '/terms' || p === '/terms/' || p === '/terms.html') ? 'terms.html' : '');
  if (legalDoc) {
    e.respondWith(
      fetch(e.request)
        .then(r => {
          if (r && r.ok) {
            const cp = r.clone();
            caches.open(C).then(c => c.put(legalDoc, cp)).catch(() => {});
          }
          return r;
        })
        .catch(() => caches.match(legalDoc))
    );
    return;
  }

  // Same-origin app shell (Network-First with offline fallback to precache; ignoreSearch supports ?v=6.21.0 worker URLs)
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
