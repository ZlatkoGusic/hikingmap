// ViaPeak — Alat #4: Radius MapLibre Overlay, Spotlight, R/2 Label, Clickable Peak & Edge Drag Handle (Level 1)
// Zero circular imports (callbacks injected from radius-tool.js), zero inline styles, guaranteed dragPan cleanup.
import { coreState, esc, dist } from './state.js';

const COMPASS_FULL_MIN_PX = 110, HALF_RING_MIN_PX = 65, PILL_MIN_PX = 45;
const PILL_AZIMUTH_DEG = 45, HALF_LBL_AZIMUTH_DEG = 225;
const SPOTLIGHT_SRC_ID = 'vp-radius-spotlight-src', SPOTLIGHT_LYR_ID = 'vp-radius-spotlight';
const COMPASS_SRC_ID = 'vp-radius-compass', COMPASS_TICK_ID = 'vp-radius-ticks', COMPASS_LBL_ID = 'vp-radius-labels';
const EMPTY_FC = Object.freeze({ type: 'FeatureCollection', features: [] });
const FILTER_TICK_ALL = ['==', ['get', 'kind'], 'tick'];
const FILTER_TICK_CARD = ['all', FILTER_TICK_ALL, ['==', ['get', 'tier'], 'cardinal']];
const FILTER_LBL_ALL = ['==', ['get', 'kind'], 'label'];
const FILTER_LBL_CARD = ['all', FILTER_LBL_ALL, ['==', ['get', 'tier'], 'cardinal']];

let overlayLayers = [], halfRingLayer = null, halfLabelMarker = null, halfVisible = false;
let peakMarker = null, pillMarker = null, centerMarker = null;
let hooksBound = false, mlHooksBound = false;
let compassFc = EMPTY_FC, spotlightFc = EMPTY_FC, compassMode = 'hidden', lastPxRadius = 0;
let currentState = null, callbacks = {}, activeDragCleanup = null, isDraggingEdge = false;

export function getRadiusThemePalette() {
  const b = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night')));
  const isSatDay = Boolean(!isNight && b && b.classList.contains('sat-on'));
  const ops = (globalThis.HikeMath && globalThis.HikeMath.RADIUS_SPOTLIGHT_OPACITY) || { day: 0.07, sat: 0.07, night: 0.16 };
  if (isNight) return { core: '#e0a458', halo: '#0f1419', fillOp: 0.03, spotOp: ops.night, haloOp: 0.88, halfOp: 0.78, tick: '#e0a458', lblCard: '#f4c684', lblMaj: '#d8ba90', lblHalo: 'rgba(15,20,25,0.92)' };
  if (isSatDay) return { core: '#f09b42', halo: '#0f1419', fillOp: 0.03, spotOp: ops.sat, haloOp: 0.85, halfOp: 0.82, tick: '#f09b42', lblCard: '#ffcf91', lblMaj: '#f2dec2', lblHalo: 'rgba(15,20,25,0.90)' };
  return { core: '#d96b1f', halo: '#ffffff', fillOp: 0.03, spotOp: ops.day, haloOp: 0.88, halfOp: 0.76, tick: '#b85312', lblCard: '#8c3b09', lblMaj: '#6c4220', lblHalo: 'rgba(255,253,248,0.94)' };
}

const getMl = () => (coreState.map && coreState.map._ml ? coreState.map._ml : null);
const blockMapTap = () => { globalThis.gRouteTapBlockUntil = Date.now() + 280; };

function removeLayerSafe(lyr) {
  if (!lyr) return;
  try { if (coreState.tools && coreState.tools.hasLayer(lyr)) coreState.tools.removeLayer(lyr); } catch (e) {}
  try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(lyr); } catch (e) {}
}

export function stopRadiusEdgeDrag(commit = false) {
  if (typeof activeDragCleanup === 'function') {
    const fn = activeDragCleanup;
    activeDragCleanup = null;
    fn(commit);
  }
  isDraggingEdge = false;
  const ml = getMl();
  try { if (ml && ml.dragPan && typeof ml.dragPan.enable === 'function') ml.dragPan.enable(); } catch (e) {}
}

function clearGlLayers() {
  compassFc = EMPTY_FC; spotlightFc = EMPTY_FC; compassMode = 'hidden';
  const ml = getMl();
  if (!ml) return;
  try {
    const cSrc = ml.getSource && ml.getSource(COMPASS_SRC_ID);
    if (cSrc && typeof cSrc.setData === 'function') cSrc.setData(EMPTY_FC);
    if (ml.getLayer && ml.getLayer(COMPASS_TICK_ID)) ml.setLayoutProperty(COMPASS_TICK_ID, 'visibility', 'none');
    if (ml.getLayer && ml.getLayer(COMPASS_LBL_ID)) ml.setLayoutProperty(COMPASS_LBL_ID, 'visibility', 'none');
    const sSrc = ml.getSource && ml.getSource(SPOTLIGHT_SRC_ID);
    if (sSrc && typeof sSrc.setData === 'function') sSrc.setData(EMPTY_FC);
    if (ml.getLayer && ml.getLayer(SPOTLIGHT_LYR_ID)) ml.setLayoutProperty(SPOTLIGHT_LYR_ID, 'visibility', 'none');
  } catch (e) {}
}

function ensureSpotlightLayer(ml, pal) {
  if (!ml || !coreState.map || !coreState.map._styleReady) return;
  try {
    if (!ml.getSource(SPOTLIGHT_SRC_ID)) ml.addSource(SPOTLIGHT_SRC_ID, { type: 'geojson', data: spotlightFc });
    else { const s = ml.getSource(SPOTLIGHT_SRC_ID); if (s && typeof s.setData === 'function') s.setData(spotlightFc); }
    const vis = spotlightFc && spotlightFc.features && spotlightFc.features.length > 0 ? 'visible' : 'none';
    if (!ml.getLayer(SPOTLIGHT_LYR_ID)) {
      const beforeId = ['hike-ov-fill', 'vp-mk-circle', COMPASS_TICK_ID].find((id) => ml.getLayer && ml.getLayer(id));
      ml.addLayer({ id: SPOTLIGHT_LYR_ID, type: 'fill', source: SPOTLIGHT_SRC_ID, layout: { visibility: vis }, paint: { 'fill-color': '#0B1220', 'fill-opacity': pal.spotOp } }, beforeId);
    } else {
      ml.setPaintProperty(SPOTLIGHT_LYR_ID, 'fill-opacity', pal.spotOp);
      ml.setLayoutProperty(SPOTLIGHT_LYR_ID, 'visibility', vis);
    }
  } catch (e) {}
}

function ensureCompassGlLayers(pal) {
  const ml = getMl();
  if (!ml || !coreState.map || !coreState.map._styleReady) return null;
  ensureSpotlightLayer(ml, pal);
  try {
    if (!ml.getSource(COMPASS_SRC_ID)) ml.addSource(COMPASS_SRC_ID, { type: 'geojson', data: compassFc, tolerance: 0.1 });
    if (!ml.getLayer(COMPASS_TICK_ID)) {
      ml.addLayer({ id: COMPASS_TICK_ID, type: 'line', source: COMPASS_SRC_ID, filter: FILTER_TICK_ALL, layout: { 'line-cap': 'round', visibility: 'none' }, paint: { 'line-color': pal.tick, 'line-width': ['match', ['get', 'tier'], 'cardinal', 2.0, 'major', 1.45, 1.0], 'line-opacity': ['match', ['get', 'tier'], 'cardinal', 0.96, 'major', 0.85, 0.68] } });
    } else ml.setPaintProperty(COMPASS_TICK_ID, 'line-color', pal.tick);
    const lblCol = ['case', ['==', ['get', 'tier'], 'cardinal'], pal.lblCard, pal.lblMaj];
    if (!ml.getLayer(COMPASS_LBL_ID)) {
      ml.addLayer({ id: COMPASS_LBL_ID, type: 'symbol', source: COMPASS_SRC_ID, filter: FILTER_LBL_ALL, layout: { 'text-field': ['get', 'label'], 'text-font': ['case', ['==', ['get', 'tier'], 'cardinal'], ['literal', ['Noto Sans Bold']], ['literal', ['Noto Sans Regular']]], 'text-size': ['case', ['==', ['get', 'tier'], 'cardinal'], 11.5, 10], 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-anchor': 'center', 'text-pitch-alignment': 'viewport', 'text-rotation-alignment': 'viewport', visibility: 'none' }, paint: { 'text-color': lblCol, 'text-halo-color': pal.lblHalo, 'text-halo-width': 1.8, 'text-halo-blur': 0.35 } });
    } else { ml.setPaintProperty(COMPASS_LBL_ID, 'text-color', lblCol); ml.setPaintProperty(COMPASS_LBL_ID, 'text-halo-color', pal.lblHalo); }
    const src = ml.getSource(COMPASS_SRC_ID);
    if (src && typeof src.setData === 'function') src.setData(compassFc);
    return ml;
  } catch (e) { return null; }
}

function measureScreenRadiusPx(st) {
  const hm = globalThis.HikeMath;
  if (!coreState.map || !st || !st.center || typeof L === 'undefined' || !hm || typeof hm.destinationPoint !== 'function') return 0;
  const north = hm.destinationPoint(st.center.lat, st.center.lng, st.radiusM, 0);
  const cPx = coreState.map.latLngToContainerPoint(L.latLng(st.center.lat, st.center.lng));
  const nPx = coreState.map.latLngToContainerPoint(L.latLng(north.lat, north.lng));
  return Math.hypot(nPx.x - cPx.x, nPx.y - cPx.y);
}

function syncZoomDependentOverlay() {
  if (!currentState || !currentState.active || !currentState.center || !coreState.map || !coreState.tools) return;
  const pxR = measureScreenRadiusPx(currentState);
  lastPxRadius = pxR;
  const wantHalf = pxR >= HALF_RING_MIN_PX;
  if (halfRingLayer) {
    if (wantHalf && !halfVisible) {
      halfRingLayer.addTo(coreState.tools);
      if (halfLabelMarker) halfLabelMarker.addTo(coreState.tools);
      halfVisible = true;
    } else if (!wantHalf && halfVisible) {
      removeLayerSafe(halfRingLayer);
      if (halfLabelMarker) removeLayerSafe(halfLabelMarker);
      halfVisible = false;
    }
  }
  compassMode = pxR >= COMPASS_FULL_MIN_PX ? 'full' : (pxR >= HALF_RING_MIN_PX ? 'cardinal' : 'hidden');
  const ml = ensureCompassGlLayers(getRadiusThemePalette());
  if (ml) {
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
  if (pillMarker && !isDraggingEdge) {
    const el = typeof pillMarker.getElement === 'function' ? pillMarker.getElement() : null;
    if (el) el.classList.toggle('vp-r-pill-hidden', pxR < PILL_MIN_PX);
  }
}

function ensureHooks() {
  if (!hooksBound && coreState.map && typeof coreState.map.on === 'function') {
    hooksBound = true;
    coreState.map.on('zoomend', syncZoomDependentOverlay);
    coreState.map.on('moveend', syncZoomDependentOverlay);
  }
  const ml = getMl();
  if (!mlHooksBound && ml && typeof ml.on === 'function') {
    mlHooksBound = true;
    ml.on('style.load', () => { if (currentState && currentState.active) syncZoomDependentOverlay(); });
    ml.on('styledata', () => {
      if (currentState && currentState.active && (!ml.getLayer(COMPASS_LBL_ID) || !ml.getLayer(SPOTLIGHT_LYR_ID))) syncZoomDependentOverlay();
    });
  }
}

function bindEdgeDragHandle(el) {
  if (!el || el._vpDragBound) return;
  el._vpDragBound = true;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove')) return;
    if (!currentState || !currentState.active || !currentState.center) return;
    const ml = getMl();
    const canvas = ml && typeof ml.getCanvas === 'function' ? ml.getCanvas() : null;
    if (!ml || !canvas) return;
    e.stopPropagation(); e.preventDefault();
    stopRadiusEdgeDrag(false);
    isDraggingEdge = true;
    el.classList.add('is-dragging');
    try { if (ml.dragPan && typeof ml.dragPan.disable === 'function') ml.dragPan.disable(); } catch (err) {}

    const ptrId = e.pointerId;
    let rafId = 0, pendingM = null, lastM = currentState.radiusM, moved = false;
    const flush = () => {
      rafId = 0;
      if (pendingM == null || !isDraggingEdge) return;
      lastM = pendingM; pendingM = null;
      if (typeof callbacks.onDragPreview === 'function') callbacks.onDragPreview(lastM);
    };
    const onMove = (ev) => {
      if (!isDraggingEdge || (ev.pointerId != null && ev.pointerId !== ptrId)) return;
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const ll = ml.unproject([ev.clientX - rect.left, ev.clientY - rect.top]);
      if (!ll || !Number.isFinite(ll.lat) || !Number.isFinite(ll.lng)) return;
      const rawM = dist(currentState.center, { lat: ll.lat, lng: ll.lng });
      const hm = globalThis.HikeMath;
      moved = true;
      pendingM = hm && typeof hm.clampRadiusM === 'function' ? hm.clampRadiusM(rawM) : Math.max(50, Math.min(50000, rawM));
      if (!rafId && typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(flush);
      else if (typeof requestAnimationFrame !== 'function') flush();
    };
    const cleanup = (commit) => {
      if (rafId && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rafId); rafId = 0; }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
        window.removeEventListener('blur', onCancel);
      }
      el.classList.remove('is-dragging');
      isDraggingEdge = false;
      try { if (ml.dragPan && typeof ml.dragPan.enable === 'function') ml.dragPan.enable(); } catch (err) {}
      blockMapTap();
      const finalM = pendingM != null ? pendingM : lastM;
      pendingM = null;
      if (commit && moved && typeof callbacks.onDragCommit === 'function') callbacks.onDragCommit(finalM);
    };
    const onUp = (ev) => { if (!ev || ev.pointerId == null || ev.pointerId === ptrId) { activeDragCleanup = null; cleanup(true); } };
    const onCancel = (ev) => { if (!ev || ev.pointerId == null || ev.pointerId === ptrId) { activeDragCleanup = null; cleanup(false); } };
    activeDragCleanup = cleanup;
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onMove, { capture: true, passive: false });
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('blur', onCancel);
    }
  });
}

function clearRingLayersOnly() {
  for (let i = 0; i < overlayLayers.length; i++) removeLayerSafe(overlayLayers[i]);
  overlayLayers = [];
  if (halfRingLayer) { removeLayerSafe(halfRingLayer); halfRingLayer = null; }
  if (halfLabelMarker) { removeLayerSafe(halfLabelMarker); halfLabelMarker = null; }
  halfVisible = false;
}

export function clearRadiusPeakMarker() {
  if (peakMarker) { removeLayerSafe(peakMarker); peakMarker = null; }
}

export function syncRadiusPeakMarker(st) {
  clearRadiusPeakMarker();
  const hp = st && st.terrain && st.terrain.highestPoint;
  if (!st || !st.active || !coreState.tools || typeof L === 'undefined' || !hp) return;
  if (!Number.isFinite(hp.lat) || !Number.isFinite(hp.lng) || !Number.isFinite(hp.elevM)) return;
  if (Math.abs(hp.lat) < 1e-6 && Math.abs(hp.lng) < 1e-6) return;
  const elevLbl = Math.round(hp.elevM) + ' m';
  peakMarker = L.marker(L.latLng(hp.lat, hp.lng), {
    icon: L.divIcon({ className: 'vp-r-peak-host', html: '<button type="button" class="vp-r-peak-btn" data-vp-rad-map="peak" aria-label="Najviša tačka ' + esc(elevLbl) + '"><span class="vp-r-peak-tri" aria-hidden="true">▲</span><span class="vp-r-peak-lbl">' + esc(elevLbl) + '</span></button>', iconSize: [0, 0], iconAnchor: [0, 0] }),
    interactive: true, keyboard: false, zIndexOffset: 246
  }).addTo(coreState.tools);
  const el = typeof peakMarker.getElement === 'function' ? peakMarker.getElement() : null;
  if (el) {
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); blockMapTap(); });
    el.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); blockMapTap(); if (typeof callbacks.onPeakClick === 'function') callbacks.onPeakClick(); });
  }
}

export function clearRadiusOverlay() {
  stopRadiusEdgeDrag(false);
  currentState = null;
  clearRingLayersOnly();
  if (centerMarker) { removeLayerSafe(centerMarker); centerMarker = null; }
  if (pillMarker) { removeLayerSafe(pillMarker); pillMarker = null; }
  clearRadiusPeakMarker();
  clearGlLayers();
}

export function drawRadiusOverlay(st, opts = {}) {
  const preservePill = Boolean(opts.preservePill && isDraggingEdge && pillMarker);
  if (!preservePill) clearRadiusOverlay();
  else clearRingLayersOnly();
  currentState = st;
  const hm = globalThis.HikeMath;
  if (!st || !st.active || !st.center || !coreState.tools || typeof L === 'undefined' || !hm) return;
  const pal = getRadiusThemePalette();
  const outerRing = hm.buildGeodesicCircleRing(st.center, st.radiusM, 72);
  if (outerRing.length < 4) return;
  const outerLl = outerRing.map((c) => L.latLng(c[1], c[0]));
  overlayLayers.push(
    L.polygon(outerLl, { fillColor: pal.core, fillOpacity: pal.fillOp, color: pal.core, weight: 0, opacity: 0 }).addTo(coreState.tools),
    L.polyline(outerLl, { color: pal.halo, weight: 4, opacity: pal.haloOp }).addTo(coreState.tools),
    L.polyline(outerLl, { color: pal.core, weight: 2, opacity: 0.98 }).addTo(coreState.tools)
  );
  const spotFeat = typeof hm.buildSpotlightPolygon === 'function' ? hm.buildSpotlightPolygon(outerRing) : null;
  spotlightFc = spotFeat ? { type: 'FeatureCollection', features: [spotFeat] } : EMPTY_FC;

  const halfRing = hm.buildGeodesicCircleRing(st.center, st.radiusM * 0.5, 72);
  if (halfRing.length >= 4) {
    halfRingLayer = L.polyline(halfRing.map((c) => L.latLng(c[1], c[0])), { color: pal.core, weight: 1.25, opacity: pal.halfOp, dashArray: '4 4' });
    const halfLbl = typeof hm.formatRadiusHalfLabel === 'function' ? hm.formatRadiusHalfLabel(st.radiusM) : '';
    if (halfLbl && typeof hm.destinationPoint === 'function') {
      const hPt = hm.destinationPoint(st.center.lat, st.center.lng, st.radiusM * 0.5, HALF_LBL_AZIMUTH_DEG);
      halfLabelMarker = L.marker(L.latLng(hPt.lat, hPt.lng), {
        icon: L.divIcon({ className: 'vp-r-half-host', html: '<span class="vp-r-half-lbl">' + esc(halfLbl) + '</span>', iconSize: [0, 0], iconAnchor: [0, 0] }),
        interactive: false, keyboard: false, zIndexOffset: 234
      });
    }
    halfVisible = false;
  }
  compassFc = typeof hm.buildRadiusCompassFeatures === 'function' ? hm.buildRadiusCompassFeatures(st.center, st.radiusM) : EMPTY_FC;

  if (!preservePill && st.originMode === 'manual') {
    centerMarker = L.marker(L.latLng(st.center.lat, st.center.lng), { icon: L.divIcon({ className: 'vp-r-pin-host vp-r-host-16', html: '<span class="vp-r-center"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }), interactive: false, keyboard: false, zIndexOffset: 236 }).addTo(coreState.tools);
  }
  const labelTxt = st.metrics ? ('R ' + st.metrics.radiusText) : '';
  if (labelTxt && typeof hm.destinationPoint === 'function') {
    const pillPt = hm.destinationPoint(st.center.lat, st.center.lng, st.radiusM, PILL_AZIMUTH_DEG);
    if (preservePill && pillMarker) {
      pillMarker.setLatLng(L.latLng(pillPt.lat, pillPt.lng));
      const pEl = typeof pillMarker.getElement === 'function' ? pillMarker.getElement() : null;
      const txtEl = pEl ? pEl.querySelector('.vp-r-pill-txt') : null;
      if (txtEl) txtEl.textContent = labelTxt;
    } else {
      pillMarker = L.marker(L.latLng(pillPt.lat, pillPt.lng), { icon: L.divIcon({ className: 'vp-r-pill-host', html: '<button type="button" class="vp-r-pill vp-r-drag-handle" data-vp-rad-map="drag-handle" aria-label="Povuci rub za promjenu radijusa"><span class="vp-r-grip" aria-hidden="true"></span><span class="vp-r-pill-txt">' + esc(labelTxt) + '</span></button>', iconSize: [0, 0], iconAnchor: [0, 0] }), interactive: true, keyboard: false, zIndexOffset: 244 }).addTo(coreState.tools);
      const pEl = typeof pillMarker.getElement === 'function' ? pillMarker.getElement() : null;
      bindEdgeDragHandle(pEl ? pEl.querySelector('.vp-r-drag-handle') : pEl);
    }
  }
  ensureHooks();
  syncZoomDependentOverlay();
  if (!preservePill) syncRadiusPeakMarker(st);
}

export function setRadiusLayerCallbacks(cbs) { callbacks = cbs || {}; }
export function getRadiusOverlayMeta() { return { compassMode, pxRadius: Math.round(lastPxRadius), isDraggingEdge }; }
