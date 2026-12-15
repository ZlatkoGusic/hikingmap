// ViaPeak — Alat #4: Swiss Alpine Geodesic Radius Controller (Level 1: state.js + dem-query.js)
// Strictly cacheOnly offline DEM sampling (0 network calls, mainDemGetImageData = 0), 3-theme amber + GL compass, 0 inline styles.
import { coreState, esc, dist } from './state.js';
import { queryElevationsBatch } from './dem-query.js';

const DEFAULT_RADIUS_M = 1000, COMPASS_FULL_MIN_PX = 110, HALF_RING_MIN_PX = 65, PILL_MIN_PX = 45;
const PILL_AZIMUTH_DEG = 45, PEAK_MIN_DIST_M = 40, GPS_MOVE_MIN_M = 2;
const COMPASS_SRC_ID = 'vp-radius-compass', COMPASS_TICK_ID = 'vp-radius-ticks', COMPASS_LBL_ID = 'vp-radius-labels';
const EMPTY_FC = Object.freeze({ type: 'FeatureCollection', features: [] });
const FILTER_TICK_ALL = ['==', ['get', 'kind'], 'tick'];
const FILTER_TICK_CARD = ['all', FILTER_TICK_ALL, ['==', ['get', 'tier'], 'cardinal']];
const FILTER_LBL_ALL = ['==', ['get', 'kind'], 'label'];
const FILTER_LBL_CARD = ['all', FILTER_LBL_ALL, ['==', ['get', 'tier'], 'cardinal']];

let active = false, center = null, originMode = 'manual', radiusM = DEFAULT_RADIUS_M;
let pickCenter = false, metrics = null, terrain = null, demStatus = 'idle', demZoom = null;
let markersInCount = 0, reqId = 0, compassMode = 'hidden', lastPxRadius = 0;
let overlayLayers = [], halfRingLayer = null, halfRingVisible = false, peakMarker = null, pillMarker = null;
let hooksBound = false, mlHooksBound = false, compassFc = EMPTY_FC;

function getThemePalette() {
  const b = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night')));
  const isSatDay = Boolean(!isNight && b && b.classList.contains('sat-on'));
  if (isNight) return { core: '#e0a458', halo: '#0f1419', fillOp: 0.10, haloOp: 0.88, halfOp: 0.78, tick: '#e0a458', lblCard: '#f4c684', lblMaj: '#d8ba90', lblHalo: 'rgba(15,20,25,0.92)' };
  if (isSatDay) return { core: '#f09b42', halo: '#0f1419', fillOp: 0.10, haloOp: 0.85, halfOp: 0.82, tick: '#f09b42', lblCard: '#ffcf91', lblMaj: '#f2dec2', lblHalo: 'rgba(15,20,25,0.90)' };
  return { core: '#d96b1f', halo: '#ffffff', fillOp: 0.09, haloOp: 0.88, halfOp: 0.76, tick: '#b85312', lblCard: '#8c3b09', lblMaj: '#6c4220', lblHalo: 'rgba(255,253,248,0.94)' };
}

const getMl = () => (coreState.map && coreState.map._ml ? coreState.map._ml : null);
const notifyCard = () => { if (typeof globalThis.gRenderRadiusCard === 'function') globalThis.gRenderRadiusCard(); };
const getValidGps = () => {
  const me = coreState.me;
  return me && Number.isFinite(Number(me.lat)) && Number.isFinite(Number(me.lng)) ? { lat: Number(me.lat), lng: Number(me.lng) } : null;
};

function removeLayerSafe(lyr) {
  if (!lyr) return;
  try { if (coreState.tools && coreState.tools.hasLayer(lyr)) coreState.tools.removeLayer(lyr); } catch (e) {}
  try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(lyr); } catch (e) {}
}

function clearPeakMarker() {
  if (peakMarker) { removeLayerSafe(peakMarker); peakMarker = null; }
}

function clearCompassGlLayers() {
  compassFc = EMPTY_FC; compassMode = 'hidden';
  const ml = getMl();
  if (!ml) return;
  try {
    const src = ml.getSource && ml.getSource(COMPASS_SRC_ID);
    if (src && typeof src.setData === 'function') src.setData(EMPTY_FC);
    if (ml.getLayer && ml.getLayer(COMPASS_TICK_ID)) ml.setLayoutProperty(COMPASS_TICK_ID, 'visibility', 'none');
    if (ml.getLayer && ml.getLayer(COMPASS_LBL_ID)) ml.setLayoutProperty(COMPASS_LBL_ID, 'visibility', 'none');
  } catch (e) {}
}

function ensureCompassGlLayers(pal) {
  const ml = getMl();
  if (!ml || !coreState.map || !coreState.map._styleReady) return null;
  try {
    if (!ml.getSource(COMPASS_SRC_ID)) ml.addSource(COMPASS_SRC_ID, { type: 'geojson', data: compassFc, tolerance: 0.1 });
    if (!ml.getLayer(COMPASS_TICK_ID)) {
      ml.addLayer({
        id: COMPASS_TICK_ID, type: 'line', source: COMPASS_SRC_ID, filter: FILTER_TICK_ALL,
        layout: { 'line-cap': 'round', visibility: 'none' },
        paint: { 'line-color': pal.tick, 'line-width': ['match', ['get', 'tier'], 'cardinal', 2.0, 'major', 1.45, 1.0], 'line-opacity': ['match', ['get', 'tier'], 'cardinal', 0.96, 'major', 0.85, 0.68] }
      });
    } else ml.setPaintProperty(COMPASS_TICK_ID, 'line-color', pal.tick);
    const lblCol = ['case', ['==', ['get', 'tier'], 'cardinal'], pal.lblCard, pal.lblMaj];
    if (!ml.getLayer(COMPASS_LBL_ID)) {
      ml.addLayer({
        id: COMPASS_LBL_ID, type: 'symbol', source: COMPASS_SRC_ID, filter: FILTER_LBL_ALL,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['case', ['==', ['get', 'tier'], 'cardinal'], ['literal', ['Noto Sans Bold']], ['literal', ['Noto Sans Regular']]],
          'text-size': ['case', ['==', ['get', 'tier'], 'cardinal'], 11.5, 10],
          'text-allow-overlap': true, 'text-ignore-placement': true, 'text-anchor': 'center',
          'text-pitch-alignment': 'viewport', 'text-rotation-alignment': 'viewport', visibility: 'none'
        },
        paint: { 'text-color': lblCol, 'text-halo-color': pal.lblHalo, 'text-halo-width': 1.8, 'text-halo-blur': 0.35 }
      });
    } else {
      ml.setPaintProperty(COMPASS_LBL_ID, 'text-color', lblCol);
      ml.setPaintProperty(COMPASS_LBL_ID, 'text-halo-color', pal.lblHalo);
    }
    const src = ml.getSource(COMPASS_SRC_ID);
    if (src && typeof src.setData === 'function') src.setData(compassFc);
    return ml;
  } catch (e) { return null; }
}

function syncCompassGlVisibility(pxR) {
  compassMode = pxR >= COMPASS_FULL_MIN_PX ? 'full' : (pxR >= HALF_RING_MIN_PX ? 'cardinal' : 'hidden');
  const ml = ensureCompassGlLayers(getThemePalette());
  if (!ml) return;
  try {
    const vis = compassMode === 'hidden' ? 'none' : 'visible';
    if (vis === 'visible') {
      const onlyCard = compassMode === 'cardinal';
      ml.setFilter(COMPASS_TICK_ID, onlyCard ? FILTER_TICK_CARD : FILTER_TICK_ALL);
      ml.setFilter(COMPASS_LBL_ID, onlyCard ? FILTER_LBL_CARD : FILTER_LBL_ALL);
      ml.setLayoutProperty(COMPASS_LBL_ID, 'text-field', ['get', onlyCard ? 'shortLabel' : 'label']);
    }
    ml.setLayoutProperty(COMPASS_TICK_ID, 'visibility', vis);
    ml.setLayoutProperty(COMPASS_LBL_ID, 'visibility', vis);
  } catch (e) {}
}

function clearRadiusOverlay() {
  for (let i = 0; i < overlayLayers.length; i++) removeLayerSafe(overlayLayers[i]);
  overlayLayers = [];
  if (halfRingLayer) { removeLayerSafe(halfRingLayer); halfRingLayer = null; }
  halfRingVisible = false; pillMarker = null;
  clearPeakMarker(); clearCompassGlLayers();
}

function measureScreenRadiusPx() {
  const hm = globalThis.HikeMath;
  if (!coreState.map || !center || typeof L === 'undefined' || !hm || typeof hm.destinationPoint !== 'function') return 0;
  const north = hm.destinationPoint(center.lat, center.lng, radiusM, 0);
  const cPx = coreState.map.latLngToContainerPoint(L.latLng(center.lat, center.lng));
  const nPx = coreState.map.latLngToContainerPoint(L.latLng(north.lat, north.lng));
  return Math.hypot(nPx.x - cPx.x, nPx.y - cPx.y);
}

function syncZoomDependentOverlay() {
  if (!active || !center || !coreState.map || !coreState.tools) return;
  const pxR = measureScreenRadiusPx();
  lastPxRadius = pxR;
  if (halfRingLayer) {
    const wantHalf = pxR >= HALF_RING_MIN_PX;
    if (wantHalf && !halfRingVisible) { halfRingLayer.addTo(coreState.tools); halfRingVisible = true; }
    else if (!wantHalf && halfRingVisible) { removeLayerSafe(halfRingLayer); halfRingVisible = false; }
  }
  syncCompassGlVisibility(pxR);
  if (pillMarker) {
    const el = typeof pillMarker.getElement === 'function' ? pillMarker.getElement() : null;
    if (el) el.classList.toggle('vp-r-pill-hidden', pxR < PILL_MIN_PX);
  }
}

function ensureRadiusMapHooks() {
  if (!hooksBound && coreState.map && typeof coreState.map.on === 'function') {
    hooksBound = true;
    coreState.map.on('zoomend', syncZoomDependentOverlay);
    coreState.map.on('moveend', syncZoomDependentOverlay);
  }
  const ml = getMl();
  if (!mlHooksBound && ml && typeof ml.on === 'function') {
    mlHooksBound = true;
    ml.on('style.load', () => { if (active) syncZoomDependentOverlay(); });
    ml.on('styledata', () => { if (active && !ml.getLayer(COMPASS_LBL_ID)) syncZoomDependentOverlay(); });
  }
}

function syncPeakMarker() {
  clearPeakMarker();
  const hp = terrain && terrain.highestPoint;
  if (!active || !coreState.tools || typeof L === 'undefined' || !hp || hp.distM < PEAK_MIN_DIST_M || !Number.isFinite(hp.lat) || !Number.isFinite(hp.lng)) return;
  peakMarker = L.marker(L.latLng(hp.lat, hp.lng), {
    icon: L.divIcon({ className: 'vp-r-pin-host vp-r-host-16', html: '<span class="vp-r-peak" aria-hidden="true">▲</span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
    interactive: false, keyboard: false, zIndexOffset: 238
  }).addTo(coreState.tools);
}

function drawRadiusOverlay() {
  clearRadiusOverlay();
  const hm = globalThis.HikeMath;
  if (!active || !center || !coreState.tools || typeof L === 'undefined' || !hm) return;
  const pal = getThemePalette();
  const outerRing = hm.buildGeodesicCircleRing(center, radiusM, 72);
  if (outerRing.length < 4) return;
  const outerLl = outerRing.map((c) => L.latLng(c[1], c[0]));
  // opacity: 0 suppresses hike-ov-poly-outline so crisp Swiss 4px halo + 2px core draws the ring
  overlayLayers.push(
    L.polygon(outerLl, { fillColor: pal.core, fillOpacity: pal.fillOp, color: pal.core, weight: 0, opacity: 0 }).addTo(coreState.tools),
    L.polyline(outerLl, { color: pal.halo, weight: 4, opacity: pal.haloOp }).addTo(coreState.tools),
    L.polyline(outerLl, { color: pal.core, weight: 2, opacity: 0.98 }).addTo(coreState.tools)
  );
  const halfRing = hm.buildGeodesicCircleRing(center, radiusM * 0.5, 72);
  if (halfRing.length >= 4) {
    halfRingLayer = L.polyline(halfRing.map((c) => L.latLng(c[1], c[0])), { color: pal.core, weight: 1.25, opacity: pal.halfOp, dashArray: '4 4' });
    halfRingVisible = false;
  }
  compassFc = typeof hm.buildRadiusCompassFeatures === 'function' ? hm.buildRadiusCompassFeatures(center, radiusM) : EMPTY_FC;
  if (originMode === 'manual') {
    overlayLayers.push(L.marker(L.latLng(center.lat, center.lng), {
      icon: L.divIcon({ className: 'vp-r-pin-host vp-r-host-16', html: '<span class="vp-r-center"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
      interactive: false, keyboard: false, zIndexOffset: 236
    }).addTo(coreState.tools));
  }
  const labelTxt = metrics ? ('R ' + metrics.radiusText) : '';
  if (labelTxt && typeof hm.destinationPoint === 'function') {
    const pillPt = hm.destinationPoint(center.lat, center.lng, radiusM * 1.06, PILL_AZIMUTH_DEG);
    pillMarker = L.marker(L.latLng(pillPt.lat, pillPt.lng), {
      icon: L.divIcon({ className: 'vp-r-pill-host', html: '<span class="vp-r-pill">' + esc(labelTxt) + '</span>', iconSize: [0, 0], iconAnchor: [0, 0] }),
      interactive: false, keyboard: false, zIndexOffset: 242
    }).addTo(coreState.tools);
    overlayLayers.push(pillMarker);
  }
  ensureRadiusMapHooks(); syncZoomDependentOverlay(); syncPeakMarker();
}

function countLocalMarkersInRadius() {
  if (!center) return 0;
  const list = Array.isArray(globalThis.MK) ? globalThis.MK : [];
  let cnt = 0;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (m && Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lng)) && dist(center, { lat: Number(m.lat), lng: Number(m.lng) }) <= radiusM) cnt++;
  }
  return cnt;
}

async function sampleTerrainOfflineAsync(myReq) {
  const hm = globalThis.HikeMath;
  if (!hm || !active || !center) return;
  const pts = hm.buildRadiusSamplePoints(center, radiusM);
  if (!pts.length) { terrain = null; demStatus = 'offline-missing'; demZoom = null; notifyCard(); return; }
  demStatus = 'loading'; demZoom = null; notifyCard();
  let batch = null;
  try { batch = await queryElevationsBatch(pts); } catch (e) {}
  if (myReq !== reqId || !active) return;
  let minZ = Infinity;
  const withElev = pts.map((pt, i) => {
    const b = Array.isArray(batch) ? batch[i] : null;
    const ok = b && b.source === 'dem' && Number.isFinite(b.elevM);
    if (ok && b.demZoom && b.demZoom < minZ) minZ = b.demZoom;
    return { ...pt, elevM: ok ? b.elevM : null };
  });
  terrain = hm.analyzeRadiusTerrain(withElev);
  demStatus = terrain && terrain.validCount > 0 ? 'dem' : 'offline-missing';
  demZoom = Number.isFinite(minZ) ? minZ : null;
  syncPeakMarker(); notifyCard();
}

function refreshRadiusComputation() {
  const hm = globalThis.HikeMath;
  if (!hm || !center) return;
  radiusM = hm.clampRadiusM(radiusM);
  metrics = hm.computeRadiusMetrics(radiusM);
  markersInCount = countLocalMarkersInRadius();
  terrain = null;
  const myReq = ++reqId;
  drawRadiusOverlay(); sampleTerrainOfflineAsync(myReq);
}

export function openRadiusTool(pointOrNull = null, opts = {}) {
  const hm = globalThis.HikeMath;
  let nextCenter = null, nextOrigin = 'manual';
  if (pointOrNull && Number.isFinite(Number(pointOrNull.lat)) && Number.isFinite(Number(pointOrNull.lng))) {
    nextCenter = { lat: Number(pointOrNull.lat), lng: Number(pointOrNull.lng) };
    nextOrigin = opts.originMode === 'gps' ? 'gps' : 'manual';
  } else {
    const gps = getValidGps();
    if (gps) { nextCenter = gps; nextOrigin = 'gps'; }
    else if (coreState.map && typeof coreState.map.getCenter === 'function') {
      const c = coreState.map.getCenter();
      if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng))) nextCenter = { lat: Number(c.lat), lng: Number(c.lng) };
    }
  }
  if (!nextCenter) return getRadiusSnapshot();
  active = true; center = nextCenter; originMode = nextOrigin;
  radiusM = hm && Number.isFinite(Number(opts.radiusM)) ? hm.clampRadiusM(opts.radiusM) : DEFAULT_RADIUS_M;
  pickCenter = false; refreshRadiusComputation();
  return getRadiusSnapshot();
}

export function handleRadiusMapTap(p) {
  if (!active || !p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return getRadiusSnapshot();
  const pt = { lat: Number(p.lat), lng: Number(p.lng) };
  if (pickCenter || !center) { center = pt; originMode = 'manual'; pickCenter = false; }
  else { const d = dist(center, pt); radiusM = globalThis.HikeMath ? globalThis.HikeMath.clampRadiusM(d) : Math.max(50, Math.min(50000, d)); }
  refreshRadiusComputation(); return getRadiusSnapshot();
}

export function setRadiusToolMeters(meters) {
  if (!active || !center) return getRadiusSnapshot();
  const next = globalThis.HikeMath ? globalThis.HikeMath.clampRadiusM(meters) : Math.max(50, Math.min(50000, Number(meters) || DEFAULT_RADIUS_M));
  if (Math.abs(next - radiusM) < 1e-6) { notifyCard(); return getRadiusSnapshot(); }
  radiusM = next; refreshRadiusComputation(); return getRadiusSnapshot();
}

export const stepRadiusTool = (dir) => (active && center && globalThis.HikeMath ? setRadiusToolMeters(globalThis.HikeMath.stepRadiusM(radiusM, dir)) : getRadiusSnapshot());
export const startRadiusPickCenter = () => { if (active) { pickCenter = true; notifyCard(); } return getRadiusSnapshot(); };
export const cancelRadiusPickCenter = () => { if (!active || !pickCenter) return false; pickCenter = false; notifyCard(); return true; };
export function recenterRadiusToGps() {
  const gps = active ? getValidGps() : null;
  if (!gps) return false;
  center = gps; originMode = 'gps'; pickCenter = false; refreshRadiusComputation(); return true;
}

export function fitRadiusBounds() {
  const hm = globalThis.HikeMath;
  if (!active || !center || !coreState.map || typeof L === 'undefined' || !hm) return false;
  const b = hm.computeGeodesicBounds(center, radiusM);
  if (!b) return false;
  const doc = typeof document !== 'undefined' ? document : null;
  const isGlove = Boolean(doc && doc.body && doc.body.classList.contains('g-glove'));
  const cardH = doc && doc.getElementById('ip') ? Math.round(doc.getElementById('ip').getBoundingClientRect().height || 0) : 0;
  const deckH = isGlove && doc && doc.getElementById('gDeck') ? Math.round(doc.getElementById('gDeck').getBoundingClientRect().height || 0) : 0;
  coreState.map.fitBounds(L.latLngBounds([L.latLng(b[0][1], b[0][0]), L.latLng(b[1][1], b[1][0])]), {
    paddingTopLeft: [28, 72], paddingBottomRight: [28, Math.max(88, Math.min(460, cardH + deckH + 28))], maxZoom: 16
  });
  return true;
}

export function updateRadiusFromGps(ll) {
  if (!active || originMode !== 'gps' || pickCenter || !ll) return;
  const lat = Number(ll.lat), lng = Number(ll.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (center && dist(center, { lat, lng }) < GPS_MOVE_MIN_M)) return;
  center = { lat, lng }; refreshRadiusComputation();
}

export const redrawRadiusOverlay = () => { if (active) drawRadiusOverlay(); };
export const isRadiusToolActive = () => active;
export function closeRadiusTool() {
  reqId++; active = false; center = null; originMode = 'manual'; radiusM = DEFAULT_RADIUS_M;
  pickCenter = false; metrics = null; terrain = null; demStatus = 'idle'; demZoom = null; markersInCount = 0; lastPxRadius = 0;
  clearRadiusOverlay();
  if (typeof globalThis.gCloseRadiusCard === 'function') globalThis.gCloseRadiusCard();
}

export function getRadiusSnapshot() {
  const pal = getThemePalette();
  return {
    active, center: center ? { lat: center.lat, lng: center.lng } : null, originMode, radiusM, pickCenter,
    metrics, terrain, demStatus, demZoom, markersInCount, hasGps: Boolean(getValidGps()),
    compassMode, pxRadius: Math.round(lastPxRadius), themeCore: pal.core
  };
}
