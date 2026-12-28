// ViaPeak — Return Zone Route Sync, Base-Shift Guard & Overlay Pub/Sub Bus (Nivo 1)
import { coreState, dist } from './state.js';
import { t, getLang } from './i18n.js';

const PREFS_KEY = 'hike_return_zone_prefs_v1';

export function loadReturnZonePrefs() {
  const out = { paceMode: 'auto', marginMin: 30, useStormCutoff: false };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (p && ['auto', 'easy', 'std', 'fast'].includes(p.paceMode)) out.paceMode = p.paceMode;
    if (p && [0, 30, 60].includes(Number(p.marginMin))) out.marginMin = Number(p.marginMin);
    if (p && typeof p.useStormCutoff === 'boolean') out.useStormCutoff = p.useStormCutoff;
  } catch (e) {}
  return out;
}

export function saveReturnZonePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
}

export function isValidRzPt(pt) {
  if (!pt || typeof pt !== 'object') return false;
  const lat = Number(pt.lat), lng = Number(pt.lng !== undefined ? pt.lng : pt.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) && !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6);
}

export function normRzPt(pt) {
  return { lat: Number(pt.lat), lng: Number(pt.lng !== undefined ? pt.lng : pt.lon) };
}

export function resolveInitialRzBase(pt) {
  if (isValidRzPt(pt)) return normRzPt(pt);
  if (isValidRzPt(coreState.me)) return normRzPt(coreState.me);
  if (coreState.map && typeof coreState.map.getCenter === 'function') {
    const c = coreState.map.getCenter();
    if (isValidRzPt(c)) return normRzPt(c);
  }
  return { lat: 43.8563, lng: 18.4131 };
}

function cleanPts(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    if (!isValidRzPt(p)) continue;
    const eleM = Number(p.eleM !== undefined ? p.eleM : p.alt);
    out.push(Number.isFinite(eleM) ? { lat: Number(p.lat), lng: Number(p.lng !== undefined ? p.lng : p.lon), eleM } : normRzPt(p));
  }
  return out.length >= 2 ? out : null;
}

function flattenSegments(segs) {
  if (!Array.isArray(segs) || !segs.length) return null;
  const flat = [];
  for (let i = 0; i < segs.length; i++) {
    const sPts = segs[i] && segs[i].pts;
    if (!Array.isArray(sPts)) continue;
    for (let j = (i > 0 ? 1 : 0); j < sPts.length; j++) {
      if (isValidRzPt(sPts[j])) flat.push(sPts[j]);
    }
  }
  return cleanPts(flat);
}

export function extractRoutePointsFromSnap(snap, fallbackKind = 'plan') {
  if (!snap || typeof snap !== 'object') return null;
  if (snap.prof === 'car' || snap.pf === 'car') return null;
  if (snap.active === false) return null;
  if (Array.isArray(snap.waypoints) && snap.waypoints.length < 2) return null;
  const kind = snap.kind || fallbackKind;
  const fromAnalysis = snap.analysis && Array.isArray(snap.analysis.samples) ? cleanPts(snap.analysis.samples) : null;
  if (fromAnalysis) return { kind, pts: fromAnalysis };
  const fromSegs = flattenSegments(snap.segments || snap.rSegs);
  if (fromSegs) return { kind, pts: fromSegs };
  const fromPts = cleanPts(snap.pts || snap.rPts || snap.waypoints);
  return fromPts ? { kind, pts: fromPts } : null;
}

export function detectLiveRoutePoints(fallbackSessionRoute = null) {
  try {
    if (typeof gGetPlannedRouteSnapshot === 'function') {
      const snap = gGetPlannedRouteSnapshot();
      if (snap && snap.active) {
        const ext = extractRoutePointsFromSnap(snap, 'plan');
        if (ext) return ext;
      }
    }
  } catch (e) {}
  try {
    if (typeof rtProfVal !== 'undefined' && rtProfVal === 'car') return null;
    if (typeof navT !== 'undefined' && navT && navT.prof === 'car') return null;
    if (typeof rSegs !== 'undefined' && Array.isArray(rSegs) && rSegs.length > 0) {
      const flat = flattenSegments(rSegs);
      if (flat) return { kind: 'route-to', pts: flat };
    }
    if (typeof rPts !== 'undefined' && Array.isArray(rPts) && rPts.length >= 2) {
      const valid = cleanPts(rPts);
      if (valid) return { kind: 'route-to', pts: valid };
    }
  } catch (e) {}
  return fallbackSessionRoute;
}

export function hasBaseMovedBeyond(prevBase, nextBase, thresholdM = 50) {
  if (!isValidRzPt(prevBase) || !isValidRzPt(nextBase)) return true;
  const hm = globalThis.HikeMath;
  const d = hm && typeof hm.haversineApproxM === 'function'
    ? Number(hm.haversineApproxM(prevBase.lat, prevBase.lng, nextBase.lat, nextBase.lng))
    : Number(dist(prevBase, nextBase));
  return !Number.isFinite(d) || d > thresholdM;
}

export function buildOverlaySummary(snap, overlaySource) {
  if (!snap || !snap.active || !snap.overlayVisible || snap.cardOpen || !overlaySource) {
    return { active: false, source: null, loading: false, status: 'safe', pillText: '', lineText: '' };
  }
  const hm = globalThis.HikeMath;
  const fb = t('plan.rzPillFallback');
  const badge = hm && typeof hm.formatReturnZoneRouteBadge === 'function'
    ? hm.formatReturnZoneRouteBadge(snap, getLang())
    : { status: (snap.decision && snap.decision.status) || 'safe', pillText: fb, lineText: fb };
  return {
    active: true,
    source: overlaySource,
    loading: Boolean(snap.loading),
    status: badge.status,
    pillText: badge.pillText,
    lineText: badge.lineText
  };
}

export function createOverlayBus() {
  const listeners = new Set();
  return {
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    emit(summary) {
      for (const fn of listeners) {
        try { fn(summary); } catch (e) {}
      }
    }
  };
}
