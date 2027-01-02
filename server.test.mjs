import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from './server.js';
import { resolveBottomBarContext } from './js/ui/bottom-bar-context.js';
import { resolveActiveToolBar } from './js/ui/bottom-bar-tools.js';
import { computeToolZoomLayout } from './js/ui/tool-card-layout.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Express static server routes', async (t) => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  await t.test('GET / serves modular index.html', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
    const body = await res.text();
    assert.match(body, /<title>ViaPeak<\/title>/);
    assert.match(body, /<meta name="application-name" content="ViaPeak">/);
    assert.match(body, /<meta name="apple-mobile-web-app-title" content="ViaPeak">/);
    assert.match(body, /\.\/css\/base\.css/);
    assert.match(body, /\.\/css\/overlays\.css/);
    assert.match(body, /\.\/css\/features\.css/);
    assert.match(body, /\.\/css\/modern-ui\.css/);
    assert.match(body, /\.\/css\/theme-core\.css/);
    assert.match(body, /\.\/css\/theme-views\.css/);
    assert.match(body, /\.\/js\/app-core\.js/);
    assert.doesNotMatch(body, /id="t3dBtn"/);
    assert.doesNotMatch(body, /id="tBackBtn"/);
    assert.match(body, /id="vpCtxBar"/);
    assert.match(body, /id="vpSheetBackdrop"/);
    assert.match(body, /id="tLayersBtn"/);
    assert.match(body, /id="tLocBtn"/);
    assert.doesNotMatch(body, /id="tNorthBtn"/);
    assert.match(body, /<body data-theme="day" class="g-touch">/);
    assert.match(body, /id="gDeck"[^>]*hidden/);
    assert.match(body, /id="calPill"[^>]*gOpenCompassAlignPrompt\(\)/);
    assert.match(body, /\.\/manifest\.json/);
  });

  await t.test('GET /index.html serves index.html', async () => {
    const res = await fetch(`${baseUrl}/index.html`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
  });

  await t.test('GET /sw.js serves service worker script', async () => {
    const res = await fetch(`${baseUrl}/sw.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /javascript/);
    const body = await res.text();
    assert.match(body, /caches\.open/);
    assert.match(body, /const C = 'hike-v192'/);
    assert.doesNotMatch(body, /hike-v15\d|hike-v16\d|hike-v17\d/);
    assert.match(body, /if \(p === '\/api' \|\| p\.startsWith\('\/api\/'\)\) return;/);
    assert.match(body, /tile-fetch\.js/);
    assert.match(body, /tile-recovery\.js/);
    for (const mod of [
      'js/map/map-exonyms-bs.js', 'js/map/map-lang.js',
      'js/math/offline-catalog-i18n.js', 'js/math/travel-place-parse.js', 'js/math/travel-place-math.js', 'js/math/entitlements-math.js', 'js/math/i18n-math.js', 'js/math/tools-i18n-en.js', 'js/math/tools-i18n-bs.js', 'js/math/tools-i18n.js', 'js/i18n/en-shell.js', 'js/i18n/bs-shell.js', 'js/i18n/en-account.js', 'js/i18n/bs-account.js', 'js/i18n/en-nav.js', 'js/i18n/bs-nav.js', 'js/i18n/en-compass.js', 'js/i18n/bs-compass.js', 'js/i18n/en-tools.js', 'js/i18n/bs-tools.js', 'js/i18n/en-plan.js', 'js/i18n/bs-plan.js', 'js/i18n/en-offline.js', 'js/i18n/bs-offline.js', 'js/i18n/en-search.js', 'js/i18n/bs-search.js', 'js/i18n/en-horizon.js', 'js/i18n/bs-horizon.js', 'js/math/ui-controls.js', 'js/math/horizon-los.js', 'js/math/horizon-render-math.js', 'js/math/terrain-3d-camera.js',
      'js/math/dem-terrain.js', 'js/math/solar-horizon.js', 'js/math/bearing-calc.js', 'js/math/bearing-overlay-math.js', 'js/math/bearing-present.js', 'js/math/measure-calc.js', 'js/math/measure-present.js', 'js/math/radius-calc.js', 'js/math/radius-sample.js', 'js/math/radius-present.js', 'js/math/marker-presets.js', 'js/math/marker-model.js', 'js/math/marker-gpx.js', 'js/math/route-plan-model.js', 'js/math/route-plan-calc.js', 'js/math/route-plan-gpx.js', 'js/math/route-profile-geom.js', 'js/math/point-info-present.js', 'js/math/return-zone-model.js', 'js/math/return-zone-iso.js', 'js/math/return-zone-grid.js', 'js/math/return-zone-contour.js', 'js/math/return-zone-present.js', 'js/math/nav-alert-and-dedupe.js', 'js/math/offline-location.js', 'js/math/png-decode.js', 'js/math/map-perf.js',
      'js/math/car-zoom.js', 'js/math/nav-guard.js', 'js/math/turns-osrm.js', 'js/math/turns-fallback.js',
      'js/math/route-elevation.js', 'js/math/route-routing.js', 'js/math/route-rank.js', 'js/math/route-hybrid.js', 'js/math/mvt-detail.js',
      'js/math/alptopo-relief-palette.js', 'js/math/alptopo-ranges-world.js', 'js/math/alptopo-ranges-europe.js', 'js/math/alptopo-ranges-global.js', 'js/math/alptopo-style-ranges.js', 'js/math/alptopo-style-contours.js', 'js/math/alptopo-style-water.js', 'js/math/alptopo-style-pois.js', 'js/math/alptopo-style-peaks.js', 'js/math/alptopo-style-labels-places.js', 'js/math/alptopo-style-terrain.js', 'js/math/alptopo-style-trails.js',
      'js/bridge/geometry.js', 'js/bridge/dem-dedup.js', 'js/bridge/dem-cache-core.js', 'js/bridge/contour-worker.js', 'js/bridge/contour-setup.js', 'js/bridge/relief-worker-rz.js', 'js/bridge/relief-worker.js', 'js/bridge/relief-worker-client.js', 'js/bridge/relief-protocol.js', 'js/bridge/protocols.js', 'js/bridge/sprites.js',
      'js/bridge/overlays.js', 'js/bridge/marker.js', 'js/bridge/detail-sync.js',
      'js/bridge/map-layers.js', 'js/bridge/camera-base.js', 'js/bridge/camera-carnav.js',
      'js/bridge/map-events.js', 'js/bridge/map-adapter.js', 'js/maplibre-bridge.js',
      'js/core/state.js', 'js/core/icons.js', 'js/core/idb.js', 'js/core/i18n.js', 'js/core/entitlements.js', 'js/core/auth.js', 'js/core/sync-store.js', 'js/core/sync-transfer.js', 'js/core/sync.js', 'js/core/mvt-canvas.js', 'js/core/mvt-cache.js', 'js/core/map-init.js', 'js/core/profile.js', 'js/core/dem-worker-host.js', 'js/core/dem-query.js', 'js/core/travel-place-mvt.js', 'js/core/travel-place.js', 'js/core/gps-card.js', 'js/core/gps.js', 'js/core/bearing-overlay.js', 'js/core/protractor.js', 'js/core/radius.js', 'js/core/measure-overlay.js', 'js/core/measure-tool.js', 'js/core/radius-layer.js', 'js/core/radius-peaks.js', 'js/core/radius-tool.js', 'js/core/marker-layer.js', 'js/core/marker-store.js', 'js/core/marker-relocate.js', 'js/core/marker-draft.js', 'js/core/marker-tool.js', 'js/core/route-plan-layer.js', 'js/core/route-plan-router.js', 'js/core/route-plan-tool.js', 'js/core/return-zone-worker.js', 'js/core/return-zone-layer.js', 'js/core/return-zone-route-sync.js', 'js/core/return-zone-eval.js', 'js/core/return-zone-engine.js', 'js/core/tool-exports.js', 'js/core/tools.js',
      'js/search/state.js', 'js/search/text.js', 'js/search/recent-nav.js', 'js/search/local-index.js', 'js/search/providers.js', 'js/search/results-ui.js', 'js/search/live.js', 'js/search/tracks.js', 'js/search/power.js', 'js/search/recording.js',
      'js/offline/state.js', 'js/offline/storage.js', 'js/offline/fetch.js', 'js/offline/pipeline.js', 'js/offline/hub-cards.js', 'js/offline/hub-actions.js', 'js/offline/hub-ui.js', 'js/offline/dl-dialog.js', 'js/offline/downloads.js', 'js/offline/frame-ui.js', 'js/offline/frame-dl.js',
      'js/nav/state.js', 'js/nav/audio.js', 'js/nav/scale-sun-sos.js', 'js/nav/route-providers.js', 'js/nav/route-cache.js', 'js/nav/route-api.js', 'js/nav/nav-core.js', 'js/nav/compass-ui.js', 'js/nav/compass-heading.js', 'js/nav/compass-dial.js', 'js/nav/compass-sky-ui.js', 'js/nav/compass-sky.js', 'js/nav/route-card-format.js', 'js/nav/route-card.js', 'js/nav/route-map-draw.js', 'js/nav/route-view.js', 'js/nav/route-planner-fetch.js', 'js/nav/route-planner.js', 'js/nav/markers.js', 'js/nav/car-nav-ui.js', 'js/nav/car-nav.js', 'js/nav/nav-rz-camera.js', 'js/nav/nav-hud.js', 'js/nav/nav-update.js', 'js/nav/nav-session.js',
      'js/ui/state.js', 'js/ui/platform.js', 'js/ui/layers.js', 'js/ui/bottom-bar-tools.js', 'js/ui/bottom-bar-render.js', 'js/ui/bottom-bar-context.js', 'js/ui/sheet-dismiss.js', 'js/ui/tool-card-layout.js', 'js/ui/nav-banner-layout.js', 'js/ui/hud-bar.js', 'js/ui/snap.js', 'js/ui/weather-icons.js', 'js/ui/weather-chart-layers.js', 'js/ui/weather-chart.js', 'js/ui/weather-open.js', 'js/ui/hud-dom.js', 'js/ui/hud.js', 'js/ui/point-info-view.js', 'js/ui/point-info.js', 'js/ui/bearing-card-view.js', 'js/ui/bearing-card.js', 'js/ui/measure-profile-svg.js', 'js/ui/measure-card.js', 'js/ui/radius-card-view.js', 'js/ui/radius-card.js', 'js/ui/marker-icons.js', 'js/ui/marker-card-sheet.js', 'js/ui/marker-card-views.js', 'js/ui/glove-spatial-nav.js', 'js/ui/marker-card.js', 'js/ui/route-plan-svg.js', 'js/ui/route-plan-views.js', 'js/ui/route-plan-card.js', 'js/ui/return-zone-view.js', 'js/ui/return-zone-card.js', 'js/ui/radius-tracks.js', 'js/ui/keyboards.js', 'js/ui/touch-mode.js', 'js/ui/account-profile.js', 'js/ui/account-auth-view.js', 'js/ui/account-sync-view.js', 'js/ui/account-hub-view.js', 'js/ui/account-plan-view.js', 'js/ui/account-lang-view.js', 'js/ui/account-views.js', 'js/ui/account-sheet.js', 'js/ui/menu-cross.js', 'js/ui/menu-items.js', 'js/ui/theme-controller.js', 'js/ui/menu-core.js', 'js/ui/key-back.js', 'js/ui/key-dispatch.js', 'js/ui/deck-buttons.js', 'js/ui/menu-slide-keys.js',
      'js/horizon/state.js', 'js/horizon/dem.js', 'js/horizon/mvt-peaks.js',
      'js/horizon/targets.js', 'js/horizon/map-sync.js', 'js/horizon/render-terrain.js',
      'js/horizon/render.js', 'js/horizon/drawer.js', 'js/horizon/gestures.js', 'js/horizon/glove-nav.js', 'js/horizon/controls.js',
      'css/core/00-vp-field-tokens.css', 'css/core/08h-vp-horizon.css', 'css/core/08i-vp-route-to.css', 'css/core/08j-vp-return-zone.css', 'css/core/08k-vp-rz-strip.css', 'css/core/16-vp-cross-menu.css', 'css/core/17-vp-account.css', 'css/core/18-vp-auth.css', 'css/core/19-vp-account-field.css', 'css/core/20-vp-chrome-field.css', 'css/core/21-vp-context-bar.css', 'css/core/22-vp-panels-field.css', 'css/core/23-vp-search-field.css', 'css/core/24-vp-info-field.css', 'css/core/25-vp-layers-offline-field.css', 'css/core/26-vp-tool-cards-field.css', 'css/core/27-vp-nav-field.css', 'css/core/28-vp-route-marker-field.css', 'css/core/29-vp-measure-azimuth-field.css', 'css/core/30-vp-radius-point-field.css', 'css/core/31-vp-overlay-pills-field.css', 'css/core/32-vp-horizon-weather-field.css',
      'js/terrain3d/gestures.js',
      'privacy.html', 'terms.html', 'legal.css',
      'js/legal/legal-page.js', 'js/legal/privacy-bs.js', 'js/legal/terms-bs.js'
    ]) {
      assert.ok(body.includes(`'${mod}'`), `Expected ${mod} in sw.js PRECACHE`);
    }
    assert.match(body, /alptopo-glyph/);
    assert.match(body, /canonicalTileKey/);
    assert.match(body, /PERSISTENT_CACHES/);
    assert.match(body, /hike-fonts-v1/);
    assert.match(body, /maplibre-gl\.mjs/);
    assert.match(body, /css\/theme-core\.css/);
    assert.match(body, /css\/theme-views\.css/);
  });

  await t.test('GET /hike-math.js serves pure logic helper script', async () => {
    const res = await fetch(`${baseUrl}/hike-math.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /javascript/);
    const body = await res.text();
    assert.match(body, /calcRouteEtaMs/);
    assert.match(body, /buildAlpTopoMapLibreStyle/);
  });

  await t.test('GET /manifest.json and modular CSS/JS/icon assets return 200', async () => {
    const manRes = await fetch(`${baseUrl}/manifest.json`);
    assert.equal(manRes.status, 200);
    const man = await manRes.json();
    assert.equal(man.name, 'ViaPeak');
    assert.equal(man.short_name, 'ViaPeak');
    assert.equal(man.start_url, '/');
    assert.equal(man.scope, '/');
    assert.equal(man.display, 'standalone');
    assert.ok(man.short_name.length <= 12);
    assert.ok(man.icons.some(i => i.sizes === '192x192' && i.purpose === 'any'));
    assert.ok(man.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));

    for (const p of [
      '/css/maplibre-gl.css', '/css/base.css', '/css/overlays.css', '/css/features.css',
      '/css/modern-ui.css', '/css/theme-core.css', '/css/core/00-vp-field-tokens.css', '/css/core/08b-vp-point-info.css', '/css/core/08c-vp-bearing.css', '/css/core/08d-vp-route.css', '/css/core/08e-vp-radius.css', '/css/core/08f-vp-measure.css', '/css/core/08g-vp-measure-profile.css', '/css/core/08h-vp-horizon.css', '/css/core/08i-vp-route-to.css', '/css/core/08j-vp-return-zone.css', '/css/core/08k-vp-rz-strip.css', '/css/core/12b-vp-markers-editor.css', '/css/core/16-vp-cross-menu.css', '/css/core/17-vp-account.css', '/css/core/18-vp-auth.css', '/css/core/19-vp-account-field.css', '/css/core/20-vp-chrome-field.css', '/css/core/21-vp-context-bar.css', '/css/core/22-vp-panels-field.css', '/css/core/23-vp-search-field.css', '/css/core/24-vp-info-field.css', '/css/core/25-vp-layers-offline-field.css', '/css/core/26-vp-tool-cards-field.css', '/css/core/27-vp-nav-field.css', '/css/core/28-vp-route-marker-field.css', '/css/core/29-vp-measure-azimuth-field.css', '/css/core/30-vp-radius-point-field.css', '/css/core/31-vp-overlay-pills-field.css', '/css/core/32-vp-horizon-weather-field.css', '/css/theme-views.css',
      '/css/architects-daughter-latin.woff2', '/css/architects-daughter-latin-ext.woff2',
      '/js/maplibre-gl.mjs', '/js/maplibre-gl-worker.mjs', '/js/maplibre-contour.min.js',
      '/js/bridge/geometry.js', '/js/bridge/dem-dedup.js', '/js/bridge/dem-cache-core.js', '/js/bridge/contour-worker.js', '/js/bridge/contour-setup.js', '/js/bridge/relief-worker-rz.js', '/js/bridge/relief-worker.js', '/js/bridge/relief-worker-client.js', '/js/bridge/relief-protocol.js', '/js/bridge/protocols.js', '/js/bridge/sprites.js',
      '/js/bridge/overlays.js', '/js/bridge/marker.js', '/js/bridge/detail-sync.js',
      '/js/bridge/map-layers.js', '/js/bridge/camera-base.js', '/js/bridge/camera-carnav.js',
      '/js/bridge/map-events.js', '/js/bridge/map-adapter.js', '/js/maplibre-bridge.js',
      '/js/math/tile-fetch.js', '/js/math/tile-recovery.js',
      '/js/map/map-exonyms-bs.js', '/js/map/map-lang.js',
      '/js/math/offline-catalog-i18n.js', '/js/math/travel-place-parse.js', '/js/math/travel-place-math.js', '/js/math/entitlements-math.js', '/js/math/i18n-math.js', '/js/math/tools-i18n-en.js', '/js/math/tools-i18n-bs.js', '/js/math/tools-i18n.js', '/js/i18n/en-shell.js', '/js/i18n/bs-shell.js', '/js/i18n/en-account.js', '/js/i18n/bs-account.js', '/js/i18n/en-nav.js', '/js/i18n/bs-nav.js', '/js/i18n/en-compass.js', '/js/i18n/bs-compass.js', '/js/i18n/en-tools.js', '/js/i18n/bs-tools.js', '/js/i18n/en-plan.js', '/js/i18n/bs-plan.js', '/js/i18n/en-offline.js', '/js/i18n/bs-offline.js', '/js/i18n/en-search.js', '/js/i18n/bs-search.js', '/js/i18n/en-horizon.js', '/js/i18n/bs-horizon.js', '/js/math/ui-controls.js', '/js/math/horizon-los.js', '/js/math/horizon-render-math.js', '/js/math/terrain-3d-camera.js',
      '/js/math/dem-terrain.js', '/js/math/solar-horizon.js', '/js/math/bearing-calc.js', '/js/math/bearing-overlay-math.js', '/js/math/bearing-present.js', '/js/math/measure-calc.js', '/js/math/measure-present.js', '/js/math/radius-calc.js', '/js/math/radius-sample.js', '/js/math/radius-present.js', '/js/math/marker-presets.js', '/js/math/marker-model.js', '/js/math/marker-gpx.js', '/js/math/route-plan-model.js', '/js/math/route-plan-calc.js', '/js/math/route-plan-gpx.js', '/js/math/route-profile-geom.js', '/js/math/point-info-present.js', '/js/math/return-zone-model.js', '/js/math/return-zone-iso.js', '/js/math/return-zone-grid.js', '/js/math/return-zone-contour.js', '/js/math/return-zone-present.js', '/js/math/nav-alert-and-dedupe.js', '/js/math/offline-location.js', '/js/math/png-decode.js', '/js/math/map-perf.js',
      '/js/math/car-zoom.js', '/js/math/nav-guard.js', '/js/math/turns-osrm.js', '/js/math/turns-fallback.js',
      '/js/math/route-elevation.js', '/js/math/route-routing.js', '/js/math/route-rank.js', '/js/math/route-hybrid.js', '/js/math/mvt-detail.js',
      '/js/math/alptopo-relief-palette.js', '/js/math/alptopo-ranges-world.js', '/js/math/alptopo-ranges-europe.js', '/js/math/alptopo-ranges-global.js', '/js/math/alptopo-style-ranges.js', '/js/math/alptopo-style-contours.js', '/js/math/alptopo-style-water.js', '/js/math/alptopo-style-pois.js', '/js/math/alptopo-style-peaks.js', '/js/math/alptopo-style-labels-places.js', '/js/math/alptopo-style-terrain.js', '/js/math/alptopo-style-trails.js',
      '/js/core/state.js', '/js/core/icons.js', '/js/core/idb.js', '/js/core/i18n.js', '/js/core/entitlements.js', '/js/core/auth.js', '/js/core/sync-store.js', '/js/core/sync-transfer.js', '/js/core/sync.js', '/js/core/mvt-canvas.js', '/js/core/mvt-cache.js', '/js/core/map-init.js', '/js/core/profile.js', '/js/core/dem-worker-host.js', '/js/core/dem-query.js', '/js/core/travel-place-mvt.js', '/js/core/travel-place.js', '/js/core/gps-card.js', '/js/core/gps.js', '/js/core/bearing-overlay.js', '/js/core/protractor.js', '/js/core/radius.js', '/js/core/measure-tool.js', '/js/core/radius-layer.js', '/js/core/radius-peaks.js', '/js/core/radius-tool.js', '/js/core/marker-layer.js', '/js/core/marker-store.js', '/js/core/marker-relocate.js', '/js/core/marker-draft.js', '/js/core/marker-tool.js', '/js/core/route-plan-layer.js', '/js/core/route-plan-router.js', '/js/core/route-plan-tool.js', '/js/core/return-zone-worker.js', '/js/core/return-zone-layer.js', '/js/core/return-zone-route-sync.js', '/js/core/return-zone-eval.js', '/js/core/return-zone-engine.js', '/js/core/tool-exports.js', '/js/core/tools.js', '/js/app-core.js', '/js/app-alptopo.js', '/js/search/state.js', '/js/search/text.js', '/js/search/recent-nav.js', '/js/search/local-index.js', '/js/search/providers.js', '/js/search/results-ui.js', '/js/search/live.js', '/js/search/tracks.js', '/js/search/power.js', '/js/search/recording.js', '/js/app-search.js',
      '/js/offline/state.js', '/js/offline/storage.js', '/js/offline/fetch.js', '/js/offline/pipeline.js', '/js/offline/hub-cards.js', '/js/offline/hub-actions.js', '/js/offline/hub-ui.js', '/js/offline/dl-dialog.js', '/js/offline/downloads.js', '/js/offline/frame-ui.js', '/js/offline/frame-dl.js', '/js/app-offline.js', '/js/nav/state.js', '/js/nav/audio.js', '/js/nav/scale-sun-sos.js', '/js/nav/route-providers.js', '/js/nav/route-cache.js', '/js/nav/route-api.js', '/js/nav/nav-core.js', '/js/nav/compass-ui.js', '/js/nav/compass-heading.js', '/js/nav/compass-dial.js', '/js/nav/compass-sky-ui.js', '/js/nav/compass-sky.js', '/js/nav/route-card-format.js', '/js/nav/route-card.js', '/js/nav/route-map-draw.js', '/js/nav/route-view.js', '/js/nav/route-planner-fetch.js', '/js/nav/route-planner.js', '/js/nav/markers.js', '/js/nav/car-nav-ui.js', '/js/nav/car-nav.js', '/js/nav/nav-rz-camera.js', '/js/nav/nav-hud.js', '/js/nav/nav-update.js', '/js/nav/nav-session.js', '/js/app-nav.js', '/js/ui/state.js', '/js/ui/platform.js', '/js/ui/layers.js', '/js/ui/bottom-bar-tools.js', '/js/ui/bottom-bar-render.js', '/js/ui/bottom-bar-context.js', '/js/ui/sheet-dismiss.js', '/js/ui/tool-card-layout.js', '/js/ui/nav-banner-layout.js', '/js/ui/hud-bar.js', '/js/ui/snap.js', '/js/ui/weather-icons.js', '/js/ui/weather-chart-layers.js', '/js/ui/weather-chart.js', '/js/ui/weather-open.js', '/js/ui/hud-dom.js', '/js/ui/hud.js', '/js/ui/point-info-view.js', '/js/ui/point-info.js', '/js/ui/bearing-card-view.js', '/js/ui/bearing-card.js', '/js/ui/measure-profile-svg.js', '/js/ui/measure-card.js', '/js/ui/radius-card-view.js', '/js/ui/radius-card.js', '/js/ui/marker-icons.js', '/js/ui/marker-card-sheet.js', '/js/ui/marker-card-views.js', '/js/ui/glove-spatial-nav.js', '/js/ui/marker-card.js', '/js/ui/route-plan-svg.js', '/js/ui/route-plan-views.js', '/js/ui/route-plan-card.js', '/js/ui/return-zone-view.js', '/js/ui/return-zone-card.js', '/js/ui/radius-tracks.js', '/js/ui/keyboards.js', '/js/ui/touch-mode.js', '/js/ui/account-profile.js', '/js/ui/account-auth-view.js', '/js/ui/account-sync-view.js', '/js/ui/account-hub-view.js', '/js/ui/account-plan-view.js', '/js/ui/account-lang-view.js', '/js/ui/account-views.js', '/js/ui/account-sheet.js', '/js/ui/menu-cross.js', '/js/ui/menu-items.js', '/js/ui/theme-controller.js', '/js/ui/menu-core.js', '/js/ui/key-back.js', '/js/ui/key-dispatch.js', '/js/ui/deck-buttons.js', '/js/ui/menu-slide-keys.js', '/js/app-ui.js',
      '/js/horizon/state.js', '/js/horizon/dem.js', '/js/horizon/mvt-peaks.js',
      '/js/horizon/targets.js', '/js/horizon/map-sync.js', '/js/horizon/render-terrain.js',
      '/js/horizon/render.js', '/js/horizon/drawer.js', '/js/horizon/gestures.js', '/js/horizon/glove-nav.js', '/js/horizon/controls.js',
      '/js/app-horizon.js', '/js/terrain3d/gestures.js', '/js/app-terrain3d.js', '/js/app-boot.js',
      '/legal.css', '/js/legal/legal-page.js', '/js/legal/privacy-bs.js', '/js/legal/terms-bs.js',
      '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png',
      '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png'
    ]) {
      const r = await fetch(`${baseUrl}${p}`);
      assert.equal(r.status, 200, `Expected 200 for ${p}`);
      if (p.endsWith('.mjs') || p.startsWith('/js/math/') || p.startsWith('/js/i18n/') || p.startsWith('/js/map/') || p.startsWith('/js/bridge/') || p.startsWith('/js/core/') || p.startsWith('/js/search/') || p.startsWith('/js/offline/') || p.startsWith('/js/nav/') || p.startsWith('/js/ui/') || p.startsWith('/js/horizon/') || p.startsWith('/js/terrain3d/') || p.startsWith('/js/legal/')) {
        assert.match(r.headers.get('content-type') || '', /javascript/, `Expected JS MIME type for ${p}`);
      }
    }
  });

  await t.test('GET /privacy and /terms serve complete static legal pages with query/slash support', async () => {
    for (const p of ['/privacy', '/privacy/', '/privacy.html', '/privacy?lang=bs']) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 200, `Expected 200 for ${p}`);
      assert.match(res.headers.get('content-type') || '', /text\/html/);
      const html = await res.text();
      assert.match(html, /id="deletion"/);
      assert.match(html, /lp-table/);
      assert.match(html, /support@viapeak\.app/);
      assert.match(html, /Limited Use/);
      assert.match(html, /Merchant of Record/);
      assert.equal((html.match(/<section[^>]+data-sec="/g) || []).length, 12);
    }
    for (const p of ['/terms', '/terms/', '/terms.html', '/terms?lang=bs']) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 200, `Expected 200 for ${p}`);
      assert.match(res.headers.get('content-type') || '', /text\/html/);
      const html = await res.text();
      assert.match(html, /id="safety"/);
      assert.match(html, /id="refunds"/);
      assert.match(html, /OpenStreetMap/);
      assert.match(html, /Polar/);
      assert.equal((html.match(/<section[^>]+data-sec="/g) || []).length, 12);
    }
  });

  await t.test('server source, package, and build config files are not exposed', async () => {
    for (const p of ['/server.js', '/package.json', '/capacitor.config.json', '/scripts/prepare-mobile.mjs', '/wrangler.jsonc', '/backend/worker.js', '/backend/health.js', '/backend/auth-google.js', '/backend/auth-otp.js', '/backend/sync-routes.js', '/backend/sync-db.js', '/backend/legal-pages.js', '/migrations/0002_auth_sessions.sql', '/migrations/0003_cloud_sync.sql']) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 404, `Expected 404 for ${p}`);
    }
  });
});

test('Express production dist server routes', async (t) => {
  const distDir = path.join(__dirname, 'dist');
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    execFileSync(process.execPath, [path.join(__dirname, 'scripts/build-prod.mjs')], {
      cwd: __dirname,
      stdio: 'pipe'
    });
  }

  const app = createApp({ rootDir: distDir });
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  let precacheEntries = [];

  await t.test('GET /sw.js serves dist service worker with 25 PRECACHE entries and hike-v192', async () => {
    const res = await fetch(`${baseUrl}/sw.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /javascript/);
    const body = await res.text();
    assert.match(body, /const C = 'hike-v192'/);
    assert.doesNotMatch(body, /hike-v15\d|hike-v16\d|hike-v17\d/);
    assert.match(body, /if \(p === '\/api' \|\| p\.startsWith\('\/api\/'\)\) return;/);
    assert.doesNotMatch(body, /js\/math\//);
    assert.doesNotMatch(body, /js\/legal\//);
    assert.doesNotMatch(body, /js\/map\//);
    const m = body.match(/const PRECACHE = \[([\s\S]*?)\];/);
    assert.ok(m, 'Expected PRECACHE array in dist/sw.js');
    precacheEntries = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    assert.equal(precacheEntries.length, 25);
    assert.equal(new Set(precacheEntries).size, 25);
    assert.ok(precacheEntries.includes('./'));
    assert.ok(precacheEntries.includes('privacy.html'));
    assert.ok(precacheEntries.includes('terms.html'));
    assert.ok(precacheEntries.includes('legal.css'));
    assert.ok(precacheEntries.includes('legal.js'));
    assert.ok(precacheEntries.includes('js/bridge/contour-worker.js'));
    assert.ok(precacheEntries.includes('js/bridge/relief-worker.js'));
    assert.ok(!precacheEntries.includes('sw.js'));
  });

  await t.test('all 25 dist/sw.js PRECACHE entries and legal routes return 200 with expected MIME types', async () => {
    assert.equal(precacheEntries.length, 25);
    for (const entry of precacheEntries) {
      const urlPath = entry === './' ? '/' : `/${entry}`;
      const res = await fetch(`${baseUrl}${urlPath}`);
      assert.equal(res.status, 200, `Expected 200 for ${urlPath}`);
      const ct = res.headers.get('content-type') || '';
      if (entry === './' || entry.endsWith('.html')) {
        assert.match(ct, /text\/html/, `Expected HTML MIME for ${urlPath}, got ${ct}`);
      } else if (entry === 'manifest.json') {
        assert.match(ct, /application\/manifest\+json/, `Expected manifest MIME for ${urlPath}, got ${ct}`);
      } else if (entry.endsWith('.js') || entry.endsWith('.mjs')) {
        assert.match(ct, /javascript/, `Expected JS MIME for ${urlPath}, got ${ct}`);
      } else if (entry.endsWith('.css')) {
        assert.match(ct, /text\/css/, `Expected CSS MIME for ${urlPath}, got ${ct}`);
      } else if (entry.endsWith('.woff2')) {
        assert.match(ct, /font\/woff2|application\/font-woff2|font\//, `Expected font MIME for ${urlPath}, got ${ct}`);
      } else if (entry.startsWith('icons/')) {
        assert.match(ct, /image\//, `Expected image MIME for ${urlPath}, got ${ct}`);
      }
    }
    const pRes = await fetch(`${baseUrl}/privacy`);
    assert.equal(pRes.status, 200);
    const pHtml = await pRes.text();
    assert.match(pHtml, /src="\/legal\.js"/);
    assert.doesNotMatch(pHtml, /\/js\/legal\//);
    const tRes = await fetch(`${baseUrl}/terms?lang=bs`);
    assert.equal(tRes.status, 200);
    const tHtml = await tRes.text();
    assert.match(tHtml, /src="\/legal\.js"/);
    assert.match(tHtml, /id="safety"/);
  });

  await t.test('dist server isolates non-production source and legacy files with 404', async () => {
    for (const p of ['/AGENTS.md', '/js/math/geo.js', '/js/app-core.js', '/js/legal/legal-page.js', '/scripts/build-prod.mjs', '/package.json', '/js/leaflet.min.js', '/wrangler.jsonc', '/backend/worker.js', '/backend/health.js', '/backend/auth-google.js', '/backend/auth-otp.js', '/backend/sync-routes.js', '/backend/sync-db.js', '/backend/legal-pages.js', '/migrations/0002_auth_sessions.sql', '/migrations/0003_cloud_sync.sql']) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 404, `Expected 404 for ${p} on dist server`);
    }
  });
});

test('Variant B bottom bar & all 10 map tools state machine', () => {
  const idle = { mode: 'idle', panelOpen: false, backdrop: false, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  const l1 = { mode: 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  const l2 = { mode: 'panel-l2', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  assert.deepEqual(resolveBottomBarContext({ touchMode: false, accountOpen: true }), idle);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, horizOpen: true, menuOpen: true }), { ...l1, backdrop: false });
  assert.deepEqual(resolveBottomBarContext({ touchMode: true }), idle);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, accountOpen: true, accountView: 'main' }), l1);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, accountOpen: true, accountView: 'lang' }), l2);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, searchOpen: true }), l1);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, menuOpen: true, menuDepth: 1 }), l1);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, menuOpen: true, menuDepth: 2 }), l2);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, sheetOpen: true, hasReturnParent: true }), l2);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, offHubOpen: true, offDrill: false }), l1);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, offHubOpen: true, offDrill: true }), l2);
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, ipExpanded: true, ipPointInfo: true }), { ...l1, panelOpen: false, backdrop: false });
  const mTool1 = resolveActiveToolBar({ mode: 'measure', msPts: 1 });
  assert.deepEqual(mTool1, { active: true, kind: 'measure', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: false, exitKey: 'shell.ctxExit' });
  const mTool2 = resolveActiveToolBar({ mode: 'measure', msPts: 2 });
  assert.deepEqual(mTool2, { active: true, kind: 'measure', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: true, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, toolBar: mTool2 }), { mode: 'tool', panelOpen: false, backdrop: false, canUndo: true, primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'bearing', brgHasStart: true, brgHasEnd: false }), { active: true, kind: 'bearing', primaryAct: 'primary', primaryKey: 'shell.ctxAddTarget', primaryIcon: 'plus', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'bearing', brgHasStart: true, brgHasEnd: true }), { active: true, kind: 'bearing', primaryAct: 'primary', primaryKey: 'shell.ctxAddTarget', primaryIcon: 'plus', canUndo: true, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'radius', radPickCenter: true }), { active: true, kind: 'radius-center', primaryAct: 'primary', primaryKey: 'shell.ctxSetCenter', primaryIcon: 'check', canUndo: true, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'radius', radPickCenter: false }), { active: true, kind: 'radius', primaryAct: 'primary', primaryKey: 'shell.ctxSetEdge', primaryIcon: 'plus', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ rpActive: true, rpPts: 1 }), { active: true, kind: 'routeplan', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ rpActive: true, rpPts: 2 }), { active: true, kind: 'routeplan', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: true, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'route', rtPts: 1 }), { active: true, kind: 'route', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'route', rtPts: 2 }), { active: true, kind: 'route', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: true, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mkRelocating: true }), { active: true, kind: 'marker-reloc', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ rzPickingBase: true }), { active: true, kind: 'rz-pick', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ rzActive: true }), { active: true, kind: 'rz', primaryAct: null, primaryKey: '', primaryIcon: '', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ calOn: true, objPick: true }), { active: true, kind: 'cal-obj', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ hasPickCb: true }), { active: true, kind: 'pick', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.deepEqual(resolveActiveToolBar({ mode: 'elev' }), { active: true, kind: 'elev', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' });
  assert.equal(resolveActiveToolBar({}).active, false);
});

test('Docked tool-card zoom-stack layout math (mobile, collision guard, desktop, glove)', () => {
  assert.deepEqual(computeToolZoomLayout({ touchMode: false, cardVisible: true, cardHeight: 160 }), { dockOn: false, cardH: 0, hideZoom: false });
  assert.deepEqual(computeToolZoomLayout({ touchMode: true, glove: true, cardVisible: true, cardHeight: 160 }), { dockOn: false, cardH: 0, hideZoom: false });
  assert.deepEqual(computeToolZoomLayout({ touchMode: true, cardVisible: false, cardHeight: 160 }), { dockOn: false, cardH: 0, hideZoom: false });
  assert.deepEqual(computeToolZoomLayout({ touchMode: true, viewportW: 360, cardVisible: true, cardHeight: 168.4, cardTop: 584, layersBottom: 56, zoomHeight: 120 }), { dockOn: true, cardH: 168, hideZoom: false });
  assert.deepEqual(computeToolZoomLayout({ touchMode: true, viewportW: 360, cardVisible: true, cardHeight: 560, cardTop: 192, layersBottom: 56, zoomHeight: 120 }), { dockOn: true, cardH: 560, hideZoom: true });
  assert.deepEqual(computeToolZoomLayout({ touchMode: true, viewportW: 1440, cardVisible: true, cardHeight: 180, cardTop: 670, layersBottom: 56, zoomHeight: 120 }), { dockOn: true, cardH: 0, hideZoom: false });
});
