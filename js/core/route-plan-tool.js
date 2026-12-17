// ViaPeak — Tactical Hybrid Route Planner Controller (Delta-Only, Per-Segment Abort, 0ms Reverse/Preview, Offline DEM, GPX, nav-on)
import { coreState } from './state.js';
import { dbSet } from './idb.js';
import {
  bindRoutePlanDragCallbacks, syncRoutePlanLayer, updateRoutePlanScrubDot,
  redrawRoutePlanLayer, clearRoutePlanLayer, wasRoutePlanJustDragged, queryRoutePlanSegmentAtPoint
} from './route-plan-layer.js';
import {
  computeHybridRouteSegment, enrichRoutePlanSamplesOfflineDem, buildFinalRouteTrack, triggerRouteGpxDownload
} from './route-plan-router.js';

let active = false, plan = null, analysis = null, projectedMarkers = [];
let scrubRatio = null, scrubPt = null, savedState = false, demGen = 0, nextReqId = 1;
const activeSegCtrls = new Map();

const callG = (name) => { if (typeof globalThis[name] === 'function') globalThis[name](); };
const notifyUi = () => ['gRenderRoutePlanCard', 'gSyncTouchBar', 'gUpdateCross', 'gTickHud'].forEach(callG);
const getAllSavedMarkers = () => (typeof globalThis.gGetAllMarkers === 'function' ? (globalThis.gGetAllMarkers() || []) : (Array.isArray(globalThis.MK) ? globalThis.MK : []));
const findSegIndexByReqId = (reqId) => (plan && Array.isArray(plan.segments) ? plan.segments.findIndex((s) => s && s._reqId === reqId) : -1);

function abortSegReq(reqId) {
  const c = reqId != null ? activeSegCtrls.get(reqId) : null;
  if (!c) return;
  activeSegCtrls.delete(reqId);
  try { c.abort(); } catch (e) {}
}

function abortAllRouting() {
  for (const c of activeSegCtrls.values()) { try { c.abort(); } catch (e) {} }
  activeSegCtrls.clear();
}

function abortStaleSegmentCtrls() {
  if (!plan || !Array.isArray(plan.segments)) { abortAllRouting(); return; }
  const live = new Set(plan.segments.map((s) => s && s._reqId).filter((id) => id != null));
  for (const [reqId, c] of activeSegCtrls.entries()) {
    if (!live.has(reqId)) {
      activeSegCtrls.delete(reqId);
      try { c.abort(); } catch (e) {}
    }
  }
}

function closeCompetingTools() {
  ['gClosePointInfo', 'gCloseBearingCard', 'gCloseMeasureTool', 'gCloseRadiusTool', 'gCloseMarkerTool'].forEach(callG);
  if (Array.isArray(globalThis.rPts)) globalThis.rPts = [];
  if (Array.isArray(globalThis.rSegs)) globalThis.rSegs = [];
  if (Array.isArray(globalThis.rAlts)) globalThis.rAlts = [];
  if (coreState.tools && typeof coreState.tools.clearLayers === 'function') coreState.tools.clearLayers();
}

function touchMutation() {
  savedState = false; scrubRatio = null; scrubPt = null;
  return ++demGen;
}

async function recomputeTerrainAndMarkers(myDemGen) {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return;
  if (plan.waypoints.length < 2 || !plan.segments.length) {
    analysis = null; projectedMarkers = []; scrubRatio = null; scrubPt = null;
    syncRoutePlanLayer(plan, null); notifyUi(); return;
  }
  const flat = hm.flattenRoutePlanPolyline(plan);
  projectedMarkers = hm.projectMarkersOntoRoute(flat.pts, getAllSavedMarkers());
  const enriched = await enrichRoutePlanSamplesOfflineDem(hm.sampleRoutePlanPoints(flat.pts));
  if (!active || myDemGen !== demGen) return;
  analysis = hm.analyzePlannedRoute(enriched, { paceId: plan.paceId });
  scrubPt = scrubRatio != null ? hm.findRouteSampleAtRatio(analysis, scrubRatio, plan.paceId) : null;
  syncRoutePlanLayer(plan, scrubPt); notifyUi();
}

async function resolveDirtySegments(indices) {
  if (!active || !plan || !indices.length) return;
  const list = [...new Set(indices)].filter((i) => i >= 0 && i < plan.segments.length);
  if (!list.length) return;
  const jobs = [], nextSegs = plan.segments.slice();
  for (const idx of list) {
    const a = plan.waypoints[idx], b = plan.waypoints[idx + 1], seg = nextSegs[idx];
    if (!a || !b || !seg) continue;
    abortSegReq(seg._reqId);
    const reqId = nextReqId++;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (ctrl) activeSegCtrls.set(reqId, ctrl);
    nextSegs[idx] = { ...seg, pending: true, _reqId: reqId };
    const isClosingLoop = Boolean(seg.isClosingLoop && idx >= 2);
    jobs.push({ reqId, ctrl, a, b, mode: seg.mode, isClosingLoop, priorSegments: isClosingLoop ? plan.segments.slice(0, idx) : null });
  }
  plan = { ...plan, segments: nextSegs };
  syncRoutePlanLayer(plan, scrubPt); notifyUi();

  await Promise.all(jobs.map(async (job) => {
    try {
      const computed = await computeHybridRouteSegment(job.a, job.b, job.mode, {
        signal: job.ctrl ? job.ctrl.signal : null, isClosingLoop: job.isClosingLoop,
        priorSegments: job.priorSegments, isStale: () => !active || findSegIndexByReqId(job.reqId) < 0
      });
      activeSegCtrls.delete(job.reqId);
      if (!active || !plan || !computed || computed.aborted) return;
      const curIdx = findSegIndexByReqId(job.reqId);
      if (curIdx < 0) return;
      const updated = plan.segments.slice();
      updated[curIdx] = { ...computed, _reqId: null };
      plan = { ...plan, segments: updated };
      syncRoutePlanLayer(plan, scrubPt);
      notifyUi();
      await recomputeTerrainAndMarkers(++demGen);
    } finally {
      activeSegCtrls.delete(job.reqId);
    }
  }));
}

function applyDirtyIndices(dirty, myGen) {
  const trailDirty = dirty.filter((i) => plan.segments[i] && plan.segments[i].mode === 'trail');
  if (trailDirty.length) resolveDirtySegments(trailDirty);
  else recomputeTerrainAndMarkers(myGen);
}

bindRoutePlanDragCallbacks({ isActive: () => active, onMoveEnd: (idx, pt) => { moveRoutePlanPoint(idx, pt); } });

export function openRoutePlan(opts = {}) {
  const hm = globalThis.HikeMath;
  if (!hm) return;
  abortAllRouting(); closeCompetingTools();
  active = true; coreState.mode = 'routeplan'; coreState.pickCb = null;
  plan = hm.createRoutePlanState({ mode: opts.mode || 'trail', paceId: opts.paceId || 'std' });
  analysis = null; projectedMarkers = []; scrubRatio = null; scrubPt = null; savedState = false; demGen++;
  if (opts.startPt) plan = hm.addRoutePlanWaypoint(plan, opts.startPt, { mode: plan.mode, pending: false }).state;
  syncRoutePlanLayer(plan, null); notifyUi();
}

export function openRoutePlanFromPoints(points, opts = {}) {
  const hm = globalThis.HikeMath;
  if (!hm || !Array.isArray(points) || !points.length) { openRoutePlan(opts); return; }
  openRoutePlan({ mode: opts.mode || 'trail', paceId: opts.paceId || 'std' });
  const dirty = [];
  for (let i = 0; i < points.length; i++) {
    const res = hm.addRoutePlanWaypoint(plan, points[i], { mode: plan.mode, pending: plan.mode === 'trail' });
    plan = res.state;
    if (res.segIndex >= 0) dirty.push(res.segIndex);
  }
  const myGen = ++demGen;
  syncRoutePlanLayer(plan, null); notifyUi();
  applyDirtyIndices(dirty, myGen);
}

export function addRoutePlanPoint(pt) {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm || !pt) return false;
  const res = hm.addRoutePlanWaypoint(plan, pt, { mode: plan.mode, pending: plan.mode === 'trail' });
  if (!res.changed) return false;
  plan = res.state;
  const myGen = touchMutation();
  syncRoutePlanLayer(plan, null); notifyUi();
  if (res.segIndex >= 0) applyDirtyIndices([res.segIndex], myGen);
  return true;
}

export function insertRoutePlanPoint(segIdx, pt) {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return false;
  const res = hm.insertRoutePlanWaypoint(plan, segIdx, pt);
  if (!res.changed) return false;
  plan = res.state; abortStaleSegmentCtrls();
  const myGen = touchMutation();
  syncRoutePlanLayer(plan, null); notifyUi();
  applyDirtyIndices(res.dirtySegments, myGen);
  return true;
}

export function moveRoutePlanPoint(idx, pt) {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return false;
  const res = hm.moveRoutePlanWaypoint(plan, idx, pt);
  if (!res.changed) return false;
  plan = res.state; abortStaleSegmentCtrls();
  const myGen = touchMutation();
  syncRoutePlanLayer(plan, null); notifyUi();
  applyDirtyIndices(res.dirtySegments, myGen);
  return true;
}

export function undoRoutePlanPoint() {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return false;
  const res = hm.undoRoutePlanWaypoint(plan);
  if (!res.changed) return false;
  plan = res.state; abortStaleSegmentCtrls();
  const myGen = touchMutation();
  syncRoutePlanLayer(plan, null);
  recomputeTerrainAndMarkers(myGen);
  return true;
}

export function reverseRoutePlan() {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return false;
  abortAllRouting();
  const res = hm.reverseRoutePlanState(plan);
  if (!res.changed) return false;
  plan = res.state;
  const myGen = touchMutation();
  syncRoutePlanLayer(plan, null);
  recomputeTerrainAndMarkers(myGen);
  return true;
}

export function returnRoutePlan() {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return false;
  const res = hm.closeOrReturnRoutePlan(plan);
  if (!res.changed) return false;
  plan = res.state;
  const myGen = touchMutation();
  syncRoutePlanLayer(plan, null); notifyUi();
  applyDirtyIndices(res.segIndex >= 0 ? [res.segIndex] : [], myGen);
  return true;
}

export function clearRoutePlan() {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return;
  abortAllRouting();
  plan = hm.createRoutePlanState({ mode: plan.mode, paceId: plan.paceId });
  analysis = null; projectedMarkers = []; touchMutation();
  syncRoutePlanLayer(plan, null); notifyUi();
}

export function setRoutePlanMode(mode, applyLast = true) {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return;
  const lastIdx = applyLast && plan.segments.length > 0 ? plan.segments.length - 1 : -1;
  const res = hm.setRoutePlanSegmentMode(plan, mode, lastIdx >= 0 ? lastIdx : null);
  plan = res.state; abortStaleSegmentCtrls();
  if (res.dirtySegments && res.dirtySegments.length) {
    const myGen = touchMutation();
    syncRoutePlanLayer(plan, null); notifyUi();
    applyDirtyIndices(res.dirtySegments, myGen);
    return;
  }
  notifyUi();
}

export function cycleRoutePlanPace() {
  const hm = globalThis.HikeMath;
  if (!active || !plan || !hm) return;
  const order = ['std', 'fast', 'easy'];
  const next = order[(order.indexOf(plan.paceId) + 1) % order.length];
  plan = { ...plan, paceId: next };
  if (analysis) {
    analysis = { ...analysis, paceId: next, etaMs: analysis.pacesMs[next] || 0 };
    if (scrubRatio != null) scrubPt = hm.findRouteSampleAtRatio(analysis, scrubRatio, next);
  }
  notifyUi();
}

export function setRoutePlanScrubRatio(ratio) {
  const hm = globalThis.HikeMath;
  if (!active || !analysis || !hm) return null;
  if (ratio == null || !Number.isFinite(Number(ratio))) {
    scrubRatio = null; scrubPt = null; updateRoutePlanScrubDot(null); return null;
  }
  scrubRatio = Math.max(0, Math.min(1, Number(ratio)));
  scrubPt = hm.findRouteSampleAtRatio(analysis, scrubRatio, plan ? plan.paceId : 'std');
  updateRoutePlanScrubDot(scrubPt);
  return scrubPt;
}

export async function savePlannedRoute() {
  const track = buildFinalRouteTrack(plan, analysis, projectedMarkers);
  if (!track) return null;
  try {
    await dbSet('tracks', track.id, track);
    if (typeof globalThis.trackCache === 'object' && globalThis.trackCache) globalThis.trackCache[track.id] = track;
    savedState = 'saved'; notifyUi(); return track;
  } catch (e) { return null; }
}

export function exportPlannedRouteGpx() {
  const track = buildFinalRouteTrack(plan, analysis, projectedMarkers);
  return track ? triggerRouteGpxDownload(track, plan.waypoints, projectedMarkers) : false;
}

export function startPlannedRouteNav() {
  const track = buildFinalRouteTrack(plan, analysis, projectedMarkers);
  if (!track) return false;
  closeRoutePlanTool();
  if (typeof globalThis.navFollow === 'function') globalThis.navFollow(track);
  return true;
}

export function handleRoutePlanMapClick(e) {
  if (!active || !plan || !e || !e.latlng) return false;
  if (wasRoutePlanJustDragged()) return true;
  if (e.containerPoint && typeof globalThis.gQueryMarkerAtPoint === 'function') {
    const mk = globalThis.gQueryMarkerAtPoint(e.containerPoint);
    if (mk) {
      const eleVal = mk.eleM != null ? mk.eleM : (mk.ele != null ? mk.ele : null);
      return addRoutePlanPoint({ lat: mk.lat, lng: mk.lng !== undefined ? mk.lng : mk.lon, eleM: eleVal, label: mk.name || '', markerId: mk.id || null });
    }
  }
  if (e.containerPoint && plan.segments.length > 0) {
    const segIdx = queryRoutePlanSegmentAtPoint(e.containerPoint, plan);
    if (segIdx >= 0) return insertRoutePlanPoint(segIdx, { lat: e.latlng.lat, lng: e.latlng.lng });
  }
  return addRoutePlanPoint({ lat: e.latlng.lat, lng: e.latlng.lng });
}

export function closeRoutePlanTool() {
  const wasActive = active || coreState.mode === 'routeplan';
  active = false; demGen++; abortAllRouting();
  plan = null; analysis = null; projectedMarkers = []; scrubRatio = null; scrubPt = null; savedState = false;
  if (wasActive) clearRoutePlanLayer();
  if (coreState.mode === 'routeplan') coreState.mode = null;
  callG('gCloseRoutePlanCard');
  if (wasActive) ['gSyncTouchBar', 'gUpdateCross', 'gTickHud'].forEach(callG);
}

export function isRoutePlanToolActive() { return active; }
export function redrawRoutePlanOverlay() { if (active) redrawRoutePlanLayer(); }

export function getPlannedRouteSnapshot() {
  if (!active || !plan) return { active: false };
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const hasBusy = plan.segments.some((s) => s.fallback && s.fallbackReason === 'busy');
  const hasNoRoute = plan.segments.some((s) => s.fallback && s.fallbackReason !== 'busy' && s.fallbackReason !== 'offline');
  const hasOffFb = plan.segments.some((s) => s.fallback && s.fallbackReason === 'offline');
  const fallbackReason = hasOffFb || (isOffline && plan.mode === 'trail') ? 'offline' : (hasBusy ? 'busy' : (hasNoRoute ? 'no_route' : null));
  const loopSameWay = plan.segments.some((s) => s.loopSameWay);
  const hm = globalThis.HikeMath;
  return {
    active: true, waypoints: plan.waypoints, segments: plan.segments, mode: plan.mode, paceId: plan.paceId,
    analysis, projectedMarkers, scrubRatio, scrubPt, routing: activeSegCtrls.size > 0, isOffline, loopSameWay,
    fallbackReason, offlineFallback: Boolean(fallbackReason), savedState,
    autoName: hm ? hm.buildRoutePlanAutoName(plan.waypoints, projectedMarkers, analysis) : 'Planirana ruta'
  };
}
