// ViaPeak — Return Zone Singleton Engine (owned by app-core.js -> 1 instance in DEV & PROD dist/)
// One-shot worker 2D Dijkstra costGrid + dual horizon + 60s zero-DEM Marching Squares timer + overlay-only sync.
import { coreState } from './state.js';
import { computeReturnZoneWorker, cancelReturnZoneCompute } from './return-zone-worker.js';
import { drawReturnZoneLayer, clearReturnZoneLayer, redrawReturnZoneLayer, fitReturnZoneBounds } from './return-zone-layer.js';
import {
  loadReturnZonePrefs, saveReturnZonePrefs, isValidRzPt, normRzPt, resolveInitialRzBase,
  extractRoutePointsFromSnap, detectLiveRoutePoints, hasBaseMovedBeyond, buildOverlaySummary, createOverlayBus
} from './return-zone-route-sync.js';
import { evaluateReturnZoneSnapshot, shouldRefreshUserHorizon, resolveReturnZoneGridRequest, needsWiderReturnGrid } from './return-zone-eval.js';

const TICK_MS = 60000, BASE_SHIFT_RECALC_M = 50;
const initPrefs = loadReturnZonePrefs();
let active = false, cardOpen = false, overlayVisible = false, pickingBase = false;
let basePt = null, baseName = 'Početak / Auto';
let paceMode = initPrefs.paceMode, marginMin = initPrefs.marginMin, useStormCutoff = initPrefs.useStormCutoff, simMode = 'live';
let costGrid = null, horizonBase = null, horizonUser = null, horizonUserPt = null;
let partialDem = false, loading = false;
let computeSeq = 0, minuteTimer = null, lastGpsRefreshAt = 0, lastSnapshot = null;
let uiRenderCb = null, uiCloseCb = null, weatherGetter = null;
let stashedRoute = null, sessionRoute = null, overlaySource = null, overlayRoute = null;
const overlayBus = createOverlayBus();

const savePrefs = () => saveReturnZonePrefs({ paceMode, marginMin, useStormCutoff });
function syncHud() { if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }

export function getReturnZoneOverlaySummary() {
  return buildOverlaySummary(lastSnapshot, overlaySource);
}

function emitOverlaySummary() { overlayBus.emit(getReturnZoneOverlaySummary()); }

function stashRouteSnap(snap) {
  const ext = extractRoutePointsFromSnap(snap, snap && snap.kind ? snap.kind : 'plan');
  if (ext) stashedRoute = { kind: ext.kind, pts: ext.pts.slice(), savedAt: Date.now() };
}
function stashLiveRoute() {
  const live = detectLiveRoutePoints(null);
  if (live) stashedRoute = { kind: live.kind, pts: live.pts.slice(), savedAt: Date.now() };
}
function clearStashedRouteSnap() { stashedRoute = null; }
function stopTimer() { if (minuteTimer !== null) { clearInterval(minuteTimer); minuteTimer = null; } }
function startTimer() {
  stopTimer();
  minuteTimer = setInterval(() => {
    if (!active || !basePt) { stopTimer(); return; }
    if (simMode === 'live') recomputeDerived(false);
  }, TICK_MS);
}

function recomputeDerived(fitAfter = false) {
  const snap = evaluateReturnZoneSnapshot({
    active, cardOpen, overlayVisible, pickingBase, loading, partialDem,
    overlaySource, overlayRoute, sessionRoute, basePt, baseName,
    paceMode, marginMin, useStormCutoff, simMode,
    costGrid, horizonBase, horizonUser, weatherGetter
  });
  if (!snap) return null;
  lastSnapshot = snap;
  if (overlayVisible) {
    drawReturnZoneLayer(snap);
    if (fitAfter && snap.polygon && snap.polygon.bbox) fitReturnZoneBounds(snap.polygon.bbox);
  }
  if (cardOpen && typeof uiRenderCb === 'function') uiRenderCb(snap);
  emitOverlaySummary();
  return snap;
}

async function computeForBase(pt, opts = {}) {
  const hm = globalThis.HikeMath;
  const seq = ++computeSeq;
  basePt = normRzPt(pt);
  if (typeof opts.baseName === 'string' && opts.baseName.trim()) baseName = opts.baseName.trim();
  else if (!opts.keepBaseName) baseName = 'Početak / Auto';

  const curUserPt = (simMode === 'live' && isValidRzPt(coreState.me)) ? normRzPt(coreState.me) : null;
  const gridReq = resolveReturnZoneGridRequest({ basePt, simMode, marginMin, useStormCutoff, paceMode, weatherGetter });
  if (!opts.keepGridWhileRefreshing) {
    loading = true; horizonBase = null; horizonUser = null; horizonUserPt = null; partialDem = false;
    costGrid = hm && typeof hm.computeReturnCostGrid === 'function'
      ? hm.computeReturnCostGrid(basePt.lat, basePt.lng, () => NaN, { size: gridReq.gridSize, cellM: gridReq.cellM })
      : null;
    recomputeDerived(false);
  }
  const res = await computeReturnZoneWorker(basePt.lat, basePt.lng, { userPt: curUserPt, ...gridReq });
  if (!active || seq !== computeSeq) return;
  loading = false;
  if (res && res.costGrid) {
    costGrid = res.costGrid;
    horizonBase = res.horizonBase || null;
    horizonUser = res.horizonUser || null;
    horizonUserPt = curUserPt ? { ...curUserPt } : null;
    partialDem = Boolean(res.partialDem);
  } else {
    partialDem = true;
  }
  recomputeDerived(opts.fit !== false);
}

function resetEngineState(clearStashed) {
  computeSeq++;
  cancelReturnZoneCompute();
  stopTimer();
  active = false; cardOpen = false; overlayVisible = false; pickingBase = false; loading = false;
  costGrid = null; horizonBase = null; horizonUser = null; horizonUserPt = null; lastSnapshot = null;
  sessionRoute = null; overlaySource = null; overlayRoute = null;
  if (clearStashed) stashedRoute = null;
  clearReturnZoneLayer();
}

export function openReturnZone(pt = null, opts = {}) {
  const hm = globalThis.HikeMath;
  sessionRoute = hm && typeof hm.resolveReturnRouteHandoff === 'function'
    ? hm.resolveReturnRouteHandoff(stashedRoute, Date.now(), 60000) : null;
  stashedRoute = null; overlaySource = null; overlayRoute = null;
  active = true; cardOpen = !opts.overlayOnly; overlayVisible = true; pickingBase = false;
  simMode = opts.simMode === 'tomorrow' ? 'tomorrow' : 'live';
  startTimer();
  computeForBase(resolveInitialRzBase(pt), { baseName: opts.baseName || '', fit: opts.fit !== false });
  syncHud();
  return lastSnapshot;
}

export function closeReturnZone() {
  if (!active && !cardOpen && !overlayVisible && !overlaySource) return;
  resetEngineState(true);
  if (typeof uiCloseCb === 'function') uiCloseCb();
  emitOverlaySummary(); syncHud();
}

export function stopReturnZoneOverlayOnly(source = null) {
  if (cardOpen) return false;
  if (source && overlaySource && overlaySource !== source) return false;
  if (!active && !overlayVisible && !overlaySource) return false;
  resetEngineState(false);
  emitOverlaySummary(); syncHud();
  return true;
}

export function setReturnZoneOverlayOnly(enabled, optsOrPt = null, extraOpts = {}) {
  const isCfg = Boolean(optsOrPt && typeof optsOrPt === 'object' && ('source' in optsOrPt || 'routeSnap' in optsOrPt));
  const opts = isCfg ? optsOrPt : (extraOpts || {});
  const source = opts.source || 'overlay';
  if (!enabled) return isCfg ? stopReturnZoneOverlayOnly(opts.source || null) : closeReturnZone();
  const ext = opts.routeSnap ? extractRoutePointsFromSnap(opts.routeSnap, source) : null;
  if (isCfg && !ext) { stopReturnZoneOverlayOnly(source); return getReturnZoneOverlaySummary(); }
  const targetBase = ext ? ext.pts[0] : resolveInitialRzBase(isCfg ? null : optsOrPt);
  const reuseGrid = Boolean(active && costGrid && !loading && basePt && !hasBaseMovedBeyond(basePt, targetBase, BASE_SHIFT_RECALC_M));
  overlaySource = source;
  overlayRoute = ext ? { kind: ext.kind, pts: ext.pts } : null;
  sessionRoute = overlayRoute;
  active = true; cardOpen = false; overlayVisible = true; pickingBase = false; simMode = 'live';
  startTimer();
  if (reuseGrid) recomputeDerived(false);
  else computeForBase(targetBase, { baseName: opts.baseName || 'Početak rute', fit: false });
  syncHud();
  return getReturnZoneOverlaySummary();
}

export function syncReturnZoneOverlayRoute(source, routeSnap) {
  if (!active || !overlayVisible || cardOpen || overlaySource !== source) return null;
  const ext = extractRoutePointsFromSnap(routeSnap, source);
  if (!ext) { stopReturnZoneOverlayOnly(source); return null; }
  overlayRoute = { kind: ext.kind, pts: ext.pts };
  sessionRoute = overlayRoute;
  if (hasBaseMovedBeyond(basePt, ext.pts[0], BASE_SHIFT_RECALC_M)) {
    computeForBase(ext.pts[0], { baseName: 'Početak rute', fit: false });
  } else {
    recomputeDerived(false);
  }
  return getReturnZoneOverlaySummary();
}

export function promoteReturnZoneOverlayToCard() {
  if (!active || !basePt) return false;
  sessionRoute = overlayRoute || detectLiveRoutePoints(sessionRoute);
  overlaySource = null; overlayRoute = null; stashedRoute = null;
  active = true; cardOpen = true; overlayVisible = true; pickingBase = false;
  if (coreState.mode === 'route' || coreState.mode === 'routeplan' || coreState.mode === 'route-plan') {
    coreState.mode = null;
  }
  recomputeDerived(false);
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  syncHud();
  return true;
}

export function setReturnZoneBase(pt, name = 'Nova baza') {
  if (!active || !isValidRzPt(pt)) return;
  pickingBase = false;
  computeForBase(pt, { baseName: name, fit: true });
  syncHud();
}

export function startReturnZonePickBase() {
  if (!active) return;
  pickingBase = true; recomputeDerived(false); syncHud();
}

export function cancelReturnZonePickBase() {
  if (!pickingBase) return false;
  pickingBase = false; recomputeDerived(false); syncHud();
  return true;
}

export function confirmReturnZoneBaseAt(pt) {
  if (!pickingBase || !isValidRzPt(pt)) return false;
  const n = normRzPt(pt);
  setReturnZoneBase(n, n.lat.toFixed(4) + ', ' + n.lng.toFixed(4));
  return true;
}

function recomputeOrGrow(fit) {
  if (!active) return;
  if (basePt && !loading && needsWiderReturnGrid(costGrid, resolveReturnZoneGridRequest({ basePt, simMode, marginMin, useStormCutoff, paceMode, weatherGetter }))) {
    computeForBase(basePt, { keepBaseName: true, keepGridWhileRefreshing: true, fit });
  } else { recomputeDerived(fit); }
}

export function setReturnZonePace(mode) {
  if (!['auto', 'easy', 'std', 'fast'].includes(mode)) return;
  paceMode = mode; savePrefs(); recomputeOrGrow(false);
}
export function setReturnZoneMargin(min) {
  const m = Number(min);
  if (![0, 30, 60].includes(m)) return;
  marginMin = m; savePrefs(); recomputeOrGrow(false);
}
export function toggleReturnZoneSim() {
  simMode = simMode === 'tomorrow' ? 'live' : 'tomorrow'; recomputeOrGrow(true);
}
export function toggleReturnZoneStorm() {
  useStormCutoff = !useStormCutoff; savePrefs(); recomputeOrGrow(false);
}

export function fitReturnZone() {
  if (lastSnapshot && lastSnapshot.polygon && lastSnapshot.polygon.bbox) fitReturnZoneBounds(lastSnapshot.polygon.bbox);
}

export function redrawReturnZone() {
  if (active && overlayVisible) redrawReturnZoneLayer();
}

export function onReturnZoneGpsTick() {
  if (!active || simMode !== 'live') return;
  const now = Date.now();
  if (now - lastGpsRefreshAt < 10000) return;
  lastGpsRefreshAt = now;
  const curUser = isValidRzPt(coreState.me) ? normRzPt(coreState.me) : null;
  if (!loading && curUser && shouldRefreshUserHorizon(horizonUserPt, curUser, basePt)) {
    computeForBase(basePt, { keepBaseName: true, keepGridWhileRefreshing: true, fit: false });
    return;
  }
  recomputeDerived(false);
}

export function transferReturnZoneOverlaySource(fromSource, nextSource, routeSnap = null) {
  if (!active || !overlayVisible || cardOpen) return false;
  if (fromSource && overlaySource && overlaySource !== fromSource) return false;
  overlaySource = nextSource || 'nav';
  if (routeSnap) {
    const ext = extractRoutePointsFromSnap(routeSnap, overlaySource);
    if (ext) { overlayRoute = { kind: ext.kind, pts: ext.pts }; sessionRoute = overlayRoute; }
  }
  recomputeDerived(false);
  return true;
}

export function initReturnZoneApi() {
  const api = {
    open: openReturnZone, close: closeReturnZone,
    setOverlayOnly: setReturnZoneOverlayOnly,
    startOverlayOnly: (optsOrPt, extraOpts) => setReturnZoneOverlayOnly(true, optsOrPt, extraOpts),
    syncOverlayRoute: syncReturnZoneOverlayRoute,
    transferOverlaySource: transferReturnZoneOverlaySource,
    stopOverlayOnly: stopReturnZoneOverlayOnly, promoteOverlayToCard: promoteReturnZoneOverlayToCard,
    getOverlaySummary: getReturnZoneOverlaySummary, subscribeOverlay: overlayBus.subscribe,
    setBase: setReturnZoneBase, startPickBase: startReturnZonePickBase,
    cancelPickBase: cancelReturnZonePickBase, confirmBaseAt: confirmReturnZoneBaseAt,
    setPace: setReturnZonePace, setMargin: setReturnZoneMargin,
    toggleSim: toggleReturnZoneSim, toggleStorm: toggleReturnZoneStorm,
    fit: fitReturnZone, redraw: redrawReturnZone, onGpsTick: onReturnZoneGpsTick,
    stashRouteSnap, stashLiveRoute, clearStashedRouteSnap,
    isActive: () => active,
    isOverlayActive: () => Boolean(active && overlayVisible && !cardOpen),
    isNavOverlay: () => Boolean(active && overlayVisible && !cardOpen && overlaySource === 'nav'),
    isCardOpen: () => cardOpen, isPickingBase: () => pickingBase,
    getState: () => lastSnapshot,
    getWeatherSnapshot: () => (typeof weatherGetter === 'function' ? weatherGetter() : null),
    bindUi: (cbs = {}) => {
      if (typeof cbs.renderCard === 'function') uiRenderCb = cbs.renderCard;
      if (typeof cbs.closeCard === 'function') uiCloseCb = cbs.closeCard;
      if (typeof cbs.handleBack === 'function') api.handleBack = cbs.handleBack;
    },
    bindWeatherGetter: (fn) => { if (typeof fn === 'function') weatherGetter = fn; },
    handleBack: () => false
  };
  coreState.returnZoneApi = api;
  return api;
}
