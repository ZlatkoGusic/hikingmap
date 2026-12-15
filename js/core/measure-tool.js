// ViaPeak — Alat #3: Measure Distance & Polygon Area Tool Controller (Level 1: state.js + dem-query.js)
// Strictly cacheOnly offline DEM sampling (0 network calls, mainDemGetImageData = 0), 3-theme Swiss overlay, 0 inline styles.

import { coreState, esc } from './state.js';
import { queryElevationsBatch } from './dem-query.js';

const DUP_MIN_DIST_M = 1;
const PILL_MIN_SPAN_PX = 75;

let active = false;
let points = [];        // [{ lat, lng, elevM: number|null, demZoom: number|null }]
let areaMode = false;
let samples = [];       // [{ lat, lng, distM, isVertex, elevM: number|null }]
let polyline = null;
let polygon = null;
let profile = null;
let toblerMin = null;
let demStatus = 'idle'; // 'idle' | 'loading' | 'dem' | 'missing'
let demZoom = null;
let scrubState = null;
let reqId = 0;

let overlayLayers = [];
let totalPillMarker = null;
let scrubMarker = null;
let hooksBound = false;

function getThemeMode() {
  const b = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night')));
  return { isNight, isSatDay: Boolean(!isNight && b && b.classList.contains('sat-on')) };
}

function removeLayerSafe(lyr) {
  if (!lyr) return;
  try { if (coreState.tools && coreState.tools.hasLayer(lyr)) coreState.tools.removeLayer(lyr); } catch (e) {}
  try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(lyr); } catch (e) {}
}

function clearScrubMarker() {
  if (!scrubMarker) return;
  removeLayerSafe(scrubMarker);
  scrubMarker = null;
}

function clearMeasureOverlay() {
  for (let i = 0; i < overlayLayers.length; i++) removeLayerSafe(overlayLayers[i]);
  overlayLayers = [];
  totalPillMarker = null;
  clearScrubMarker();
}

function syncTotalPillVisibility() {
  if (!totalPillMarker || !coreState.map || points.length < 2 || typeof L === 'undefined') return;
  const el = typeof totalPillMarker.getElement === 'function' ? totalPillMarker.getElement() : null;
  if (!el) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const pt = coreState.map.latLngToContainerPoint(L.latLng(points[i].lat, points[i].lng));
    if (pt.x < minX) minX = pt.x; if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x; if (pt.y > maxY) maxY = pt.y;
  }
  el.classList.toggle('vp-m-pill-hidden', Math.hypot(maxX - minX, maxY - minY) < PILL_MIN_SPAN_PX);
}

function ensureMeasureMapHooks() {
  if (hooksBound || !coreState.map || typeof coreState.map.on !== 'function') return;
  hooksBound = true;
  coreState.map.on('zoomend', syncTotalPillVisibility);
}

function getPillAnchorLatLng() {
  if (points.length < 2) return null;
  if (areaMode && points.length >= 3) {
    let lat = 0, lng = 0;
    for (let i = 0; i < points.length; i++) { lat += points[i].lat; lng += points[i].lng; }
    return L.latLng(lat / points.length, lng / points.length);
  }
  const hm = globalThis.HikeMath;
  if (hm && samples.length >= 2) {
    const mid = hm.interpolateProfileAtRatio(samples, 0.5);
    if (mid && Number.isFinite(mid.lat) && Number.isFinite(mid.lng)) return L.latLng(mid.lat, mid.lng);
  }
  const a = points[0], b = points[points.length - 1];
  return L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
}

function buildPillText() {
  const hm = globalThis.HikeMath;
  if (!hm || points.length < 2) return '';
  if (areaMode && polygon && points.length >= 3) return polygon.areaText;
  return polyline ? hm.formatMeasureDist(polyline.dist2DM) : '';
}

function updateScrubMarker(lat, lng) {
  if (!active || !coreState.tools || typeof L === 'undefined' || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
  const ll = L.latLng(lat, lng);
  if (scrubMarker) { scrubMarker.setLatLng(ll); return; }
  scrubMarker = L.marker(ll, {
    icon: L.divIcon({
      className: 'vp-m-node-host vp-m-host-16',
      html: '<span class="vp-m-node vp-m-scrub"></span>',
      iconSize: [16, 16], iconAnchor: [8, 8]
    }),
    interactive: false, keyboard: false, zIndexOffset: 250
  }).addTo(coreState.tools);
}

function drawMeasureOverlay() {
  clearMeasureOverlay();
  if (!active || !points.length || !coreState.tools || typeof L === 'undefined') return;
  const { isNight, isSatDay } = getThemeMode();
  const coreColor = isNight ? '#e0a458' : (isSatDay ? '#f09b42' : '#d96b1f');
  const haloColor = (isNight || isSatDay) ? '#0f1419' : '#ffffff';
  const llPts = points.map((p) => L.latLng(p.lat, p.lng));

  if (areaMode && llPts.length >= 3) {
    // opacity: 0 suppresses hike-ov-poly-outline so crisp Swiss hairline draws the border
    overlayLayers.push(L.polygon(llPts, {
      fillColor: coreColor, fillOpacity: isNight ? 0.16 : (isSatDay ? 0.18 : 0.14),
      color: coreColor, weight: 0, opacity: 0
    }).addTo(coreState.tools));
  }
  if (llPts.length >= 2) {
    const linePts = (areaMode && llPts.length >= 3) ? llPts.concat([llPts[0]]) : llPts;
    overlayLayers.push(
      L.polyline(linePts, { color: haloColor, weight: 4, opacity: isSatDay ? 0.85 : 0.88 }).addTo(coreState.tools),
      L.polyline(linePts, { color: coreColor, weight: 2, opacity: 0.98 }).addTo(coreState.tools)
    );
  }
  for (let i = 0; i < llPts.length; i++) {
    const isStart = i === 0, isLast = i === llPts.length - 1 && llPts.length > 1;
    const size = isLast ? 16 : (isStart ? 14 : 10);
    const cls = isLast ? 'vp-m-node vp-m-last' : (isStart ? 'vp-m-node vp-m-start' : 'vp-m-node vp-m-mid');
    const hostCls = isLast ? 'vp-m-node-host vp-m-host-16' : (isStart ? 'vp-m-node-host vp-m-host-14' : 'vp-m-node-host vp-m-host-10');
    overlayLayers.push(L.marker(llPts[i], {
      icon: L.divIcon({ className: hostCls, html: '<span class="' + cls + '"></span>', iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
      interactive: false, keyboard: false, zIndexOffset: isLast ? 235 : (isStart ? 232 : 228)
    }).addTo(coreState.tools));
  }
  const pillTxt = buildPillText(), pillLl = getPillAnchorLatLng();
  if (pillTxt && pillLl) {
    totalPillMarker = L.marker(pillLl, {
      icon: L.divIcon({ className: 'vp-m-pill-host', html: '<span class="vp-m-pill">' + esc(pillTxt) + '</span>', iconSize: [0, 0], iconAnchor: [0, 0] }),
      interactive: false, keyboard: false, zIndexOffset: 240
    }).addTo(coreState.tools);
    overlayLayers.push(totalPillMarker);
    ensureMeasureMapHooks();
    syncTotalPillVisibility();
  }
  if (scrubState) updateScrubMarker(scrubState.lat, scrubState.lng);
}

const notifyCard = () => { if (typeof globalThis.gRenderMeasureCard === 'function') globalThis.gRenderMeasureCard(); };

function resetState(nextActive) {
  reqId++;
  active = nextActive;
  points = []; areaMode = false; samples = [];
  polyline = null; polygon = null; profile = null; toblerMin = null;
  demStatus = 'idle'; demZoom = null; scrubState = null;
  clearMeasureOverlay();
}

function recomputeSync() {
  const hm = globalThis.HikeMath;
  if (!hm) return;
  if (areaMode && points.length < 3) areaMode = false;
  polyline = hm.computePolylineMetrics(points);
  polygon = points.length >= 3 ? hm.computePolygonMetrics(points) : null;
  if (points.length >= 2) {
    samples = hm.samplePolylinePoints(points, { closed: areaMode && points.length >= 3 });
    profile = null;
    toblerMin = hm.estimateToblerMinutes(samples);
  } else {
    samples = []; profile = null; toblerMin = null;
  }
  scrubState = null;
  clearScrubMarker();
}

async function sampleDemOfflineAsync(myReq) {
  const hm = globalThis.HikeMath;
  if (!hm || !active) return;

  if (points.length === 1) {
    demStatus = 'loading'; demZoom = null; notifyCard();
    let res = null;
    try { res = await queryElevationsBatch([points[0]]); } catch (e) {}
    if (myReq !== reqId || !active || points.length !== 1) return;
    const r0 = Array.isArray(res) && res[0] ? res[0] : null;
    if (r0 && r0.source === 'dem' && Number.isFinite(r0.elevM)) {
      points[0].elevM = r0.elevM; points[0].demZoom = r0.demZoom || null;
      demZoom = r0.demZoom || null; demStatus = 'dem';
    } else { points[0].elevM = null; demStatus = 'missing'; }
    notifyCard();
    return;
  }
  if (points.length < 2 || samples.length < 2) {
    demStatus = 'idle'; demZoom = null; notifyCard(); return;
  }

  demStatus = 'loading'; demZoom = null; notifyCard();
  let batch = null;
  try { batch = await queryElevationsBatch(samples); } catch (e) {}
  if (myReq !== reqId || !active) return;

  let validCount = 0, minZ = Infinity;
  if (Array.isArray(batch) && batch.length === samples.length) {
    for (let i = 0; i < samples.length; i++) {
      const b = batch[i];
      if (b && b.source === 'dem' && Number.isFinite(b.elevM)) {
        samples[i].elevM = b.elevM; validCount++;
        if (b.demZoom && b.demZoom < minZ) minZ = b.demZoom;
      } else samples[i].elevM = null;
    }
  }
  profile = hm.analyzeElevationProfile(samples);
  toblerMin = hm.estimateToblerMinutes(samples);
  demStatus = profile && profile.hasDem && validCount >= 2 ? 'dem' : 'missing';
  demZoom = Number.isFinite(minZ) ? minZ : null;
  notifyCard();
}

export function openMeasureStandby() {
  resetState(true);
  notifyCard();
  return getMeasureSnapshot();
}

export function addMeasurePoint(p) {
  if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return getMeasureSnapshot();
  const pt = { lat: Number(p.lat), lng: Number(p.lng), elevM: null, demZoom: null };
  const hm = globalThis.HikeMath;
  if (points.length > 0 && hm && typeof hm.haversineApproxM === 'function') {
    const prev = points[points.length - 1];
    if (hm.haversineApproxM(prev.lat, prev.lng, pt.lat, pt.lng) < DUP_MIN_DIST_M) return getMeasureSnapshot();
  }
  active = true;
  points.push(pt);
  const myReq = ++reqId;
  recomputeSync();
  drawMeasureOverlay();
  sampleDemOfflineAsync(myReq);
  return getMeasureSnapshot();
}

export function undoMeasurePoint() {
  if (!active || points.length === 0) return getMeasureSnapshot();
  points.pop();
  const myReq = ++reqId;
  if (areaMode && points.length < 3) areaMode = false;
  recomputeSync();
  drawMeasureOverlay();
  if (points.length > 0) sampleDemOfflineAsync(myReq);
  else { demStatus = 'idle'; demZoom = null; notifyCard(); }
  return getMeasureSnapshot();
}

export function clearMeasurePoints() {
  return active ? openMeasureStandby() : getMeasureSnapshot();
}

export function toggleMeasureAreaMode() {
  if (!active || points.length < 3) return getMeasureSnapshot();
  areaMode = !areaMode;
  const myReq = ++reqId;
  recomputeSync();
  drawMeasureOverlay();
  sampleDemOfflineAsync(myReq);
  return getMeasureSnapshot();
}

export function setMeasureScrubRatio(ratio01) {
  if (!active || ratio01 == null || !samples.length || !globalThis.HikeMath) {
    scrubState = null; clearScrubMarker(); return null;
  }
  const hit = globalThis.HikeMath.interpolateProfileAtRatio(samples, ratio01);
  if (!hit) { scrubState = null; clearScrubMarker(); return null; }
  scrubState = hit;
  updateScrubMarker(hit.lat, hit.lng);
  return hit;
}

export function redrawMeasureOverlay() {
  if (active) drawMeasureOverlay();
}

export function closeMeasureTool() {
  resetState(false);
  if (typeof globalThis.gCloseMeasureCard === 'function') globalThis.gCloseMeasureCard();
}

export function getMeasureSnapshot() {
  return {
    active, areaMode, points: points.slice(), samples: samples.slice(),
    polyline, polygon, profile, toblerMin, demStatus, demZoom, scrub: scrubState
  };
}
