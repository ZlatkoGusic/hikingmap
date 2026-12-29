// ViaPeak — Global Car-Only Place-Entry Math: polling gate, anti-poison state machine & hillside filter
import { haversineApproxM } from './geo.js';
import { normTravelPlaceName } from './travel-place-parse.js';

const MAX_RECENT = 8;
const PLACE_COOLDOWN_MS = 120000;
const PLACE_COOLDOWN_DIST_M = 1500;
const SUBURB_COOLDOWN_MS = 60000;
const SUBURB_MIN_DIST_M = 1000;

// Strict Car-only tier-aware polling gate: major/local (180m & 7s), highway (350m & 10s)
export function shouldPollTravelPlace(opts) {
  if (!opts || opts.enabled === false || opts.online !== true || opts.inFlight) return false;
  if (opts.navActive !== true || opts.navProfile !== 'car' || opts.onRoute !== true) return false;
  const accM = Number(opts.accuracyM);
  if (!Number.isFinite(accM) || accM <= 0 || accM > 45) return false;
  const spdMps = Number(opts.speedMps);
  if (!Number.isFinite(spdMps) || spdMps < 2.8) return false;
  if (!opts.initialized) return true;
  const isHwy = opts.roadTier === 'highway' || spdMps >= 31.5;
  const minElapsedMs = isHwy ? 10000 : 7000;
  const minMovedM = isHwy ? 350 : 180;
  const nowMs = Number(opts.nowMs) || 0;
  const lastPollMs = Number(opts.lastPollMs) || 0;
  if (lastPollMs > 0 && (nowMs - lastPollMs) < minElapsedMs) return false;
  const movedM = Number(opts.movedM);
  return Number.isFinite(movedM) && movedM >= minMovedM;
}

function isRank3RuralSuppressed(parsed, ctx) {
  if (!parsed || !parsed.levels || !parsed.levels[3] || parsed.hasUrbanSuburb) return false;
  const c = ctx || {};
  const mvtDist = c.mvtCityDistM != null && Number.isFinite(Number(c.mvtCityDistM)) ? Number(c.mvtCityDistM) : null;
  const mvtDeltaH = c.mvtCityDeltaHM != null && Number.isFinite(Number(c.mvtCityDeltaHM)) ? Number(c.mvtCityDeltaHM) : null;
  const urban = typeof c.hasUrbanContext === 'boolean' ? c.hasUrbanContext : null;
  // Rule 5: On highways, rank 3 is allowed unless MVT city center is proven > 6500m away
  if (parsed.roadTier === 'highway') return mvtDist !== null && mvtDist > 6500;
  // Rule 3: Positive rurality proof without blocking small towns on satellite/unloaded maps
  const maxDist = parsed.isTown ? 2200 : 4000;
  if (mvtDist !== null && (mvtDist > maxDist || (mvtDeltaH !== null && Math.abs(mvtDeltaH) > 200))) return true;
  return urban === false && (mvtDist === null || mvtDist > 1200);
}

function isRecentCooldownActive(recent, entry, now, curPos) {
  const norm = normTravelPlaceName(entry.primary);
  for (let i = 0; i < recent.length; i++) {
    const r = recent[i];
    if (!r) continue;
    const samePlace = r.key === entry.key || (r.rank === entry.rank && r.normName && r.normName === norm);
    if (!samePlace || (now - (Number(r.atMs) || 0)) >= PLACE_COOLDOWN_MS) continue;
    if (curPos && Number.isFinite(r.lat) && Number.isFinite(r.lng)) {
      if (haversineApproxM(r.lat, r.lng, curPos.lat, curPos.lng) >= PLACE_COOLDOWN_DIST_M) continue;
    }
    return true;
  }
  return false;
}

// Pure transition evaluator: silent init, rank 5->1 priority, anti-poison rural CITY guard, 1-poll villages, 120s/1500m cooldown
export function evaluateTravelPlaceChange(state, parsed, nowMs, distFromLastSuburbM = Infinity, ctx = null) {
  const prev = state && typeof state === 'object'
    ? {
        initialized: Boolean(state.initialized),
        levels: state.levels && typeof state.levels === 'object' ? { ...state.levels } : {},
        pendingKey: String(state.pendingKey || ''),
        recent: Array.isArray(state.recent) ? state.recent.slice(-MAX_RECENT) : [],
        lastSuburbMs: Number(state.lastSuburbMs) || 0
      }
    : { initialized: false, levels: {}, pendingKey: '', recent: [], lastSuburbMs: 0 };
  if (!parsed || !parsed.levels || typeof parsed.levels !== 'object') {
    return { show: false, place: null, state: prev, reason: 'empty' };
  }
  let subDistM = distFromLastSuburbM, evalCtx = ctx;
  if (distFromLastSuburbM && typeof distFromLastSuburbM === 'object') {
    evalCtx = distFromLastSuburbM;
    subDistM = evalCtx.distFromLastSuburbM != null ? Number(evalCtx.distFromLastSuburbM) : Infinity;
  }
  const c = evalCtx || {};
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  const minRank = Math.max(1, Math.min(5, Number(parsed.minAllowedRank) || 1));
  const accM = c.accM != null && Number.isFinite(Number(c.accM)) ? Number(c.accM) : NaN;
  const curPos = c.curPos && Number.isFinite(Number(c.curPos.lat)) && Number.isFinite(Number(c.curPos.lng))
    ? { lat: Number(c.curPos.lat), lng: Number(c.curPos.lng) } : null;
  const suppressCity = isRank3RuralSuppressed(parsed, c);

  if (!prev.initialized) {
    const initLevels = { ...prev.levels };
    for (let r = 5; r >= minRank; r--) {
      if (r === 3 && suppressCity) continue;
      if (parsed.levels[r]) initLevels[r] = parsed.levels[r];
    }
    return { show: false, place: null, state: { ...prev, initialized: true, levels: initLevels, pendingKey: '' }, reason: 'init' };
  }

  let changed = null, suppressedOnly = false;
  for (let r = 5; r >= minRank; r--) {
    const cur = parsed.levels[r];
    if (!cur || !cur.key) continue;
    if (r === 3 && suppressCity) {
      if (!prev.levels[3] || prev.levels[3].key !== cur.key) suppressedOnly = true;
      continue;
    }
    const old = prev.levels[r];
    if (!old || old.key !== cur.key) { changed = cur; break; }
  }
  if (!changed) {
    return { show: false, place: null, state: { ...prev, pendingKey: '' }, reason: suppressedOnly ? 'rural-city-suppressed' : 'unchanged' };
  }

  if (isRecentCooldownActive(prev.recent, changed, now, curPos)) {
    const nextLevels = { ...prev.levels };
    for (let k = changed.rank; k >= minRank; k--) {
      if (k === 3 && suppressCity) continue;
      if (parsed.levels[k]) nextLevels[k] = parsed.levels[k];
    }
    return { show: false, place: null, state: { ...prev, levels: nextLevels, pendingKey: '' }, reason: 'cooldown' };
  }

  // On major/local roads with good GPS (acc <= 35m), rank <= 2 shows on 1st poll; poor GPS requires 2 polls
  const needsConfirm = changed.rank <= 2 && (parsed.roadTier === 'highway' || (Number.isFinite(accM) && accM > 35));
  if (needsConfirm && prev.pendingKey !== changed.key) {
    return { show: false, place: null, state: { ...prev, pendingKey: changed.key }, reason: 'pending' };
  }
  if (changed.rank === 1 && prev.lastSuburbMs > 0) {
    const distOk = !Number.isFinite(Number(subDistM)) || Number(subDistM) >= SUBURB_MIN_DIST_M;
    if ((now - prev.lastSuburbMs) < SUBURB_COOLDOWN_MS || !distOk) {
      return { show: false, place: null, state: { ...prev, levels: { ...prev.levels, 1: changed }, pendingKey: '' }, reason: 'suburb-throttle' };
    }
  }

  // Rule 4: Never poison state.levels[3] when rank 3 is suppressed
  const nextLevels = { ...prev.levels };
  for (let k = changed.rank; k >= 1; k--) {
    if (k === 3 && suppressCity) continue;
    if (parsed.levels[k]) nextLevels[k] = parsed.levels[k];
  }
  const changedNorm = normTravelPlaceName(changed.primary);
  const nextRecent = prev.recent.filter((e) => e && e.key !== changed.key && !(e.rank === changed.rank && e.normName === changedNorm));
  nextRecent.push({ key: changed.key, rank: changed.rank, normName: changedNorm, atMs: now, lat: curPos ? curPos.lat : null, lng: curPos ? curPos.lng : null });
  return {
    show: true, place: changed, reason: 'show',
    state: {
      initialized: true, levels: nextLevels, pendingKey: '',
      recent: nextRecent.slice(-MAX_RECENT),
      lastSuburbMs: changed.rank === 1 ? now : prev.lastSuburbMs
    }
  };
}

function forwardBearingDeg(a, b) {
  const lat1 = (a.lat * Math.PI) / 180, lat2 = (b.lat * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Filters hillside/distant villages (non-highway: |Δh| <= 160m & dist <= 1200m; highway: 70m / 550m) & resolves side
export function computePlaceSideAndFilter({ carPos, courseDeg, placePos, carElevM, placeElevM, rank, roadTier } = {}) {
  const rankNum = Number(rank) || 0;
  const hasCar = carPos && Number.isFinite(Number(carPos.lat)) && Number.isFinite(Number(carPos.lng));
  const hasPlace = placePos && Number.isFinite(Number(placePos.lat)) && Number.isFinite(Number(placePos.lng));
  if (!hasCar || !hasPlace) return { reject: false, reason: '', side: 'center', distM: null, relDeg: null };

  const cPt = { lat: Number(carPos.lat), lng: Number(carPos.lng) };
  const pPt = { lat: Number(placePos.lat), lng: Number(placePos.lng) };
  const distM = haversineApproxM(cPt.lat, cPt.lng, pPt.lat, pPt.lng);
  if (rankNum <= 2) {
    const isHwy = roadTier === 'highway';
    const maxElevM = isHwy ? 70 : 160, maxDistM = isHwy ? 550 : 1200;
    const cEl = carElevM != null ? Number(carElevM) : NaN, pEl = placeElevM != null ? Number(placeElevM) : NaN;
    if (Number.isFinite(cEl) && Number.isFinite(pEl) && Math.abs(pEl - cEl) > maxElevM) {
      return { reject: true, reason: 'elev', side: 'center', distM, relDeg: null };
    }
    if (distM > maxDistM) return { reject: true, reason: 'dist', side: 'center', distM, relDeg: null };
  }
  const crs = courseDeg != null ? Number(courseDeg) : NaN;
  if (rankNum >= 3 || !Number.isFinite(crs) || distM < 120) {
    return { reject: false, reason: '', side: 'center', distM, relDeg: null };
  }
  const relDeg = ((((forwardBearingDeg(cPt, pPt) - crs) % 360) + 540) % 360) - 180;
  const absRel = Math.abs(relDeg);
  const side = (absRel <= 22 || absRel >= 158) ? 'center' : (relDeg < 0 ? 'left' : 'right');
  return { reject: false, reason: '', side, distM, relDeg };
}
