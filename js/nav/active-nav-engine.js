// ViaPeak — Unified Active Navigation Controller (Ruta A->B, Saved/GPX Routes & Direct Go-To)
import { coreState } from '../core/state.js';
import { navState } from './state.js';
import { playTurnBeep } from './audio.js';
import { setMapRot, updRotLabel, gSyncSmartLocBtn } from './compass-heading.js';
import { syncActiveNavLayers, clearActiveNavLayers, redrawActiveNavLayers } from './active-nav-layer.js';
import {
  getActiveNavSunsetMs,
  computeActiveNavArrowDeg,
  sampleOfflineRouteElevations,
  sampleOfflinePointElevation
} from './active-nav-helpers.js';

const OFFTRACK_ALARM_COOLDOWN_MS = 45000;
const STALE_GPS_MS = 30000;
const STALE_POLL_MS = 2500;

let uiHooks = { renderCard: null, updateCard: null, closeCard: null, handleBack: null };
let onExternalStop = null;
let stopping = false;
let staleTimer = null;
let panListenerBound = false;

export function registerNavStopHandler(fn) {
  onExternalStop = typeof fn === 'function' ? fn : null;
}

const st = {
  active: false, suspended: false, mode: 'route', name: '', profile: 'trail',
  route: null, startPt: null, targetPt: null, targetAltM: null, kin: null,
  hasFix: false, gpsStaleSec: 0, followCam: true, offTrackMuted: false,
  lastAlarmAt: 0, arrivedBeeped: false, arrowDeg: 0, revSeq: 0, demToken: 0
};

function bindFreePanDetector() {
  if (panListenerBound || !coreState.map) return;
  panListenerBound = true;
  const disengageFollow = () => {
    if (!st.active || !st.followCam) return;
    st.followCam = false;
    coreState.locLock = false;
    coreState.follow = false;
    emitUpdate(false);
  };
  coreState.map.on('dragstart', disengageFollow);
  coreState.map.on('zoomstart', (e) => { if (e && e.originalEvent) disengageFollow(); });
}

function buildSnapshot() {
  const refPt = (st.kin && st.kin.pos) || coreState.me || st.targetPt || (st.route && st.route.pts[0]) || null;
  return {
    active: st.active, suspended: st.suspended, mode: st.mode, name: st.name, profile: st.profile,
    route: st.route, startPt: st.startPt, targetPt: st.targetPt, targetAltM: st.targetAltM,
    kin: st.kin, hasFix: st.hasFix, gpsStaleSec: st.gpsStaleSec, followCam: st.followCam,
    mapRot: Boolean(coreState.mapRot), offTrackMuted: st.offTrackMuted,
    arrowDeg: st.arrowDeg, sunsetMs: (st.kin && st.kin.sunsetMs) || getActiveNavSunsetMs(refPt), revSeq: st.revSeq
  };
}

function emitRender(opts = null) {
  if (st.active && !st.suspended && typeof uiHooks.renderCard === 'function') uiHooks.renderCard(buildSnapshot(), '', opts);
}

function emitUpdate(structural = false) {
  if (!st.active || st.suspended) return;
  const snap = buildSnapshot();
  if (structural && typeof uiHooks.renderCard === 'function') uiHooks.renderCard(snap);
  else if (typeof uiHooks.updateCard === 'function') uiHooks.updateCard(snap);
}

function stopStaleTimer() {
  if (staleTimer) { clearInterval(staleTimer); staleTimer = null; }
}

function startStaleTimer() {
  stopStaleTimer();
  staleTimer = setInterval(() => {
    if (!st.active) { stopStaleTimer(); return; }
    const lastAt = coreState.lastGpsAt || 0;
    const ageMs = lastAt > 0 ? Date.now() - lastAt : 0;
    const nextStale = st.hasFix && ageMs > STALE_GPS_MS ? Math.floor(ageMs / 1000) : 0;
    if (nextStale !== st.gpsStaleSec) { st.gpsStaleSec = nextStale; emitUpdate(false); }
  }, STALE_POLL_MS);
}

function enterSessionCommon() {
  bindFreePanDetector();
  st.active = true; st.suspended = false; st.kin = null; st.hasFix = false; st.gpsStaleSec = 0;
  st.followCam = true; st.offTrackMuted = false; st.lastAlarmAt = 0; st.arrivedBeeped = false; st.revSeq++;
  coreState.locLock = true;
  coreState.follow = true;
  if (typeof document !== 'undefined' && document.body) document.body.classList.add('nav-on', 'anav-vp-on');
  if (typeof globalThis.startGPS === 'function') globalThis.startGPS();
  if (typeof globalThis.syncWakeLock === 'function') globalThis.syncWakeLock();
  startStaleTimer();
}

export function startActiveNavRoute(opts = {}) {
  const hm = globalThis.HikeMath;
  const pts = Array.isArray(opts.pts) ? opts.pts : [];
  if (!hm || typeof hm.prepareNavRoute !== 'function' || pts.length < 2) return false;
  const tok = ++st.demToken;
  st.mode = 'route';
  st.name = String(opts.name || 'Aktivna ruta');
  st.profile = opts.profile || 'trail';
  st.route = hm.prepareNavRoute(pts, opts.elevations || null, st.profile, opts.plannedDurSec || null);
  st.startPt = st.route.pts[0] || null;
  st.targetPt = st.route.pts[st.route.pts.length - 1] || null;
  st.targetAltM = null;
  enterSessionCommon();

  if (!st.route.hasElev) {
    sampleOfflineRouteElevations(st.route.pts).then((filled) => {
      if (!filled || !st.active || st.mode !== 'route' || tok !== st.demToken || !st.route) return;
      st.route = hm.prepareNavRoute(st.route.pts, filled, st.profile, st.route.plannedDurSec);
      if (st.hasFix && coreState.me) onGpsTick(true);
      else emitRender();
    }).catch(() => {});
  }
  if (coreState.me) onGpsTick(true, true);
  else { st.arrowDeg = computeActiveNavArrowDeg(st); syncActiveNavLayers(buildSnapshot(), true); emitRender({ collapse: true }); }
  if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
  if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
  return true;
}

export function startActiveNavGoTo(opts = {}) {
  const lat = Number(opts.lat), lng = Number(opts.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const tok = ++st.demToken;
  st.mode = 'goto';
  st.name = String(opts.name || 'Ciljna tačka');
  st.profile = 'trail';
  st.route = null;
  st.targetPt = { lat, lng };
  st.targetAltM = Number.isFinite(opts.targetAltM) ? opts.targetAltM : null;
  st.startPt = coreState.me ? { lat: coreState.me.lat, lng: coreState.me.lng } : null;
  enterSessionCommon();

  if (st.targetAltM === null) {
    sampleOfflinePointElevation(st.targetPt).then((elevM) => {
      if (elevM === null || !st.active || st.mode !== 'goto' || tok !== st.demToken) return;
      st.targetAltM = elevM;
      emitUpdate(false);
    }).catch(() => {});
  }
  if (coreState.me) onGpsTick(true, true);
  else { st.arrowDeg = computeActiveNavArrowDeg(st); syncActiveNavLayers(buildSnapshot(), true); emitRender({ collapse: true }); }
  if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
  if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
  return true;
}

export function onGpsTick(forceRender = false, collapseCard = false) {
  if (!st.active || !coreState.me) return;
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.updateNavKinematics !== 'function') return;
  if (st.followCam && !coreState.locLock) { st.followCam = false; coreState.follow = false; }

  const now = Date.now();
  const sampleTs = coreState.lastGpsAt || now;
  const wasFix = st.hasFix;
  st.hasFix = true;
  st.gpsStaleSec = (now - sampleTs > STALE_GPS_MS) ? Math.floor((now - sampleTs) / 1000) : 0;

  if (st.mode === 'goto' && !st.startPt) st.startPt = { lat: coreState.me.lat, lng: coreState.me.lng };
  const sample = {
    lat: coreState.me.lat, lng: coreState.me.lng, ts: sampleTs,
    accuracyM: Number.isFinite(navState.meAcc) ? navState.meAcc : 10,
    altM: Number.isFinite(navState.meAlt) ? navState.meAlt : null
  };
  const navTarget = st.mode === 'route'
    ? { mode: 'route', route: st.route, profile: st.profile }
    : { mode: 'goto', startPt: st.startPt, targetPt: st.targetPt, targetAltM: st.targetAltM, profile: 'trail' };

  const prevOff = Boolean(st.kin && st.kin.offTrackState && st.kin.offTrackState.offTrack);
  const nextKin = hm.updateNavKinematics(st.kin, sample, navTarget, now, getActiveNavSunsetMs(coreState.me));
  st.kin = nextKin;

  const nowOff = Boolean(nextKin.offTrackState && nextKin.offTrackState.offTrack);
  if (!nowOff && prevOff) st.offTrackMuted = false;
  if (nowOff && !st.offTrackMuted && (now - st.lastAlarmAt >= OFFTRACK_ALARM_COOLDOWN_MS || !prevOff)) {
    st.lastAlarmAt = now;
    playTurnBeep('off');
  }
  if (nextKin.arrived && !st.arrivedBeeped) { st.arrivedBeeped = true; playTurnBeep('done'); }

  st.arrowDeg = computeActiveNavArrowDeg(st);
  if (st.followCam && coreState.map && typeof coreState.map.panTo === 'function') {
    coreState.map.panTo(coreState.me, { animate: true, duration: 0.35 });
  }
  syncActiveNavLayers(buildSnapshot(), forceRender || !wasFix || prevOff !== nowOff);
  if (forceRender || !wasFix) emitRender(collapseCard ? { collapse: true } : null);
  else emitUpdate(false);
}

export function onHeadingTick() {
  if (!st.active || st.suspended) return;
  st.arrowDeg = computeActiveNavArrowDeg(st);
  if (typeof uiHooks.updateCard === 'function') uiHooks.updateCard(buildSnapshot(), true);
}

export function reverseActiveNavDirection() {
  const hm = globalThis.HikeMath;
  if (!st.active || st.mode !== 'route' || !st.route || !hm || typeof hm.reverseNavRoute !== 'function') return;
  const res = hm.reverseNavRoute(st.route, st.kin ? st.kin.progressM : null);
  if (!res || !res.route) return;
  st.route = res.route;
  st.startPt = st.route.pts[0] || null;
  st.targetPt = st.route.pts[st.route.pts.length - 1] || null;
  st.kin = st.kin ? { ...st.kin, samples: [], lastSample: null, progressM: res.prevProgressM, offTrackState: null, arrived: false } : null;
  st.arrivedBeeped = false;
  st.revSeq++;
  if (coreState.me) onGpsTick(true);
  else { syncActiveNavLayers(buildSnapshot(), true); emitRender(); }
}

export function recenterActiveNav() {
  if (!st.active) return;
  st.followCam = true; coreState.locLock = true; coreState.follow = true;
  const focus = coreState.me || st.startPt || st.targetPt;
  if (focus && coreState.map && typeof coreState.map.setView === 'function') {
    coreState.map.setView(focus, Math.max(coreState.map.getZoom(), 15), { animate: true });
  }
  emitUpdate(false);
}

export function toggleActiveNavOrientation() {
  if (!st.active) return;
  setMapRot(!coreState.mapRot);
  updRotLabel();
  gSyncSmartLocBtn();
  emitUpdate(false);
}

export function toggleOffTrackMute() {
  if (!st.active) return;
  st.offTrackMuted = !st.offTrackMuted;
  emitUpdate(false);
}

export function suspendActiveNavCard() { if (st.active) st.suspended = true; }
export function restoreActiveNavCard(opts = null) { if (st.active) { st.suspended = false; emitRender(opts); } }

export function stopActiveNav(opts = null) {
  if (stopping || !st.active) return;
  stopping = true;
  try {
    st.active = false; st.suspended = false; st.route = null; st.kin = null; st.demToken++;
    stopStaleTimer();
    clearActiveNavLayers();
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('nav-on', 'nav-car', 'anav-vp-on');
    }
    if (typeof uiHooks.closeCard === 'function') uiHooks.closeCard();
    if (!(opts && opts.fromSession) && typeof onExternalStop === 'function') onExternalStop();
  } finally {
    stopping = false;
  }
}

export function initActiveNavApi() {
  coreState.activeNavApi = {
    isActive: () => st.active, isSuspended: () => st.suspended, getSnapshot: buildSnapshot,
    startRoute: startActiveNavRoute, startGoTo: startActiveNavGoTo, onGpsTick, onHeadingTick,
    reverseDirection: reverseActiveNavDirection, recenter: recenterActiveNav,
    toggleOrientation: toggleActiveNavOrientation, toggleOffTrackMute,
    suspendCard: suspendActiveNavCard, restoreCard: restoreActiveNavCard,
    stop: stopActiveNav, redrawLayers: redrawActiveNavLayers,
    handleBack: (fromMapTap = false) => (st.active && !st.suspended && typeof uiHooks.handleBack === 'function' ? uiHooks.handleBack(fromMapTap) : false),
    bindUi: (hooks = {}) => { uiHooks = { ...uiHooks, ...hooks }; }
  };
  return coreState.activeNavApi;
}
