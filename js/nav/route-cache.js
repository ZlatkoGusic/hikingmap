// ViaPeak — Route-to-Point LRU Cache, Abort/Gen Controller, Offline Worker DEM & Progressive Alt Merge
import { queryElevationsBatch } from '../core/dem-query.js';

export const ROUTE_CACHE_MAX = 32;
export const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const DEM_MAX_SAMPLES = 96;
const routeLru = new Map();
let routeReqGen = 0;
let activeRouteCtrl = null;
const isFiniteElev = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

function calcAscentDescent(vals) {
  let up = 0, dn = 0, ref = null;
  for (let i = 0; i < vals.length; i++) {
    if (!isFiniteElev(vals[i])) continue;
    const n = Number(vals[i]);
    if (ref === null) ref = n;
    if (Math.abs(n - ref) >= 3) { if (n > ref) up += n - ref; else dn += ref - n; ref = n; }
  }
  return [up, dn];
}

export function buildRouteCacheKey(a, b, prof = 'trail', wantAlts = true) {
  if (!a || !b) return '';
  const pf = prof === 'car' || prof === 'foot' ? prof : 'trail', hm = globalThis.HikeMath;
  let base = '';
  if (hm && typeof hm.buildRouteSegmentCacheKey === 'function') base = hm.buildRouteSegmentCacheKey(a, b, 'trail', Boolean(wantAlts));
  else {
    const latA = Number(a.lat), lonA = Number(a.lng !== undefined ? a.lng : a.lon);
    const latB = Number(b.lat), lonB = Number(b.lng !== undefined ? b.lng : b.lon);
    if (!Number.isFinite(latA) || !Number.isFinite(lonA) || !Number.isFinite(latB) || !Number.isFinite(lonB)) return '';
    base = `${latA.toFixed(5)},${lonA.toFixed(5)}->${latB.toFixed(5)},${lonB.toFixed(5)}|trail|${wantAlts ? 1 : 0}`;
  }
  return base ? `${base}|${pf}|${wantAlts ? 'alts' : 'single'}` : '';
}

const routeAltMeta = new WeakMap();

function readAltMeta(al) {
  const saved = al && Array.isArray(al.pts) ? routeAltMeta.get(al.pts) : null;
  const engine = (al && al.engine) || (saved && saved.engine) || '';
  const hasHighway = Boolean((al && al.hasHighway) || (saved && saved.hasHighway));
  const unnamedTurns = Math.max(0, Number(al && al.unnamedTurns != null ? al.unnamedTurns : (saved && saved.unnamedTurns)) || 0);
  const unpavedM = Math.max(0, Math.round(Number(al && al.unpavedM != null ? al.unpavedM : (saved && saved.unpavedM)) || 0));
  const unpavedHint = Boolean((al && al.unpavedHint) || (saved && saved.unpavedHint));
  return { engine, hasHighway, unnamedTurns, unpavedM, unpavedHint };
}

function storeAltMeta(pts, meta) {
  if (Array.isArray(pts) && meta) routeAltMeta.set(pts, meta);
}

export function getRouteSurfaceMeta(al) {
  const m = readAltMeta(al);
  return { unpavedM: m.unpavedM, unpavedHint: m.unpavedHint };
}

export function snapshotRouteAlt(al) {
  if (!al || typeof al !== 'object') return null;
  const pts = Array.isArray(al.pts) ? al.pts : [];
  const meta = readAltMeta(al);
  storeAltMeta(pts, meta);
  return {
    pts,
    d: al.d, up: al.up || 0, dn: al.dn || 0, durSec: al.durSec, ms: al.ms,
    prof: al.prof, direct: !!al.direct, turns: Array.isArray(al.turns) ? al.turns : [],
    via: al.via || '', engine: meta.engine, hasHighway: meta.hasHighway, unnamedTurns: meta.unnamedTurns,
    unpavedM: meta.unpavedM, unpavedHint: meta.unpavedHint
  };
}

export function applyActiveAltToSeg(seg, idx = 0, listOverride = null) {
  if (!seg || typeof seg !== 'object') return false;
  const list = Array.isArray(listOverride) && listOverride.length ? listOverride : (Array.isArray(seg.alts) && seg.alts.length ? seg.alts : null);
  if (!list) return false;
  const safeIdx = Number.isInteger(idx) && idx >= 0 && idx < list.length ? idx : 0;
  if (list[safeIdx] === seg) list[safeIdx] = snapshotRouteAlt(seg);
  const al = list[safeIdx];
  if (!al) return false;
  const meta = readAltMeta(al);
  storeAltMeta(al.pts, meta);
  seg.altIdx = safeIdx;
  seg.pts = al.pts; seg.d = al.d; seg.up = al.up || 0; seg.dn = al.dn || 0;
  seg.durSec = al.durSec; seg.ms = al.ms; seg.direct = !!al.direct;
  seg.turns = al.turns || []; seg.via = al.via || '';
  seg.unpavedM = meta.unpavedM; seg.unpavedHint = meta.unpavedHint;
  if (meta.engine) seg.engine = meta.engine;
  return true;
}

export function cloneRouteAlt(al) {
  if (!al || typeof al !== 'object') return null;
  const meta = readAltMeta(al);
  const pts = Array.isArray(al.pts) ? al.pts.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng !== undefined ? p.lng : p.lon), alt: isFiniteElev(p.alt) ? Number(p.alt) : null })) : [];
  const turns = Array.isArray(al.turns) ? al.turns.map((t) => (t && typeof t === 'object' ? { ...t } : t)) : [];
  const copy = { ...al, pts, turns, engine: meta.engine, hasHighway: meta.hasHighway, unnamedTurns: meta.unnamedTurns, unpavedM: meta.unpavedM, unpavedHint: meta.unpavedHint };
  delete copy.alts; delete copy.altIdx; delete copy.userPickedAlt;
  storeAltMeta(pts, meta);
  return copy;
}

export function cloneRouteAlts(alts) {
  if (!Array.isArray(alts)) return [];
  const out = alts.map(cloneRouteAlt).filter(Boolean);
  if (alts.fallbackReason) out.fallbackReason = alts.fallbackReason;
  return out;
}
export function dedupeAltsList(alts, prof = null) {
  if (!Array.isArray(alts) || alts.length <= 1) return Array.isArray(alts) ? alts.slice() : [];
  const hm = globalThis.HikeMath;
  if (prof && hm && typeof hm.rankAndDedupeRouteAlts === 'function') return hm.rankAndDedupeRouteAlts(alts, prof);
  return hm && typeof hm.dedupeRouteAlternatives === 'function' ? hm.dedupeRouteAlternatives(alts) : alts.slice();
}
export function getCachedRouteEntry(key, nowMs = Date.now()) {
  if (!key || !routeLru.has(key)) return null;
  const entry = routeLru.get(key);
  if (nowMs - entry.ts > ROUTE_CACHE_TTL_MS) { routeLru.delete(key); return null; }
  routeLru.delete(key); routeLru.set(key, entry);
  const pf = entry.alts && entry.alts[0] && entry.alts[0].prof ? entry.alts[0].prof : null;
  return { ts: entry.ts, alts: dedupeAltsList(cloneRouteAlts(entry.alts), pf), complete: entry.complete !== false };
}
export function getCachedRouteAlts(key, nowMs = Date.now()) {
  const entry = getCachedRouteEntry(key, nowMs);
  return entry ? entry.alts : null;
}
export function setCachedRouteAlts(key, alts, nowMs = Date.now(), complete = true) {
  if (!key || !Array.isArray(alts) || !alts.length) return false;
  const raw = alts.filter((r) => r && !r.direct && Array.isArray(r.pts) && r.pts.length >= 2);
  const pf = raw[0] && raw[0].prof ? raw[0].prof : null;
  const valid = dedupeAltsList(raw, pf);
  if (!valid.length) return false;
  if (routeLru.has(key)) routeLru.delete(key);
  else if (routeLru.size >= ROUTE_CACHE_MAX) {
    const oldest = routeLru.keys().next().value;
    if (oldest !== undefined) routeLru.delete(oldest);
  }
  routeLru.set(key, { ts: nowMs, alts: cloneRouteAlts(valid), complete: Boolean(complete) });
  return true;
}
export function createPendingAltsBuffer(applyFn) {
  let ready = false, pendingAlts = null, pendingDone = false;
  const onUpdate = (alts, meta) => {
    const done = Boolean(meta && meta.done);
    if (!ready) {
      if (Array.isArray(alts) && alts.length) pendingAlts = alts;
      if (done) pendingDone = true;
      return;
    }
    return applyFn(alts, { done });
  };
  const flush = () => {
    ready = true;
    if (!pendingAlts && !pendingDone) return null;
    const alts = pendingAlts, done = pendingDone;
    pendingAlts = null; pendingDone = false;
    return applyFn(alts || [], { done });
  };
  return { onUpdate, flush };
}
export function clearRouteCache() { routeLru.clear(); }
export function beginRouteRequest() {
  if (activeRouteCtrl) { try { activeRouteCtrl.abort(); } catch (e) {} }
  routeReqGen += 1;
  activeRouteCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  return { gen: routeReqGen, signal: activeRouteCtrl ? activeRouteCtrl.signal : null };
}
export function abortRouteRequest() {
  routeReqGen += 1;
  if (activeRouteCtrl) { const prev = activeRouteCtrl; activeRouteCtrl = null; try { prev.abort(); } catch (e) {} }
  return routeReqGen;
}
export function isRouteRequestCurrent(gen, signal = null) { return gen === routeReqGen && !(signal && signal.aborted); }
export function getRouteRequestGen() { return routeReqGen; }

export async function enrichRoutePtsOfflineDem(pts, sampleFn = queryElevationsBatch) {
  const empty = { hasAlt: false, up: 0, dn: 0, values: null };
  if (!Array.isArray(pts) || pts.length < 2) return empty;
  const hm = globalThis.HikeMath;
  if (pts.every((p) => p && isFiniteElev(p.alt))) {
    const vals = pts.map((p) => Number(p.alt)), [up, dn] = calcAscentDescent(vals);
    return { hasAlt: true, up, dn, values: vals };
  }
  if (typeof sampleFn !== 'function') return empty;
  const n = Math.min(DEM_MAX_SAMPLES, pts.length), idxs = [];
  for (let i = 0; i < n; i++) {
    const k = Math.round((i * (pts.length - 1)) / Math.max(1, n - 1));
    if (!idxs.length || idxs[idxs.length - 1] !== k) idxs.push(k);
  }
  let rows = null;
  try {
    const res = await sampleFn(idxs.map((k) => ({ lat: pts[k].lat, lng: pts[k].lng })), { cacheOnly: true });
    rows = Array.isArray(res) ? res : (res && Array.isArray(res.elevations) ? res.elevations : null);
  } catch (e) { return empty; }
  if (!Array.isArray(rows) || !rows.length) return empty;
  const pairs = [];
  for (let i = 0; i < idxs.length; i++) {
    const item = rows[i], raw = item && typeof item === 'object' ? item.elevM : item;
    if (isFiniteElev(raw)) pairs.push([idxs[i], Number(raw)]);
  }
  if (pairs.length < 2) return empty;
  for (let k = 0; k <= pairs[0][0]; k++) pts[k].alt = pairs[0][1];
  for (let i = 0; i < pairs.length - 1; i++) {
    const [aIdx, aEle] = pairs[i], [bIdx, bEle] = pairs[i + 1], span = bIdx - aIdx;
    pts[aIdx].alt = aEle; pts[bIdx].alt = bEle;
    for (let k = aIdx + 1; k < bIdx; k++) pts[k].alt = aEle + ((k - aIdx) / span) * (bEle - aEle);
  }
  for (let k = pairs[pairs.length - 1][0]; k < pts.length; k++) pts[k].alt = pairs[pairs.length - 1][1];
  const rawVals = pts.map((p) => Number(p.alt));
  const prof = hm && typeof hm.computeElevationProfile === 'function' ? hm.computeElevationProfile(rawVals) : null;
  const vals = prof && Array.isArray(prof.values) ? prof.values : rawVals;
  const [up, dn] = calcAscentDescent(vals);
  return { hasAlt: true, up, dn, values: vals };
}

export async function enrichRouteSegmentOfflineDem(seg, sampleFn = queryElevationsBatch) {
  if (!seg || !Array.isArray(seg.pts) || seg.pts.length < 2) return { enriched: false, hasAlt: false, up: 0, dn: 0 };
  const hm = globalThis.HikeMath, seen = new Set();
  const applyTarget = async (target) => {
    if (!target || !Array.isArray(target.pts) || target.pts.length < 2 || seen.has(target.pts)) return null;
    seen.add(target.pts);
    const res = await enrichRoutePtsOfflineDem(target.pts, sampleFn);
    if (res.hasAlt) {
      target.up = res.up; target.dn = res.dn;
      if (target.prof !== 'car' && hm && typeof hm.calcRouteEtaMs === 'function' && Number.isFinite(Number(target.d))) {
        target.ms = hm.calcRouteEtaMs({ distanceM: target.d, ascentM: res.up, profile: target.prof || 'trail' });
      }
    }
    return res;
  };
  const primary = await applyTarget(seg);
  if (Array.isArray(seg.alts)) {
    for (let i = 0; i < seg.alts.length; i++) {
      const al = seg.alts[i];
      if (!al) continue;
      if (al.pts === seg.pts && primary && primary.hasAlt) { al.up = primary.up; al.dn = primary.dn; if (al.prof !== 'car' && seg.ms) al.ms = seg.ms; }
      else await applyTarget(al);
    }
  }
  const ok = Boolean(primary && primary.hasAlt);
  return { enriched: ok, hasAlt: ok, up: primary ? primary.up : 0, dn: primary ? primary.dn : 0 };
}

export function mergeProgressiveRouteAlts(seg, incomingAlts, prof = null) {
  const hm = globalThis.HikeMath, pf = prof || (seg && seg.prof) || 'trail';
  const rawExisting = seg && Array.isArray(seg.alts) && seg.alts.length
    ? seg.alts.slice(0, 3)
    : (seg && Array.isArray(seg.pts) && seg.pts.length >= 2 ? [snapshotRouteAlt(seg)] : []);
  const existing = rawExisting.map((a) => (a === seg ? snapshotRouteAlt(seg) : a)).filter(Boolean);
  const curIdx = seg && Number.isInteger(seg.altIdx) && existing[seg.altIdx] ? seg.altIdx : 0;
  const prevActive = existing[curIdx] || existing[0] || null;
  const incoming = Array.isArray(incomingAlts)
    ? incomingAlts.filter((r) => r && !r.direct && Array.isArray(r.pts) && r.pts.length >= 2).map((r) => (r === seg ? snapshotRouteAlt(seg) : r))
    : [];
  if (!incoming.length) return { alts: existing, altIdx: curIdx, changed: false };
  const combined = existing.slice();
  for (let i = 0; i < incoming.length; i++) {
    const cand = incoming[i];
    if (!combined.some((u) => u === cand || u.pts === cand.pts)) combined.push(cand);
  }
  const ranked = hm && typeof hm.rankAndDedupeRouteAlts === 'function'
    ? hm.rankAndDedupeRouteAlts(combined, pf)
    : dedupeAltsList(combined);
  const keepUserPick = Boolean(seg && (seg.userPickedAlt || curIdx > 0));
  let nextIdx = 0;
  if (keepUserPick && prevActive) {
    const found = ranked.findIndex((r) => r === prevActive || r.pts === prevActive.pts);
    if (found >= 0) nextIdx = found;
  }
  const orderChanged = ranked.length !== existing.length || ranked.some((r, i) => r !== existing[i] && r.pts !== (existing[i] && existing[i].pts));
  const activeChanged = nextIdx !== curIdx || (ranked[nextIdx] !== prevActive && (!prevActive || (ranked[nextIdx] && ranked[nextIdx].pts !== prevActive.pts)));
  return { alts: ranked, altIdx: nextIdx, changed: orderChanged || activeChanged };
}
