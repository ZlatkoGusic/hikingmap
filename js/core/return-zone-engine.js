// ViaPeak — Return Zone Singleton Engine (owned by app-core.js -> 1 instance in DEV & PROD dist/)
// One-shot worker DEM grid per base + 60s zero-DEM interpolation timer + active route turnaround.
import { coreState } from './state.js';
import { getRecentGpsTrack } from './gps.js';
import { computeReturnZoneWorker, cancelReturnZoneCompute } from './return-zone-worker.js';
import { drawReturnZoneLayer, clearReturnZoneLayer, redrawReturnZoneLayer, fitReturnZoneBounds } from './return-zone-layer.js';

const PREFS_KEY = 'hike_return_zone_prefs_v1';
const TICK_MS = 60000;

let active = false, cardOpen = false, overlayVisible = false, pickingBase = false;
let basePt = null, baseName = 'Početak / Auto';
let paceMode = 'auto', marginMin = 30, useStormCutoff = false, simMode = 'live';
let polarGrid = null, horizonProfile = null, partialDem = false, loading = false;
let computeSeq = 0, minuteTimer = null, lastGpsRefreshAt = 0, lastSnapshot = null;
let uiRenderCb = null, uiCloseCb = null, weatherGetter = null, stashedRoute = null, sessionRoute = null;

(function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (p && ['auto', 'easy', 'std', 'fast'].includes(p.paceMode)) paceMode = p.paceMode;
    if (p && [0, 30, 60].includes(Number(p.marginMin))) marginMin = Number(p.marginMin);
    if (p && typeof p.useStormCutoff === 'boolean') useStormCutoff = p.useStormCutoff;
  } catch (e) {}
})();

function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ paceMode, marginMin, useStormCutoff })); } catch (e) {}
}

function isValidPt(pt) {
  if (!pt || typeof pt !== 'object') return false;
  const lat = Number(pt.lat), lng = Number(pt.lng !== undefined ? pt.lng : pt.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) && !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6);
}

function normPt(pt) {
  return { lat: Number(pt.lat), lng: Number(pt.lng !== undefined ? pt.lng : pt.lon) };
}

function syncHud() {
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function detectActiveRoutePoints() {
  try {
    if (typeof gGetPlannedRouteSnapshot === 'function') {
      const snap = gGetPlannedRouteSnapshot();
      if (snap && snap.active && snap.analysis && Array.isArray(snap.analysis.samples) && snap.analysis.samples.length >= 2) {
        return { kind: 'plan', pts: snap.analysis.samples };
      }
    }
  } catch (e) {}
  try {
    if (typeof rtProfVal !== 'undefined' && rtProfVal === 'car') return null;
    if (typeof navT !== 'undefined' && navT && navT.prof === 'car') return null;
    if (typeof rSegs !== 'undefined' && Array.isArray(rSegs) && rSegs.length > 0) {
      const flat = [];
      for (let i = 0; i < rSegs.length; i++) {
        const sPts = rSegs[i] && rSegs[i].pts;
        if (!Array.isArray(sPts)) continue;
        for (let j = (i > 0 ? 1 : 0); j < sPts.length; j++) if (isValidPt(sPts[j])) flat.push(sPts[j]);
      }
      if (flat.length >= 2) return { kind: 'route-to', pts: flat };
    }
    if (typeof rPts !== 'undefined' && Array.isArray(rPts) && rPts.length >= 2) {
      const valid = rPts.filter(isValidPt);
      if (valid.length >= 2) return { kind: 'route-to', pts: valid };
    }
  } catch (e) {}
  return sessionRoute;
}

function stashRouteSnap(snap) {
  const pts = snap && snap.analysis && Array.isArray(snap.analysis.samples) ? snap.analysis.samples : (snap && Array.isArray(snap.pts) ? snap.pts : null);
  if (pts && pts.length >= 2) stashedRoute = { kind: snap.kind || 'plan', pts: pts.slice(), savedAt: Date.now() };
}
function stashLiveRoute() {
  const prev = sessionRoute; sessionRoute = null;
  const live = detectActiveRoutePoints();
  sessionRoute = prev;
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
  const hm = globalThis.HikeMath;
  if (!active || !basePt || !hm) return null;
  const realNowMs = Date.now();
  const nowMs = simMode === 'tomorrow' && typeof hm.computeTomorrowStartMs === 'function'
    ? hm.computeTomorrowStartMs(realNowMs) : realNowMs;
  const weatherSnapshot = typeof weatherGetter === 'function' ? weatherGetter() : null;
  const cutoff = hm.resolveReturnCutoff({
    lat: basePt.lat, lng: basePt.lng, nowMs, horizonProfile, marginMin, useStormCutoff, weatherSnapshot
  });
  const pace = hm.resolveReturnPace(paceMode, getRecentGpsTrack(realNowMs), { nowMs: realNowMs });
  const hasGps = isValidPt(coreState.me);
  const evalPt = (simMode === 'live' && hasGps) ? normPt(coreState.me) : basePt;
  const pointEval = polarGrid
    ? hm.evaluatePointReturn(polarGrid, evalPt.lat, evalPt.lng, pace.factor, cutoff ? cutoff.budgetMin : 0)
    : { returnMin: 0, returnGradePct: null, distToBaseM: 0, distToEdgeM: 0, inside: true, extrapolated: false };
  const decision = hm.computeDecisionMetrics({
    cutoffMs: cutoff ? cutoff.cutoffMs : null, nowMs, marginMin,
    budgetMin: cutoff ? cutoff.budgetMin : 0, returnMinFromUser: pointEval.returnMin,
    isAfterSunset: Boolean(cutoff && cutoff.isAfterSunset)
  });
  const polygon = polarGrid && cutoff
    ? hm.interpolateReturnPolygon(polarGrid, cutoff.budgetMin, pace.factor, cutoff.twilightBudgetMin) : null;
  const activeRoute = detectActiveRoutePoints();
  const turnaround = activeRoute && cutoff
    ? hm.computeRouteTurnaround(activeRoute.pts, polarGrid, {
        nowMs, cutoffMs: cutoff.cutoffMs, marginMin, budgetMin: cutoff.budgetMin, paceFactor: pace.factor
      }) : null;

  const snap = {
    active, cardOpen, overlayVisible, pickingBase, loading, partialDem, hasGps,
    basePt: { ...basePt }, baseName, paceMode, marginMin, useStormCutoff, simMode,
    cutoff, pace, pointEval, decision, polygon, turnaround
  };
  snap.presentation = hm.buildReturnZonePresentation(snap);
  lastSnapshot = snap;
  if (overlayVisible) {
    drawReturnZoneLayer(snap);
    if (fitAfter && polygon && polygon.bbox) fitReturnZoneBounds(polygon.bbox);
  }
  if (cardOpen && typeof uiRenderCb === 'function') uiRenderCb(snap);
  return snap;
}

async function computeForBase(pt, opts = {}) {
  const hm = globalThis.HikeMath;
  const seq = ++computeSeq;
  basePt = normPt(pt);
  if (typeof opts.baseName === 'string' && opts.baseName.trim()) baseName = opts.baseName.trim();
  else if (!opts.keepBaseName) baseName = 'Početak / Auto';
  loading = true;
  horizonProfile = null;
  partialDem = false;
  polarGrid = hm && typeof hm.computeReturnPolarGrid === 'function'
    ? hm.computeReturnPolarGrid(basePt.lat, basePt.lng, () => NaN) : null;
  recomputeDerived(false);

  const res = await computeReturnZoneWorker(basePt.lat, basePt.lng);
  if (!active || seq !== computeSeq) return;
  loading = false;
  if (res && res.polarGrid) {
    polarGrid = res.polarGrid;
    horizonProfile = res.horizon || null;
    partialDem = Boolean(res.partialDem);
  } else {
    partialDem = true;
  }
  recomputeDerived(opts.fit !== false);
}

function resolveInitialBase(pt) {
  if (isValidPt(pt)) return normPt(pt);
  if (isValidPt(coreState.me)) return normPt(coreState.me);
  if (coreState.map && typeof coreState.map.getCenter === 'function') {
    const c = coreState.map.getCenter();
    if (isValidPt(c)) return normPt(c);
  }
  return { lat: 43.8563, lng: 18.4131 };
}

export function openReturnZone(pt = null, opts = {}) {
  const hm = globalThis.HikeMath;
  sessionRoute = hm && typeof hm.resolveReturnRouteHandoff === 'function'
    ? hm.resolveReturnRouteHandoff(stashedRoute, Date.now(), 60000) : null;
  stashedRoute = null;
  active = true; cardOpen = !opts.overlayOnly; overlayVisible = true; pickingBase = false;
  simMode = opts.simMode === 'tomorrow' ? 'tomorrow' : 'live';
  startTimer();
  computeForBase(resolveInitialBase(pt), { baseName: opts.baseName || '', fit: opts.fit !== false });
  syncHud();
  return lastSnapshot;
}

export function closeReturnZone() {
  if (!active && !cardOpen && !overlayVisible) return;
  computeSeq++;
  cancelReturnZoneCompute();
  stopTimer();
  active = false; cardOpen = false; overlayVisible = false; pickingBase = false; loading = false;
  polarGrid = null; horizonProfile = null; lastSnapshot = null; sessionRoute = null; stashedRoute = null;
  clearReturnZoneLayer();
  if (typeof uiCloseCb === 'function') uiCloseCb();
  syncHud();
}

export function setReturnZoneOverlayOnly(enabled, pt = null, opts = {}) {
  if (!enabled) { closeReturnZone(); return; }
  openReturnZone(pt, { ...opts, overlayOnly: true });
}

export function setReturnZoneBase(pt, name = 'Nova baza') {
  if (!active || !isValidPt(pt)) return;
  pickingBase = false;
  computeForBase(pt, { baseName: name, fit: true });
  syncHud();
}

export function startReturnZonePickBase() {
  if (!active) return;
  pickingBase = true;
  recomputeDerived(false);
  syncHud();
}

export function cancelReturnZonePickBase() {
  if (!pickingBase) return false;
  pickingBase = false;
  recomputeDerived(false);
  syncHud();
  return true;
}

export function confirmReturnZoneBaseAt(pt) {
  if (!pickingBase || !isValidPt(pt)) return false;
  const n = normPt(pt);
  setReturnZoneBase(n, n.lat.toFixed(4) + ', ' + n.lng.toFixed(4));
  return true;
}

export function setReturnZonePace(mode) {
  if (!['auto', 'easy', 'std', 'fast'].includes(mode)) return;
  paceMode = mode;
  savePrefs();
  if (active) recomputeDerived(false);
}

export function setReturnZoneMargin(min) {
  const m = Number(min);
  if (![0, 30, 60].includes(m)) return;
  marginMin = m;
  savePrefs();
  if (active) recomputeDerived(false);
}

export function toggleReturnZoneSim() {
  simMode = simMode === 'tomorrow' ? 'live' : 'tomorrow';
  if (active) recomputeDerived(true);
}

export function toggleReturnZoneStorm() {
  useStormCutoff = !useStormCutoff;
  savePrefs();
  if (active) recomputeDerived(false);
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
  recomputeDerived(false);
}

export function initReturnZoneApi() {
  const api = {
    open: openReturnZone, close: closeReturnZone, setOverlayOnly: setReturnZoneOverlayOnly,
    setBase: setReturnZoneBase, startPickBase: startReturnZonePickBase,
    cancelPickBase: cancelReturnZonePickBase, confirmBaseAt: confirmReturnZoneBaseAt,
    setPace: setReturnZonePace, setMargin: setReturnZoneMargin,
    toggleSim: toggleReturnZoneSim, toggleStorm: toggleReturnZoneStorm,
    fit: fitReturnZone, redraw: redrawReturnZone, onGpsTick: onReturnZoneGpsTick,
    stashRouteSnap, stashLiveRoute, clearStashedRouteSnap,
    isActive: () => active, isCardOpen: () => cardOpen, isPickingBase: () => pickingBase,
    getState: () => lastSnapshot,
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
