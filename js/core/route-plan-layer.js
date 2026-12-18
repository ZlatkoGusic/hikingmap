// ViaPeak — MapLibre GL GPU Layer & Touch Pin Drag for Tactical Hybrid Route Planner (0 DOM markers, 0 move/drag DOM writes)
import { coreState } from './state.js';

const SRC_LINES = 'vp-rp-lines-src';
const SRC_PINS = 'vp-rp-pins-src';
const SRC_SCRUB = 'vp-rp-scrub-src';
const LYR_HALO = 'vp-rp-halo';
const LYR_SOLID = 'vp-rp-solid';
const LYR_DASHED = 'vp-rp-dashed';
const LYR_PINS_BG = 'vp-rp-pins-bg';
const LYR_PINS_LBL = 'vp-rp-pins-lbl';
const LYR_SCRUB = 'vp-rp-scrub-dot';
const EMPTY_FC = { type: 'FeatureCollection', features: [] };

let hooksBound = false;
let dragBound = false;
let activeState = null;
let lastScrubPt = null;
let dragState = null;
let justDraggedUntil = 0;
let dragCallbacks = { onMoveEnd: null, isActive: null };

function getMl() {
  return coreState.map && coreState.map._ml ? coreState.map._ml : null;
}

export function getRoutePlanThemeMode() {
  const body = typeof document !== 'undefined' ? document.body : null;
  if (body && (body.getAttribute('data-theme') === 'night' || body.classList.contains('g-night'))) return 'night';
  return Boolean(body && body.classList.contains('sat-on')) ? 'sat' : 'day';
}

const HALO_WIDTH_EXPR = ['interpolate', ['linear'], ['zoom'], 10, 7, 16, 10];
const CORE_WIDTH_EXPR = ['interpolate', ['linear'], ['zoom'], 10, 3.5, 16, 5.5];

function getThemeColors(theme) {
  if (theme === 'night') {
    return { accent: '#38BDF8', halo: '#0B1220', haloOpacity: 0.92, start: '#4ADE80', via: '#1E293B', pinStroke: '#0B1220', lblColor: '#FFFFFF', endLbl: '#0B1220', scrubFill: '#38BDF8', scrubStroke: '#0B1220' };
  }
  if (theme === 'sat') {
    return { accent: '#38BDF8', halo: '#0B1220', haloOpacity: 0.92, start: '#22C55E', via: '#0F172A', pinStroke: '#0B1220', lblColor: '#FFFFFF', endLbl: '#0B1220', scrubFill: '#38BDF8', scrubStroke: '#0B1220' };
  }
  return { accent: '#2563EB', halo: '#FFFFFF', haloOpacity: 0.94, start: '#16A34A', via: '#1E293B', pinStroke: '#FFFFFF', lblColor: '#FFFFFF', endLbl: '#FFFFFF', scrubFill: '#2563EB', scrubStroke: '#FFFFFF' };
}

function setSourceData(ml, id, fc) {
  const src = ml.getSource(id);
  if (src && typeof src.setData === 'function') src.setData(fc);
  else ml.addSource(id, { type: 'geojson', data: fc });
}

function ensureGlLayers(ml, geo, theme) {
  if (!ml || !coreState.map || !coreState.map._styleReady) return false;
  const pal = getThemeColors(theme);
  try {
    setSourceData(ml, SRC_LINES, geo.lines);
    setSourceData(ml, SRC_PINS, geo.pins);
    setSourceData(ml, SRC_SCRUB, geo.scrub);

    const haloOpExpr = ['case', ['==', ['get', 'pending'], 1], 0.55, pal.haloOpacity];
    if (!ml.getLayer(LYR_HALO)) {
      ml.addLayer({ id: LYR_HALO, type: 'line', source: SRC_LINES, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.halo, 'line-width': HALO_WIDTH_EXPR, 'line-opacity': haloOpExpr } });
    } else {
      ml.setPaintProperty(LYR_HALO, 'line-color', pal.halo);
      ml.setPaintProperty(LYR_HALO, 'line-width', HALO_WIDTH_EXPR);
      ml.setPaintProperty(LYR_HALO, 'line-opacity', haloOpExpr);
    }

    if (!ml.getLayer(LYR_SOLID)) {
      ml.addLayer({ id: LYR_SOLID, type: 'line', source: SRC_LINES, filter: ['all', ['==', ['get', 'dashed'], 0], ['!=', ['get', 'pending'], 1]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.accent, 'line-width': CORE_WIDTH_EXPR, 'line-opacity': 0.99 } });
    } else {
      ml.setPaintProperty(LYR_SOLID, 'line-color', pal.accent);
      ml.setPaintProperty(LYR_SOLID, 'line-width', CORE_WIDTH_EXPR);
    }

    const dashedOpExpr = ['case', ['==', ['get', 'pending'], 1], 0.72, 0.99];
    if (!ml.getLayer(LYR_DASHED)) {
      ml.addLayer({ id: LYR_DASHED, type: 'line', source: SRC_LINES, filter: ['any', ['==', ['get', 'dashed'], 1], ['==', ['get', 'pending'], 1]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.accent, 'line-width': CORE_WIDTH_EXPR, 'line-opacity': dashedOpExpr, 'line-dasharray': [2.2, 1.8] } });
    } else {
      ml.setPaintProperty(LYR_DASHED, 'line-color', pal.accent);
      ml.setPaintProperty(LYR_DASHED, 'line-width', CORE_WIDTH_EXPR);
      ml.setPaintProperty(LYR_DASHED, 'line-opacity', dashedOpExpr);
    }

    const pinFillExpr = ['match', ['get', 'kind'], 'start', pal.start, 'end', pal.accent, pal.via];
    if (!ml.getLayer(LYR_PINS_BG)) {
      ml.addLayer({
        id: LYR_PINS_BG, type: 'circle', source: SRC_PINS,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], 1], 12, 10],
          'circle-color': pinFillExpr,
          'circle-stroke-color': pal.pinStroke,
          'circle-stroke-width': ['case', ['==', ['get', 'active'], 1], 2.4, 2]
        }
      });
    } else {
      ml.setPaintProperty(LYR_PINS_BG, 'circle-color', pinFillExpr);
      ml.setPaintProperty(LYR_PINS_BG, 'circle-stroke-color', pal.pinStroke);
    }

    const lblFillExpr = ['match', ['get', 'kind'], 'end', pal.endLbl, pal.lblColor];
    if (!ml.getLayer(LYR_PINS_LBL)) {
      ml.addLayer({
        id: LYR_PINS_LBL, type: 'symbol', source: SRC_PINS,
        layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 10.5, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': lblFillExpr }
      });
    } else ml.setPaintProperty(LYR_PINS_LBL, 'text-color', lblFillExpr);

    if (!ml.getLayer(LYR_SCRUB)) {
      ml.addLayer({
        id: LYR_SCRUB, type: 'circle', source: SRC_SCRUB,
        paint: { 'circle-radius': 6, 'circle-color': pal.scrubFill, 'circle-stroke-color': pal.scrubStroke, 'circle-stroke-width': 2.2 }
      });
    } else {
      ml.setPaintProperty(LYR_SCRUB, 'circle-color', pal.scrubFill);
      ml.setPaintProperty(LYR_SCRUB, 'circle-stroke-color', pal.scrubStroke);
    }
    if (typeof ml.triggerRepaint === 'function') ml.triggerRepaint();
    return true;
  } catch (e) {
    return false;
  }
}

function findPinIndexAtClient(ml, clientX, clientY, radiusPx = 14) {
  if (!activeState || !Array.isArray(activeState.waypoints) || !activeState.waypoints.length) return -1;
  const canvas = ml.getCanvas();
  if (!canvas) return -1;
  const rect = canvas.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  let bestIdx = -1;
  let bestD = radiusPx;
  for (let i = 0; i < activeState.waypoints.length; i++) {
    const wp = activeState.waypoints[i];
    const sp = ml.project([wp.lng, wp.lat]);
    const d = Math.hypot(sp.x - px, sp.y - py);
    if (d <= bestD) { bestD = d; bestIdx = i; }
  }
  return bestIdx;
}

function finishPinDrag(ml, commit) {
  const st = dragState;
  dragState = null;
  try {
    if (ml && ml.dragPan && typeof ml.dragPan.enable === 'function') ml.dragPan.enable();
  } catch (e) {}
  if (!st) return;
  justDraggedUntil = Date.now() + 250;
  if (commit && st.moved && st.lastLngLat && typeof dragCallbacks.onMoveEnd === 'function') {
    dragCallbacks.onMoveEnd(st.idx, st.lastLngLat);
  } else if (activeState) {
    syncRoutePlanLayer(activeState, lastScrubPt);
  }
}

function bindPinDragHandlers(ml) {
  if (dragBound || !ml || typeof ml.getCanvas !== 'function') return;
  const canvas = ml.getCanvas();
  if (!canvas) return;
  dragBound = true;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove')) return;
    if (typeof dragCallbacks.isActive === 'function' && !dragCallbacks.isActive()) return;
    const ip = typeof document !== 'undefined' ? document.getElementById('ip') : null;
    if (ip && ip.classList.contains('vp-expanded')) return;
    const idx = findPinIndexAtClient(ml, e.clientX, e.clientY, 14);
    if (idx < 0) return;
    dragState = { id: e.pointerId, idx, x0: e.clientX, y0: e.clientY, moved: false, lastLngLat: null };
    try { if (ml.dragPan && typeof ml.dragPan.disable === 'function') ml.dragPan.disable(); } catch (err) {}
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.id || !activeState) return;
    if (!dragState.moved && Math.hypot(e.clientX - dragState.x0, e.clientY - dragState.y0) < 4) return;
    dragState.moved = true;
    const rect = canvas.getBoundingClientRect();
    const ll = ml.unproject([e.clientX - rect.left, e.clientY - rect.top]);
    dragState.lastLngLat = { lat: ll.lat, lng: ll.lng };
    const hm = globalThis.HikeMath;
    if (!hm || typeof hm.moveRoutePlanWaypoint !== 'function' || typeof hm.buildRoutePlanGeoJson !== 'function') return;
    const preview = hm.moveRoutePlanWaypoint(activeState, dragState.idx, dragState.lastLngLat).state;
    const geo = hm.buildRoutePlanGeoJson(preview, { dragIdx: dragState.idx, scrubPt: lastScrubPt });
    setSourceData(ml, SRC_LINES, geo.lines);
    setSourceData(ml, SRC_PINS, geo.pins);
  });

  const endHandler = (commit) => (e) => {
    if (!dragState || (e && e.pointerId != null && e.pointerId !== dragState.id)) return;
    finishPinDrag(ml, commit);
  };
  canvas.addEventListener('pointerup', endHandler(true));
  canvas.addEventListener('pointercancel', endHandler(false));
  if (typeof window !== 'undefined') window.addEventListener('blur', () => finishPinDrag(ml, false));
}

function ensureHooks(ml) {
  if (!ml) return;
  bindPinDragHandlers(ml);
  if (hooksBound || typeof ml.on !== 'function') return;
  hooksBound = true;
  ml.on('style.load', () => { if (activeState) redrawRoutePlanLayer(); });
  ml.on('styledata', () => {
    if (!activeState || !coreState.map || !coreState.map._styleReady) return;
    if (!ml.getLayer(LYR_PINS_LBL) || !ml.getSource(SRC_LINES)) redrawRoutePlanLayer();
  });
  ml.on('sourcedata', (e) => {
    if (!activeState || !e || !e.isSourceLoaded) return;
    if (e.sourceId === SRC_LINES || e.sourceId === SRC_PINS || e.sourceId === SRC_SCRUB) {
      if (typeof ml.triggerRepaint === 'function') ml.triggerRepaint();
    }
  });
}

export function bindRoutePlanDragCallbacks(cbs) {
  dragCallbacks = { ...dragCallbacks, ...(cbs || {}) };
}

export function wasRoutePlanJustDragged() {
  return Date.now() < justDraggedUntil;
}

export function syncRoutePlanLayer(planState, scrubPt = null) {
  activeState = planState;
  lastScrubPt = scrubPt;
  const ml = getMl();
  if (!ml || !coreState.map || !coreState.map._styleReady) return false;
  ensureHooks(ml);
  const hm = globalThis.HikeMath;
  const geo = planState && hm && typeof hm.buildRoutePlanGeoJson === 'function'
    ? hm.buildRoutePlanGeoJson(planState, { scrubPt })
    : { lines: EMPTY_FC, pins: EMPTY_FC, scrub: EMPTY_FC };
  return ensureGlLayers(ml, geo, getRoutePlanThemeMode());
}

export function updateRoutePlanScrubDot(scrubPt) {
  lastScrubPt = scrubPt;
  const ml = getMl();
  if (!ml || !ml.getSource(SRC_SCRUB)) return false;
  const fc = scrubPt && Number.isFinite(scrubPt.lat) && Number.isFinite(scrubPt.lng)
    ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { band: scrubPt.slopeBand || 'flat' }, geometry: { type: 'Point', coordinates: [scrubPt.lng, scrubPt.lat] } }] }
    : EMPTY_FC;
  setSourceData(ml, SRC_SCRUB, fc);
  if (typeof ml.triggerRepaint === 'function') ml.triggerRepaint();
  return true;
}

export function redrawRoutePlanLayer() {
  return syncRoutePlanLayer(activeState, lastScrubPt);
}

export function clearRoutePlanLayer() {
  const ml = getMl();
  if (dragState) finishPinDrag(ml, false);
  activeState = null;
  lastScrubPt = null;
  if (!ml) return;
  try {
    if (ml.getSource(SRC_LINES)) ml.getSource(SRC_LINES).setData(EMPTY_FC);
    if (ml.getSource(SRC_PINS)) ml.getSource(SRC_PINS).setData(EMPTY_FC);
    if (ml.getSource(SRC_SCRUB)) ml.getSource(SRC_SCRUB).setData(EMPTY_FC);
    if (typeof ml.triggerRepaint === 'function') ml.triggerRepaint();
  } catch (e) {}
}

export function queryRoutePlanSegmentAtPoint(containerPoint, planState, opts = {}) {
  const ml = getMl();
  if (!ml || !containerPoint || !planState || !Array.isArray(planState.waypoints)) return -1;
  const pinGuardPx = Number.isFinite(opts.pinGuardPx) ? opts.pinGuardPx : 18;
  for (let i = 0; i < planState.waypoints.length; i++) {
    const wp = planState.waypoints[i];
    const sp = ml.project([wp.lng, wp.lat]);
    if (Math.hypot(sp.x - containerPoint.x, sp.y - containerPoint.y) <= pinGuardPx) return -1;
  }
  const pad = Number.isFinite(opts.padPx) ? opts.padPx : 14;
  if (typeof ml.queryRenderedFeatures === 'function' && (ml.getLayer(LYR_SOLID) || ml.getLayer(LYR_DASHED))) {
    try {
      const layers = [LYR_SOLID, LYR_DASHED].filter((id) => ml.getLayer(id));
      const box = [[containerPoint.x - pad, containerPoint.y - pad], [containerPoint.x + pad, containerPoint.y + pad]];
      const feats = ml.queryRenderedFeatures(box, { layers });
      if (feats && feats.length && feats[0].properties && Number.isInteger(Number(feats[0].properties.segIdx))) {
        return Number(feats[0].properties.segIdx);
      }
    } catch (e) {}
  }
  return -1;
}

export function getRoutePlanGlLayerIds() {
  return { linesSrc: SRC_LINES, pinsSrc: SRC_PINS, scrubSrc: SRC_SCRUB, layers: [LYR_HALO, LYR_SOLID, LYR_DASHED, LYR_PINS_BG, LYR_PINS_LBL, LYR_SCRUB] };
}
