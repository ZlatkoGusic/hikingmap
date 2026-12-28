// ViaPeak — Route planner segment fetch, progressive alt buffer & snap-state helpers (Level 2)
import { navState } from './state.js';
import { routeSegAlts, supplementRouteAlts } from './route-api.js';
import {
  buildRouteCacheKey, getCachedRouteEntry, setCachedRouteAlts, dedupeAltsList, snapshotRouteAlt,
  applyActiveAltToSeg, isRouteRequestCurrent, enrichRouteSegmentOfflineDem, mergeProgressiveRouteAlts, createPendingAltsBuffer
} from './route-cache.js';

const ROUTE_HEDGE_DELAY_MS = 1200;
const ROUTE_HARD_TIMEOUT_MS = 6000;

export function clearSnapState(coolMs) {
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (coolMs && typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + coolMs;
}

export function isAbortedResult(alts, signal) {
  return Boolean((signal && signal.aborted) || (alts && (alts.fallbackReason === 'aborted' || (Array.isArray(alts) && alts[0] && alts[0].fallbackReason === 'aborted'))));
}

export function makeSeg(al, pf, wantAlts, alts) {
  const uniq = wantAlts && Array.isArray(alts) ? dedupeAltsList(alts, pf).map(snapshotRouteAlt).filter(Boolean) : null;
  const primary = (uniq && uniq[0]) || snapshotRouteAlt(al) || al;
  return {
    pts: primary.pts, d: primary.d, up: primary.up || 0, dn: primary.dn || 0, durSec: primary.durSec, ms: primary.ms, prof: pf,
    direct: !!primary.direct, turns: primary.turns || [], via: primary.via || '',
    alts: uniq && uniq.length > 1 ? uniq : null, altIdx: 0, userPickedAlt: false
  };
}

export function createProgressiveUpdater(cacheKey, segIdx, pf, req, onRedraw) {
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
    if (typeof onRedraw === 'function') onRedraw();
  });
}

export async function fetchSegmentFast(a, b, pf, wantAlts, headingDeg, req, onAltsUpdate) {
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
