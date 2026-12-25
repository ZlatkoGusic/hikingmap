// ViaPeak — Route planner mutations, profile switching, hedged + cached routing, cancellation & route-to-point (Level 3)
import { coreState } from '../core/state.js';
import { navState } from './state.js';
import { routeSegAlts, supplementRouteAlts } from './route-api.js';
import {
  buildRouteCacheKey, getCachedRouteEntry, setCachedRouteAlts, beginRouteRequest, dedupeAltsList, snapshotRouteAlt,
  applyActiveAltToSeg, abortRouteRequest, isRouteRequestCurrent, enrichRouteSegmentOfflineDem, mergeProgressiveRouteAlts, createPendingAltsBuffer
} from './route-cache.js';
import { routeFitMap, routeDraw, routeInfo, routeCloseCard, routeSetScrubMarker } from './route-view.js';
import { setRouteCardHandlers, renderRouteLoadingCard, renderRouteGpsWaitCard } from './route-card.js';

const ROUTE_HEDGE_DELAY_MS = 1200;
const ROUTE_HARD_TIMEOUT_MS = 6000;

export function cancelActiveRouteRequest() { abortRouteRequest(); routeSetScrubMarker(null); navState.busy = false; }

function clearSnapState(coolMs) {
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (coolMs && typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + coolMs;
}

function isAbortedResult(alts, signal) {
  return Boolean((signal && signal.aborted) || (alts && (alts.fallbackReason === 'aborted' || (Array.isArray(alts) && alts[0] && alts[0].fallbackReason === 'aborted'))));
}

function makeSeg(al, pf, wantAlts, alts) {
  const uniq = wantAlts && Array.isArray(alts) ? dedupeAltsList(alts, pf).map(snapshotRouteAlt).filter(Boolean) : null;
  const primary = (uniq && uniq[0]) || snapshotRouteAlt(al) || al;
  return {
    pts: primary.pts, d: primary.d, up: primary.up || 0, dn: primary.dn || 0, durSec: primary.durSec, ms: primary.ms, prof: pf,
    direct: !!primary.direct, turns: primary.turns || [], via: primary.via || '',
    alts: uniq && uniq.length > 1 ? uniq : null, altIdx: 0, userPickedAlt: false
  };
}

function createProgressiveUpdater(cacheKey, segIdx, pf, req) {
  return createPendingAltsBuffer(async (incomingAlts, meta) => {
    const isDone = Boolean(meta && meta.done);
    if (!isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route') return;
    if (navState.rPts.length !== 2 || navState.rSegs.length !== 1 || navState.rtProfVal !== pf) return;
    const seg = navState.rSegs[segIdx];
    if (!seg || seg.prof !== pf || seg.direct) return;
    const merged = mergeProgressiveRouteAlts(seg, incomingAlts, pf);
    if (!merged.changed) {
      if (isDone && cacheKey) setCachedRouteAlts(cacheKey, seg.alts && seg.alts.length ? seg.alts : [snapshotRouteAlt(seg)], Date.now(), true);
      return;
    }
    seg.alts = merged.alts.length > 1 ? merged.alts : null;
    applyActiveAltToSeg(seg, merged.altIdx, merged.alts);
    if (pf !== 'car') await enrichRouteSegmentOfflineDem(seg);
    if (!isRouteRequestCurrent(req.gen, req.signal) || navState.rSegs[segIdx] !== seg) return;
    if (cacheKey) setCachedRouteAlts(cacheKey, merged.alts, Date.now(), isDone || merged.alts.length >= 3);
    routeDraw(); routeInfo();
  });
}

async function fetchSegmentFast(a, b, pf, wantAlts, headingDeg, req, onAltsUpdate) {
  const key = headingDeg == null ? buildRouteCacheKey(a, b, pf, wantAlts) : '';
  const hit = key ? getCachedRouteEntry(key) : null;
  if (hit && hit.alts.length) {
    if (!hit.complete && wantAlts && onAltsUpdate && hit.alts.length < 3 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      supplementRouteAlts(a, b, pf, hit.alts, { signal: req.signal, onAltsUpdate });
    }
    return { aborted: false, alts: hit.alts, key, fromCache: true };
  }
  const alts = await routeSegAlts(a, b, pf, wantAlts, headingDeg, {
    hedged: true, preferBrouter: pf === 'trail', hedgeDelayMs: ROUTE_HEDGE_DELAY_MS,
    hardTimeoutMs: ROUTE_HARD_TIMEOUT_MS, signal: req.signal, onAltsUpdate
  });
  if (isAbortedResult(alts, req.signal) || !isRouteRequestCurrent(req.gen, req.signal)) return { aborted: true, alts: null, key, fromCache: false };
  const cleanAlts = Array.isArray(alts) ? dedupeAltsList(alts, pf) : alts;
  const isComplete = !wantAlts || !alts.supplementActive || (Array.isArray(cleanAlts) && cleanAlts.length >= 3);
  if (key && Array.isArray(cleanAlts) && cleanAlts.length && !cleanAlts[0].direct) setCachedRouteAlts(key, cleanAlts, Date.now(), isComplete);
  return { aborted: false, alts: cleanAlts, key, fromCache: false };
}

export function rtProfNext(recalc = false) {
  const list = HikeMath.ROUTE_PROFILES;
  const idx = list.findIndex(p => p.id === navState.rtProfVal);
  navState.rtProfVal = list[(idx + 1) % list.length].id;
  if (navState.rtProfVal === 'car' && coreState.returnZoneApi) coreState.returnZoneApi.stopOverlayOnly('route');
  try { localStorage.setItem('hike_rtProf', navState.rtProfVal); } catch (e) {}
  if (recalc && navState.rPts.length >= 2) routeRecalcAll();
}

export function setRouteProfile(id, recalc = false, focusKey = null) {
  const hit = HikeMath.ROUTE_PROFILES.find(p => p.id === id);
  if (!hit) return navState.rtProfVal;
  navState.rtProfVal = hit.id;
  if (hit.id === 'car' && coreState.returnZoneApi) coreState.returnZoneApi.stopOverlayOnly('route');
  try { localStorage.setItem('hike_rtProf', navState.rtProfVal); } catch (e) {}
  if (recalc && navState.rPts.length >= 2) routeRecalcAll(focusKey || ('prof-' + hit.id));
  return navState.rtProfVal;
}

export async function routeRecalcAll(focusKey = null) {
  if (navState.rPts.length < 2) return;
  const req = beginRouteRequest();
  navState.busy = true;
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  const ptsSnap = navState.rPts.slice(), nextSegs = [];
  let progBuf = null;
  renderRouteLoadingCard('Preračunavam rute · ' + pi.short, pf);
  try {
    for (let i = 1; i < ptsSnap.length; i++) {
      const key = buildRouteCacheKey(ptsSnap[i - 1], ptsSnap[i], pf, wantAlts);
      const prog = wantAlts && ptsSnap.length === 2 ? createProgressiveUpdater(key, 0, pf, req) : null;
      if (prog) progBuf = prog;
      const res = await fetchSegmentFast(ptsSnap[i - 1], ptsSnap[i], pf, wantAlts, null, req, prog ? prog.onUpdate : null);
      if (res.aborted || !isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route') return;
      if (!res.alts || !res.alts.length) {
        navState.routeStatusMsg = 'Ruta za profil „' + pi.short + '“ nije nađena.';
        navState.routeStatusOk = false;
        if (navState.rSegs.length) routeInfo(focusKey);
        else routeCloseCard();
        return;
      }
      const seg = makeSeg(res.alts[0], pf, wantAlts, res.alts);
      if (pf !== 'car') await enrichRouteSegmentOfflineDem(seg);
      if (!isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route') return;
      nextSegs.push(seg);
    }
    navState.rSegs = nextSegs;
    routeDraw(); routeInfo(focusKey); setTimeout(routeFitMap, 60);
    if (progBuf) progBuf.flush();
  } finally {
    if (isRouteRequestCurrent(req.gen)) navState.busy = false;
  }
}

export async function routeAdd(p) {
  navState.routeViaMode = false;
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  navState.rPts.push(p);
  if (navState.rPts.length > 2) navState.routeDestName = '';
  clearSnapState(650);
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  if (!wantAlts && navState.rSegs.length > 0) navState.rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  if (navState.rPts.length < 2) {
    cancelActiveRouteRequest();
    routeCloseCard();
    syncWakeLock();
    return;
  }
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const liveDriveHdg = pf === 'car' && navState.rPts.length === 2 && me && dist(me, navState.rPts[0]) < 35 && meCourse != null && (Date.now() - meCourseAt < 15000) ? meCourse : null;
  const req = beginRouteRequest();
  navState.busy = true;
  const fromPt = navState.rPts[navState.rPts.length - 2], segIdx = navState.rSegs.length;
  const key = liveDriveHdg == null ? buildRouteCacheKey(fromPt, p, pf, wantAlts) : '';
  const prog = wantAlts && navState.rPts.length === 2 ? createProgressiveUpdater(key, segIdx, pf, req) : null;
  renderRouteLoadingCard('Tražim rute · ' + pi.short, pf);
  try {
    const res = await fetchSegmentFast(fromPt, p, pf, wantAlts, liveDriveHdg, req, prog ? prog.onUpdate : null);
    if (res.aborted || !isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route' || navState.rPts.length < 2) return;
    if (!res.alts || !res.alts.length) {
      navState.rPts.pop(); routeDraw();
      if (navState.rSegs.length) { navState.routeStatusMsg = 'Ruta nije nađena.'; navState.routeStatusOk = false; routeInfo(); }
      else routeCloseCard();
      return;
    }
    const seg = makeSeg(res.alts[0], pf, wantAlts, res.alts);
    if (pf !== 'car') await enrichRouteSegmentOfflineDem(seg);
    if (!isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route' || navState.rPts.length < 2) return;
    navState.rSegs.push(seg);
    routeDraw(); routeInfo(); syncWakeLock(); setTimeout(routeFitMap, 60);
    if (prog) prog.flush();
  } finally {
    if (isRouteRequestCurrent(req.gen)) navState.busy = false;
  }
}

export function routeStartVia() {
  if (navState.rPts.length < 2) return;
  cancelActiveRouteRequest();
  token++; mode = 'route'; locLock = false; navState.routeViaMode = true;
  const hadSnap = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen;
  clearSnapState(350);
  if (typeof gSnapMk !== 'undefined') gSnapMk = null;
  routeCloseCard({ preserveDeep: true });
  if (hadSnap) routeDraw();
  gUpdateCross(); gTickHud();
}

export async function routeInsertVia(p) {
  if (navState.rPts.length < 2) { navState.routeViaMode = false; return routeAdd(p); }
  const insRes = HikeMath.insertRouteWaypoint(navState.rPts, p, true);
  const prevPts = navState.rPts.slice(), prevSegs = navState.rSegs.slice();
  const ins = insRes.insertedIdx, segIdx = insRes.replaceSegIdx;
  navState.routeViaMode = false; navState.rPts = insRes.pts;
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  clearSnapState(650);
  navState.rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const req = beginRouteRequest();
  navState.busy = true;
  renderRouteLoadingCard('Ubacujem međutačku · ' + pi.short, pf);
  try {
    const [r1, r2] = await Promise.all([
      fetchSegmentFast(navState.rPts[ins - 1], p, pf, false, null, req, null),
      fetchSegmentFast(p, navState.rPts[ins + 1], pf, false, null, req, null)
    ]);
    if (r1.aborted || r2.aborted || !isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route' || navState.rPts.length < 2) return;
    if (!r1.alts || !r1.alts.length || !r2.alts || !r2.alts.length) {
      navState.rPts = prevPts; navState.rSegs = prevSegs;
      navState.routeStatusMsg = 'Međutačka nije mogla biti povezana';
      navState.routeStatusOk = false;
      routeDraw(); routeInfo();
      return;
    }
    const s1 = makeSeg(r1.alts[0], pf, false, null), s2 = makeSeg(r2.alts[0], pf, false, null);
    if (pf !== 'car') await Promise.all([enrichRouteSegmentOfflineDem(s1), enrichRouteSegmentOfflineDem(s2)]);
    if (!isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route' || navState.rPts.length < 2) return;
    navState.rSegs.splice(segIdx, 1, s1, s2);
    routeDraw(); routeInfo(); syncWakeLock(); setTimeout(routeFitMap, 60);
  } finally {
    if (isRouteRequestCurrent(req.gen)) navState.busy = false;
  }
}

export async function routePtDelYes(idx) {
  sheet(); cancelActiveRouteRequest(); clearSnapState(550);
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  if (idx < 0 || idx >= navState.rPts.length) { gUpdateCross(); gTickHud(); return; }
  if (navState.rPts.length === 1) {
    navState.rPts = []; navState.rSegs = []; routeDraw(); routeCloseCard(); return;
  }
  if (idx === navState.rPts.length - 1 || idx === 0) {
    if (idx === 0) { navState.rPts.shift(); navState.rSegs.shift(); } else { navState.rPts.pop(); navState.rSegs.pop(); }
    routeDraw();
    if (navState.rSegs.length) routeInfo(); else routeCloseCard();
    gUpdateCross(); gTickHud(); return;
  }
  navState.rPts.splice(idx, 1); navState.rSegs.splice(idx - 1, 2); routeDraw();
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf), wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  const req = beginRouteRequest(); navState.busy = true;
  renderRouteLoadingCard('Preračunavam dionicu · ' + pi.short, pf);
  try {
    const key = buildRouteCacheKey(navState.rPts[idx - 1], navState.rPts[idx], pf, wantAlts);
    const prog = wantAlts && navState.rPts.length === 2 ? createProgressiveUpdater(key, idx - 1, pf, req) : null;
    const res = await fetchSegmentFast(navState.rPts[idx - 1], navState.rPts[idx], pf, wantAlts, null, req, prog ? prog.onUpdate : null);
    if (res.aborted || !isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route' || navState.rPts.length < 2) return;
    if (res.alts && res.alts.length) {
      const seg = makeSeg(res.alts[0], pf, wantAlts, res.alts);
      if (pf !== 'car') await enrichRouteSegmentOfflineDem(seg);
      if (!isRouteRequestCurrent(req.gen, req.signal) || mode !== 'route' || navState.rPts.length < 2) return;
      navState.rSegs.splice(idx - 1, 0, seg); routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
      if (prog) prog.flush();
    } else {
      navState.rPts = navState.rPts.slice(0, idx); navState.rSegs = navState.rSegs.slice(0, Math.max(0, idx - 1));
      routeDraw(); if (navState.rSegs.length) routeInfo(); else routeCloseCard();
    }
    gUpdateCross(); gTickHud();
  } finally {
    if (isRouteRequestCurrent(req.gen)) navState.busy = false;
  }
}

export async function routeToPoint(pt, name = '', retryMarkId = '') {
  if (!pt) return;
  cancelActiveRouteRequest();
  navState.routeDeepOpen = false;
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  const destLbl = name || 'Tačka s karte';
  const origRes = HikeMath.resolveRouteOrigin(me, map.getCenter(), pt, 30);
  if (!origRes.origin) {
    navState.gRetryRoutePt = { lat: pt.lat, lng: pt.lng, name: name || '' };
    startWatch(); sheet(); closeSearch();
    if (typeof gMenuClose === 'function') gMenuClose();
    renderRouteGpsWaitCard({ destLbl, pt, retryMarkId });
    return;
  }
  sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  setRouteProfile(HikeMath.resolveDefaultRouteProfile(origRes.origin, pt, 25000), false);
  setMode('route', true);
  navState.routeDestName = name || '';
  locLock = false; gSnapMk = null; gSnapTrk = null;
  await routeAdd(L.latLng(origRes.origin.lat, origRes.origin.lng));
  await routeAdd(L.latLng(pt.lat, pt.lng));
}

setRouteCardHandlers({
  onSetProfile: (id, focusKey) => setRouteProfile(id, true, focusKey),
  onVia: () => routeStartVia(),
  onRetryGps: (args) => {
    if (args && args.retryMarkId && typeof routeToMark === 'function') routeToMark(args.retryMarkId);
    else if (navState.gRetryRoutePt) routeToPoint(navState.gRetryRoutePt, navState.gRetryRoutePt.name || '');
  },
  onDirectNav: (args) => {
    if (args && args.retryMarkId && typeof navMark === 'function') navMark(args.retryMarkId);
    else if (args && args.pt && typeof navTo === 'function') navTo(L.latLng(Number(args.pt.lat), Number(args.pt.lng)), args.destLbl || 'Tačka s karte');
  }
});
