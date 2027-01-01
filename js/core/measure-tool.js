// ViaPeak — Alat #3: Measure Distance & Polygon Area Tool Controller (Level 1: dem-query.js + measure-overlay.js)
// Strictly cacheOnly offline DEM sampling (0 network calls, mainDemGetImageData = 0), 3-theme Swiss overlay, 0 inline styles.

import { queryElevationsBatch } from './dem-query.js';
import {
  clearMeasureOverlay,
  clearMeasureScrubMarker,
  drawMeasureOverlay,
  updateMeasureScrubMarker
} from './measure-overlay.js';

const DUP_MIN_DIST_M = 1;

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

function renderOverlay() {
  drawMeasureOverlay({ active, points, areaMode, polyline, polygon, scrubState });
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
  clearMeasureScrubMarker();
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
  renderOverlay();
  sampleDemOfflineAsync(myReq);
  return getMeasureSnapshot();
}

export function undoMeasurePoint() {
  if (!active || points.length === 0) return getMeasureSnapshot();
  points.pop();
  const myReq = ++reqId;
  if (areaMode && points.length < 3) areaMode = false;
  recomputeSync();
  renderOverlay();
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
  renderOverlay();
  sampleDemOfflineAsync(myReq);
  return getMeasureSnapshot();
}

export function setMeasureScrubRatio(ratio01) {
  if (!active || ratio01 == null || !samples.length || !globalThis.HikeMath) {
    scrubState = null; clearMeasureScrubMarker(); return null;
  }
  const hit = globalThis.HikeMath.interpolateProfileAtRatio(samples, ratio01);
  if (!hit) { scrubState = null; clearMeasureScrubMarker(); return null; }
  scrubState = hit;
  updateMeasureScrubMarker(hit.lat, hit.lng);
  return hit;
}

export function redrawMeasureOverlay() {
  if (active) renderOverlay();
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
