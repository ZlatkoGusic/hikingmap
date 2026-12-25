// ViaPeak — Active Navigation Pure Math: Route Prep, Immutable Reverse & Loop-Safe Snap (Level 0)
import { haversineApproxM } from './geo.js';

const ELEV_NOISE_M = 3;
const LOOP_GAP_M = 150;
const LOOP_MIN_DIST_M = 600;
const LOOP_GUARD_RATIO = 0.55;
const LOOP_TAIL_RATIO = 0.85;
const LOCAL_BACK_M = 250;
const LOCAL_AHEAD_M = 800;
const DEG_TO_RAD = Math.PI / 180;

const PROFILE_CFG = {
  trail: { enterM: 40, exitM: 25, arriveM: 25, baseMps: 1.05, maxSpeedMps: 15, climbMph: 420 },
  foot:  { enterM: 40, exitM: 25, arriveM: 25, baseMps: 1.25, maxSpeedMps: 15, climbMph: 500 },
  car:   { enterM: 75, exitM: 45, arriveM: 45, baseMps: 13.8, maxSpeedMps: 55, climbMph: 0 }
};

export function normActiveNavProfile(profile) {
  const p = String(profile || 'trail').toLowerCase();
  if (p === 'car' || p === 'auto') return 'car';
  if (p === 'foot' || p === 'pjeske' || p === 'pješke') return 'foot';
  return 'trail';
}

export function getActiveNavProfileCfg(profile) {
  return PROFILE_CFG[normActiveNavProfile(profile)];
}

export function toNavLatLng(p) {
  if (!p) return null;
  const lat = Number(Array.isArray(p) ? p[0] : p.lat);
  const lng = Number(Array.isArray(p) ? p[1] : p.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export function navDistM(a, b) {
  if (!a || !b) return 0;
  return haversineApproxM(a.lat, a.lng, b.lat, b.lng);
}

export function navBearingDeg(a, b) {
  if (!a || !b) return 0;
  const p1 = a.lat * DEG_TO_RAD, p2 = b.lat * DEG_TO_RAD;
  const dl = (b.lng - a.lng) * DEG_TO_RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) / DEG_TO_RAD) + 360) % 360;
}

export function estimateNavBaseSec(distM, ascM, profile, basePaceMps) {
  const pf = normActiveNavProfile(profile);
  const cfg = PROFILE_CFG[pf];
  const d = Math.max(0, Number(distM) || 0);
  const a = Math.max(0, Number(ascM) || 0);
  const pace = Number.isFinite(basePaceMps) && basePaceMps > 0.1 ? basePaceMps : cfg.baseMps;
  if (pf === 'car') return d / pace;
  return (d / pace) + (cfg.climbMph > 0 ? (a / cfg.climbMph) * 3600 : 0);
}

function computeGainLossArrays(elevations) {
  const n = elevations.length;
  const cumAsc = new Array(n).fill(0);
  const cumDesc = new Array(n).fill(0);
  let ref = null, up = 0, dn = 0;
  for (let i = 0; i < n; i++) {
    const e = elevations[i];
    if (Number.isFinite(e)) {
      if (ref === null) ref = e;
      else if (Math.abs(e - ref) >= ELEV_NOISE_M) {
        if (e > ref) up += e - ref;
        else dn += ref - e;
        ref = e;
      }
    }
    cumAsc[i] = up;
    cumDesc[i] = dn;
  }
  return { cumAsc, cumDesc, totalAscentM: Math.round(up), totalDescentM: Math.round(dn) };
}

function projectPointOnSeg(a, b, p) {
  const cosLat = Math.cos(((a.lat + b.lat) * 0.5) * DEG_TO_RAD);
  const ax = a.lng * cosLat, ay = a.lat;
  const bx = b.lng * cosLat, by = b.lat;
  const px = p.lng * cosLat, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 1e-18 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  const lat = a.lat + (b.lat - a.lat) * t;
  const lng = a.lng + (b.lng - a.lng) * t;
  return { lat, lng, t, distM: navDistM(p, { lat, lng }) };
}

export function prepareNavRoute(pts, elevations = null, profile = 'trail', plannedDurSec = null) {
  const pf = normActiveNavProfile(profile);
  const cfg = PROFILE_CFG[pf];
  const cleanPts = [];
  const cleanElev = [];
  let validElevCount = 0;

  if (Array.isArray(pts)) {
    for (let i = 0; i < pts.length; i++) {
      const ll = toNavLatLng(pts[i]);
      if (!ll) continue;
      cleanPts.push(ll);
      const rawE = Array.isArray(elevations)
        ? elevations[i]
        : (pts[i] && pts[i].alt != null ? pts[i].alt : (pts[i] && pts[i].ele != null ? pts[i].ele : null));
      const eNum = rawE === null || rawE === undefined || rawE === '' ? NaN : Number(rawE);
      if (Number.isFinite(eNum)) { cleanElev.push(eNum); validElevCount++; }
      else cleanElev.push(null);
    }
  }

  const n = cleanPts.length;
  const cumDistM = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    cumDistM[i] = cumDistM[i - 1] + navDistM(cleanPts[i - 1], cleanPts[i]);
  }
  const totalDistM = n > 0 ? cumDistM[n - 1] : 0;
  const hasElev = validElevCount >= 2;
  const elevOut = hasElev ? cleanElev.slice() : null;
  const { cumAsc, cumDesc, totalAscentM, totalDescentM } = hasElev
    ? computeGainLossArrays(cleanElev)
    : { cumAsc: new Array(n).fill(0), cumDesc: new Array(n).fill(0), totalAscentM: 0, totalDescentM: 0 };

  const startToEndM = n >= 2 ? navDistM(cleanPts[0], cleanPts[n - 1]) : 0;
  const isLoop = n >= 4 && totalDistM > LOOP_MIN_DIST_M && startToEndM < LOOP_GAP_M;

  let basePaceMps = cfg.baseMps;
  const pDur = Number(plannedDurSec);
  let plannedSec = estimateNavBaseSec(totalDistM, totalAscentM, pf, cfg.baseMps);
  if (Number.isFinite(pDur) && pDur > 0 && totalDistM > 0) {
    plannedSec = pDur;
    const climbSec = pf !== 'car' && cfg.climbMph > 0 ? (totalAscentM / cfg.climbMph) * 3600 : 0;
    const flatBudget = Math.max(pDur * 0.45, pDur - climbSec);
    basePaceMps = Math.max(0.4, Math.min(cfg.maxSpeedMps, totalDistM / flatBudget));
  }

  return {
    profile: pf,
    pts: cleanPts,
    elevations: elevOut,
    hasElev,
    cumDistM,
    cumAsc,
    cumDesc,
    totalDistM,
    totalAscentM,
    totalDescentM,
    startToEndM,
    isLoop,
    basePaceMps,
    plannedDurSec: Math.round(plannedSec)
  };
}

export function reverseNavRoute(route, prevProgressM = null) {
  if (!route || !Array.isArray(route.pts)) return null;
  const revPts = route.pts.slice().reverse().map((p) => ({ lat: p.lat, lng: p.lng }));
  const revElev = Array.isArray(route.elevations) ? route.elevations.slice().reverse() : null;
  const reversed = prepareNavRoute(revPts, revElev, route.profile, route.plannedDurSec);
  const nextProgressM = Number.isFinite(prevProgressM)
    ? Math.max(0, Math.min(reversed.totalDistM, reversed.totalDistM - prevProgressM))
    : null;
  return { route: reversed, prevProgressM: nextProgressM };
}

export function snapToNavRoute(route, pos, prevProgressM = null, accuracyM = null) {
  const p = toNavLatLng(pos);
  if (!route || !Array.isArray(route.pts) || route.pts.length < 2 || !p) {
    return {
      progressM: 0, remainingM: route ? route.totalDistM || 0 : 0, distToRouteM: Infinity,
      nearestPt: route && route.pts && route.pts[0] ? { ...route.pts[0] } : null,
      returnBearingDeg: 0, segIdx: 0, remainingAscentM: 0, remainingDescentM: 0
    };
  }

  const { pts, cumDistM, cumAsc, cumDesc, totalDistM, isLoop, hasElev, profile } = route;
  const cfg = getActiveNavProfileCfg(profile);
  const n = pts.length;
  const isInitial = !Number.isFinite(prevProgressM);

  const scanRange = (minProg, maxProg, forbidLoopTail) => {
    let best = null;
    for (let i = 0; i < n - 1; i++) {
      const segStart = cumDistM[i];
      const segEnd = cumDistM[i + 1];
      if (segEnd < minProg || segStart > maxProg) continue;
      const proj = projectPointOnSeg(pts[i], pts[i + 1], p);
      const prog = segStart + (segEnd - segStart) * proj.t;
      if (forbidLoopTail && prog > totalDistM * LOOP_TAIL_RATIO) continue;
      if (!best || proj.distM < best.distM - 0.25 || (Math.abs(proj.distM - best.distM) <= 0.25 && prog < best.progressM)) {
        best = { segIdx: i, t: proj.t, progressM: prog, distM: proj.distM, nearestPt: { lat: proj.lat, lng: proj.lng } };
      }
    }
    return best;
  };

  let best = null;
  if (isInitial) {
    best = scanRange(0, totalDistM, false);
    if (isLoop && best && best.progressM > totalDistM * LOOP_TAIL_RATIO) {
      const dStart = navDistM(p, pts[0]);
      if (dStart <= LOOP_GAP_M || dStart <= best.distM + 40) {
        const startCand = scanRange(0, Math.min(totalDistM * 0.2, 400), false);
        if (startCand && startCand.distM <= best.distM + 40) best = startCand;
      }
    }
  } else {
    const lo = Math.max(0, prevProgressM - LOCAL_BACK_M);
    const hi = Math.min(totalDistM, prevProgressM + LOCAL_AHEAD_M);
    best = scanRange(lo, hi, false);
    if (!best || best.distM > cfg.enterM * 2.5) {
      const forbidTail = isLoop && prevProgressM < totalDistM * LOOP_GUARD_RATIO;
      const glob = scanRange(0, totalDistM, forbidTail);
      if (glob && (!best || glob.distM < best.distM)) best = glob;
    }
  }

  if (!best) best = { segIdx: 0, t: 0, progressM: 0, distM: navDistM(p, pts[0]), nearestPt: { ...pts[0] } };
  const idx = best.segIdx;
  const remAsc = hasElev
    ? Math.max(0, Math.round(cumAsc[n - 1] - (cumAsc[idx] + (cumAsc[idx + 1] - cumAsc[idx]) * best.t)))
    : 0;
  const remDesc = hasElev
    ? Math.max(0, Math.round(cumDesc[n - 1] - (cumDesc[idx] + (cumDesc[idx + 1] - cumDesc[idx]) * best.t)))
    : 0;

  return {
    progressM: best.progressM,
    remainingM: Math.max(0, totalDistM - best.progressM),
    distToRouteM: best.distM,
    nearestPt: best.nearestPt,
    returnBearingDeg: navBearingDeg(p, best.nearestPt),
    segIdx: idx,
    remainingAscentM: remAsc,
    remainingDescentM: remDesc,
    accuracyM: Number.isFinite(accuracyM) && accuracyM > 0 ? accuracyM : null
  };
}
