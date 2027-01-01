// ViaPeak — Alat #4: Swiss Alpine Geodesic Radius Controller (Level 2: state.js + dem-query.js + radius-layer.js)
// Strictly cacheOnly offline DEM sampling (0 network calls, mainDemGetImageData = 0), saved marker count, smart auto-fit.
import { coreState, dist } from './state.js';
import { queryElevationsBatch } from './dem-query.js';
import {
  getRadiusThemePalette, drawRadiusOverlay, clearRadiusOverlay,
  syncRadiusPeakMarker, setRadiusLayerCallbacks, getRadiusOverlayMeta
} from './radius-layer.js';
import { readKnownPeaksInRadius } from './radius-peaks.js';

const DEFAULT_RADIUS_M = 1000, GPS_MOVE_MIN_M = 2;

let active = false, center = null, originMode = 'manual', radiusM = DEFAULT_RADIUS_M;
let pickCenter = false, metrics = null, terrain = null, baseDemTerrain = null, demStatus = 'idle', demZoom = null;
let markersInfo = { count: 0, nearestDistM: null, nearestName: null, inside: [] };
let reqId = 0, pendingIdleCleanup = null;

const notifyCard = () => { if (typeof globalThis.gRenderRadiusCard === 'function') globalThis.gRenderRadiusCard(); };
const getValidGps = () => {
  const me = coreState.me;
  if (!me || !Number.isFinite(Number(me.lat)) || !Number.isFinite(Number(me.lng))) return null;
  const lat = Number(me.lat), lng = Number(me.lng);
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return null;
  return { lat, lng };
};

function readSavedMarkers() {
  if (typeof globalThis.gGetAllMarkers === 'function') {
    const all = globalThis.gGetAllMarkers();
    if (Array.isArray(all)) return all;
  }
  return Array.isArray(globalThis.MK) ? globalThis.MK : [];
}

function computeZoneMarkers() {
  const hm = globalThis.HikeMath;
  if (!center || !hm || typeof hm.countMarkersInRadius !== 'function') {
    return { count: 0, nearestDistM: null, nearestName: null, inside: [] };
  }
  return hm.countMarkersInRadius(center, radiusM, readSavedMarkers());
}

function makeLayerState() {
  return { active, center, originMode, radiusM, metrics, terrain };
}

async function queryPhaseSamples(pts, minZRef) {
  if (!pts.length) return [];
  let batch = null;
  try { batch = await queryElevationsBatch(pts, { cacheOnly: true }); } catch (e) {}
  return pts.map((pt, i) => {
    const b = Array.isArray(batch) ? batch[i] : null;
    const ok = b && b.source === 'dem' && Number.isFinite(b.elevM);
    if (ok && b.demZoom && b.demZoom < minZRef.val) minZRef.val = b.demZoom;
    return { ...pt, elevM: ok ? b.elevM : null };
  });
}

function clearPendingIdle() {
  if (typeof pendingIdleCleanup !== 'function') return;
  const fn = pendingIdleCleanup; pendingIdleCleanup = null;
  try { fn(); } catch (e) {}
}

function peakSig(t) {
  const hp = t && (t.highestPoint || t.peak);
  if (!hp) return '';
  return [t.maxElevM != null ? Math.round(t.maxElevM) : '', Number.isFinite(hp.lat) ? hp.lat.toFixed(5) : '',
    Number.isFinite(hp.lng) ? hp.lng.toFixed(5) : '', Number.isFinite(hp.elevM) ? Math.round(hp.elevM) : '',
    hp.name || '', hp.source || ''].join('|');
}

function applyKnownPeaksFusion() {
  const hm = globalThis.HikeMath;
  if (!hm || !center) { terrain = baseDemTerrain; return false; }
  const prevSig = peakSig(terrain), prevHas = Boolean(terrain);
  const peaks = readKnownPeaksInRadius(coreState.map, center, radiusM);
  terrain = typeof hm.mergeKnownPeaksIntoTerrain === 'function'
    ? hm.mergeKnownPeaksIntoTerrain(baseDemTerrain, center, radiusM, peaks) : baseDemTerrain;
  return prevHas !== Boolean(terrain) || prevSig !== peakSig(terrain);
}

function scheduleIdlePeakRefresh(myReq) {
  clearPendingIdle();
  const ml = coreState.map && coreState.map._ml ? coreState.map._ml : null;
  if (!ml || typeof ml.once !== 'function') return;
  const onIdle = () => {
    pendingIdleCleanup = null;
    if (myReq !== reqId || !active || !center) return;
    if (applyKnownPeaksFusion()) { syncRadiusPeakMarker(makeLayerState()); notifyCard(); }
  };
  ml.once('idle', onIdle);
  pendingIdleCleanup = () => { if (typeof ml.off === 'function') ml.off('idle', onIdle); };
}

function commitTerrainResult(base, status, zoom, myReq) {
  baseDemTerrain = base; demStatus = status; demZoom = zoom;
  applyKnownPeaksFusion(); syncRadiusPeakMarker(makeLayerState()); notifyCard();
  scheduleIdlePeakRefresh(myReq);
}

async function sampleTerrainOfflineAsync(myReq) {
  const hm = globalThis.HikeMath;
  if (!hm || !active || !center) return;
  const coarse = hm.buildRadiusCoarseGrid(center, radiusM);
  if (!coarse.points.length) { baseDemTerrain = null; terrain = null; demStatus = 'offline-missing'; demZoom = null; notifyCard(); return; }
  demStatus = 'loading'; demZoom = null; notifyCard();
  const minZRef = { val: Infinity };

  const p1 = await queryPhaseSamples(coarse.points, minZRef);
  if (myReq !== reqId || !active) return;
  let acc = hm.mergeRadiusExtrema(null, p1);
  if (acc.validCount === 0) { commitTerrainResult(null, 'offline-missing', null, myReq); return; }

  const sep = hm.pickSeparatedExtrema(p1, radiusM, coarse.coarseSpacingM);
  const p2Pts = hm.buildLocalRefinementGrid(center, radiusM, sep.highest.concat(sep.lowest), coarse.phase2HalfSpanM);
  if (p2Pts.length) {
    const p2 = await queryPhaseSamples(p2Pts, minZRef);
    if (myReq !== reqId || !active) return;
    acc = hm.mergeRadiusExtrema(acc, p2);
  }
  const p3Pts = hm.buildSummitLockGrid(center, radiusM, { highest: acc.highestPoint, lowest: acc.lowestPoint }, coarse.phase3StepM);
  if (p3Pts.length) {
    const p3 = await queryPhaseSamples(p3Pts, minZRef);
    if (myReq !== reqId || !active) return;
    acc = hm.mergeRadiusExtrema(acc, p3);
  }
  const base = hm.finalizeRadiusTerrain(acc);
  commitTerrainResult(base, base && base.validCount > 0 ? 'dem' : 'offline-missing', Number.isFinite(minZRef.val) ? minZRef.val : null, myReq);
}

function refreshRadiusComputation(opts = {}) {
  const hm = globalThis.HikeMath;
  if (!hm || !center) return;
  clearPendingIdle();
  radiusM = hm.clampRadiusM(radiusM);
  metrics = hm.computeRadiusMetrics(radiusM);
  markersInfo = computeZoneMarkers();
  baseDemTerrain = null;
  terrain = null;
  const myReq = ++reqId;
  drawRadiusOverlay(makeLayerState());
  if (opts.fit) fitRadiusBounds();
  sampleTerrainOfflineAsync(myReq);
}

function previewEdgeDragRadius(nextM) {
  const hm = globalThis.HikeMath;
  if (!active || !center || !hm) return;
  radiusM = hm.clampRadiusM(nextM);
  metrics = hm.computeRadiusMetrics(radiusM);
  drawRadiusOverlay(makeLayerState(), { preservePill: true });
  notifyCard();
}

function commitEdgeDragRadius(finalM) {
  const hm = globalThis.HikeMath;
  if (!active || !center || !hm) return;
  radiusM = hm.clampRadiusM(finalM);
  refreshRadiusComputation({ fit: false });
}

export function focusRadiusPeakToPointInfo() {
  const hp = terrain && terrain.highestPoint;
  if (!active || !hp || !Number.isFinite(hp.lat) || !Number.isFinite(hp.lng)) return false;
  if (Math.abs(hp.lat) < 1e-6 && Math.abs(hp.lng) < 1e-6) return false;
  const target = { lat: Number(hp.lat), lng: Number(hp.lng) };
  const prevCenter = center ? { lat: Number(center.lat), lng: Number(center.lng) } : null;
  const peakName = typeof hp.name === 'string' ? hp.name.trim() : '';
  closeRadiusTool();
  if (typeof globalThis.locLock !== 'undefined') globalThis.locLock = false;
  if (typeof globalThis.setMode === 'function') globalThis.setMode('elev', true);
  if (coreState.map && typeof L !== 'undefined') {
    const curZ = typeof coreState.map.getZoom === 'function' ? Number(coreState.map.getZoom()) : 14;
    const z = Number.isFinite(curZ) ? Math.max(curZ, 14) : 14;
    if (typeof coreState.map.setView === 'function') coreState.map.setView(L.latLng(target.lat, target.lng), z, { animate: true });
    const ll = L.latLng(target.lat, target.lng);
    if (prevCenter) ll.originPt = prevCenter;
    if (peakName) ll.peakName = peakName;
    if (typeof globalThis.elevAt === 'function') globalThis.elevAt(ll);
  }
  if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
  if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
  return true;
}

setRadiusLayerCallbacks({
  onDragPreview: previewEdgeDragRadius,
  onDragCommit: commitEdgeDragRadius,
  onPeakClick: focusRadiusPeakToPointInfo
});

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
  pickCenter = false;
  refreshRadiusComputation({ fit: opts.fit !== false });
  return getRadiusSnapshot();
}

export function handleRadiusMapTap(p) {
  if (!active || !p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return getRadiusSnapshot();
  const pt = { lat: Number(p.lat), lng: Number(p.lng) };
  let shouldFit = false;
  if (pickCenter || !center) {
    center = pt; originMode = 'manual'; pickCenter = false; shouldFit = true;
  } else {
    const d = dist(center, pt);
    radiusM = globalThis.HikeMath ? globalThis.HikeMath.clampRadiusM(d) : Math.max(50, Math.min(50000, d));
  }
  refreshRadiusComputation({ fit: shouldFit });
  return getRadiusSnapshot();
}

export function setRadiusToolMeters(meters, opts = {}) {
  if (!active || !center) return getRadiusSnapshot();
  const next = globalThis.HikeMath ? globalThis.HikeMath.clampRadiusM(meters) : Math.max(50, Math.min(50000, Number(meters) || DEFAULT_RADIUS_M));
  const shouldFit = opts.fit !== false;
  if (Math.abs(next - radiusM) < 1e-6) {
    if (shouldFit) fitRadiusBounds();
    notifyCard();
    return getRadiusSnapshot();
  }
  radiusM = next;
  refreshRadiusComputation({ fit: shouldFit });
  return getRadiusSnapshot();
}

export const stepRadiusTool = (dir) => (active && center && globalThis.HikeMath
  ? setRadiusToolMeters(globalThis.HikeMath.stepRadiusM(radiusM, dir), { fit: false })
  : getRadiusSnapshot());
export const startRadiusPickCenter = () => { if (active) { pickCenter = true; notifyCard(); } return getRadiusSnapshot(); };
export const cancelRadiusPickCenter = () => { if (!active || !pickCenter) return false; pickCenter = false; notifyCard(); return true; };

export function recenterRadiusToGps() {
  const gps = active ? getValidGps() : null;
  if (!gps) return false;
  center = gps; originMode = 'gps'; pickCenter = false;
  refreshRadiusComputation({ fit: true });
  return true;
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
    paddingTopLeft: [28, 72],
    paddingBottomRight: [28, Math.max(96, Math.min(460, cardH + deckH + 32))],
    maxZoom: 16
  });
  return true;
}

export function updateRadiusFromGps(ll) {
  if (!active || originMode !== 'gps' || pickCenter || !ll) return;
  const lat = Number(ll.lat), lng = Number(ll.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (center && dist(center, { lat, lng }) < GPS_MOVE_MIN_M)) return;
  center = { lat, lng };
  refreshRadiusComputation({ fit: false });
}

export const redrawRadiusOverlay = () => { if (active) drawRadiusOverlay(makeLayerState()); };
export const isRadiusToolActive = () => active;

export function closeRadiusTool() {
  clearPendingIdle();
  reqId++; active = false; center = null; originMode = 'manual'; radiusM = DEFAULT_RADIUS_M;
  pickCenter = false; metrics = null; baseDemTerrain = null; terrain = null; demStatus = 'idle'; demZoom = null;
  markersInfo = { count: 0, nearestDistM: null, nearestName: null, inside: [] };
  clearRadiusOverlay();
  if (typeof globalThis.gCloseRadiusCard === 'function') globalThis.gCloseRadiusCard();
}

export function getRadiusSnapshot() {
  const pal = getRadiusThemePalette();
  const meta = getRadiusOverlayMeta();
  return {
    active, center: center ? { lat: center.lat, lng: center.lng } : null, originMode, radiusM, pickCenter,
    metrics, terrain, demStatus, demZoom,
    markersInCount: markersInfo.count,
    markersInfo,
    hasGps: Boolean(getValidGps()),
    compassMode: meta.compassMode,
    pxRadius: meta.pxRadius,
    isDraggingEdge: meta.isDraggingEdge,
    themeCore: pal.core
  };
}
