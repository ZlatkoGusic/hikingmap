// ViaPeak — Pure Navigation Guards: monotonic snap, arrival lock & wrong-way reroute (Level 1: geo.js only)
import { haversineApproxM, normAngle360, shortestAngleDelta } from './geo.js';

const getLng = (p) => (p && p.lng !== undefined ? Number(p.lng) : Number(p && p.lon));

function buildCumDist(pts) {
  const n = pts.length, cum = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    cum[i] = cum[i - 1] + haversineApproxM(Number(pts[i - 1].lat), getLng(pts[i - 1]), Number(pts[i].lat), getLng(pts[i]));
  }
  return cum;
}

/**
 * Monotonic forward-window route snap with heading awareness:
 * - Rejects backward jumps onto lower overpass/cloverleaf decks.
 * - Accepts legitimate forward tunnel exits (full scan finds forward segment <= 35 m).
 */
export function snapRouteMonotonic(pts, cum, lat, lon, prevProgM = 0, speedMps = null, headingDeg = null, fullSnap = null) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const pLat = Number(lat), pLon = Number(lon);
  if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) return null;

  const n = pts.length;
  const cumArr = (Array.isArray(cum) || ArrayBuffer.isView(cum)) && cum.length === n ? cum : buildCumDist(pts);
  const totalD = Math.max(0, Number(cumArr[n - 1]) || 0);
  const prevProg = Number.isFinite(Number(prevProgM)) ? Math.max(0, Math.min(totalD, Number(prevProgM))) : 0;
  const spd = speedMps != null && Number.isFinite(Number(speedMps)) && Number(speedMps) >= 0 ? Number(speedMps) : null;
  const hasHdg = headingDeg != null && Number.isFinite(Number(headingDeg)) && Number(headingDeg) >= 0 && (spd == null || spd >= 1.5);
  const refHdg = hasHdg ? normAngle360(Number(headingDeg)) : null;

  const ky = 111320, kx = Math.cos((pLat * Math.PI) / 180) * 111320;

  const segBearingAt = (i) => {
    const a = pts[i], aLng = getLng(a);
    let b = pts[Math.min(n - 1, i + 1)];
    for (let k = i + 1; k < n; k++) {
      b = pts[k];
      const dx = (getLng(b) - aLng) * kx, dy = (b.lat - a.lat) * ky;
      if (dx * dx + dy * dy >= 36) break;
    }
    const dx = (getLng(b) - aLng) * kx, dy = (b.lat - a.lat) * ky;
    if (dx * dx + dy * dy < 1e-6) return refHdg != null ? refHdg : 0;
    return normAngle360((Math.atan2(dx, dy) * 180) / Math.PI);
  };

  const scanRange = (i0, i1, penalizeBack) => {
    let best = null;
    for (let i = i0; i <= i1; i++) {
      const a = pts[i], b = pts[i + 1], aLng = getLng(a), bLng = getLng(b);
      const dx = (bLng - aLng) * kx, dy = (b.lat - a.lat) * ky, l2 = dx * dx + dy * dy;
      const px = (pLon - aLng) * kx, py = (pLat - a.lat) * ky;
      const t = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      const doneD = Number(cumArr[i]) + t * Math.max(0, Number(cumArr[i + 1]) - Number(cumArr[i]));
      const segBearing = segBearingAt(i);
      const hdgDelta = refHdg != null ? Math.abs(shortestAngleDelta(refHdg, segBearing)) : null;

      let penalty = 0;
      if (hdgDelta != null) {
        if (hdgDelta > 95) penalty += 65 + (hdgDelta - 95) * 0.8;
        else if (hdgDelta > 55) penalty += (hdgDelta - 55) * 0.4;
      }
      if (penalizeBack && doneD < prevProg - 20) penalty += (prevProg - 20 - doneD) * 0.35;
      const score = d + penalty;
      if (!best || score < best.score) {
        best = {
          idx: i, t, d, score,
          pt: { lat: a.lat + t * (b.lat - a.lat), lng: aLng + t * (bLng - aLng) },
          doneD, remD: Math.max(0, totalD - doneD),
          segBearing: Math.round(segBearing * 10) / 10,
          hdgDelta: hdgDelta != null ? Math.round(hdgDelta * 10) / 10 : null,
          totalD
        };
      }
    }
    return best;
  };

  const backTol = Math.max(45, (spd || 0) * 3);
  const fwdWin = Math.max(280, Math.min(1800, (spd || 0) * 22 + 250));
  const minD = Math.max(0, prevProg - backTol), maxD = Math.min(totalD, prevProg + fwdWin);

  let bestWin = null;
  if (prevProg > 0) {
    let i0 = 0;
    while (i0 < n - 2 && Number(cumArr[i0 + 1]) < minD) i0++;
    let i1 = i0;
    while (i1 < n - 2 && Number(cumArr[i1]) <= maxD) i1++;
    bestWin = scanRange(i0, Math.min(n - 2, i1), true);
  }

  let res = bestWin;
  if (!res || prevProg <= 0 || res.d > 35) {
    const extFull = typeof fullSnap === 'function' ? fullSnap(pts, cumArr, pLat, pLon) : null;
    const full = extFull && Number.isFinite(extFull.doneD) && Number.isFinite(extFull.d)
      ? (() => {
          const sb = extFull.segBearing != null ? extFull.segBearing : segBearingAt(Math.max(0, Math.min(n - 2, extFull.idx || 0)));
          return {
            ...extFull, remD: Math.max(0, totalD - extFull.doneD), segBearing: sb,
            hdgDelta: refHdg != null ? Math.round(Math.abs(shortestAngleDelta(refHdg, sb)) * 10) / 10 : null, totalD
          };
        })()
      : scanRange(0, n - 2, prevProg > 0);
    if (!res) {
      res = full;
    } else if (full) {
      const isForwardTunnelExit = full.doneD >= prevProg - 30 && (full.d <= 35 || full.d + 25 < res.d) && (full.hdgDelta == null || full.hdgDelta <= 95);
      if (prevProg <= 0 || isForwardTunnelExit || (res.d > 45 && full.d + 25 < res.d && full.doneD >= prevProg - backTol)) {
        res = full;
      }
    }
  }

  if (!res) return null;
  return {
    idx: res.idx, t: res.t, d: res.d, pt: res.pt,
    doneD: res.doneD, remD: res.remD, segBearing: res.segBearing,
    hdgDelta: res.hdgDelta, totalD, monotonic: res.doneD >= prevProg - backTol
  };
}

/**
 * Evaluates destination arrival & off-route suppression:
 * - Permanent arrival lock once `wasDone` is true.
 * - Highway fast-pass guard (>= 25 km/h at 31–65 m does NOT trigger arrival).
 * - Slow parking arrival (< 25 km/h within 65 m of pin at pct >= 80%).
 */
export function evaluateNavArrival(opts = {}) {
  if (opts && opts.wasDone) return { arrived: true, suppressOffRoute: true, reason: 'locked' };
  const prof = (opts && opts.prof) || 'trail';
  const numOr = (v, fb) => (v != null && Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : fb);
  const rem = numOr(opts && opts.remD, Infinity);
  const dRoute = numOr(opts && opts.distToRoute, Infinity);
  const dDest = numOr(opts && opts.distToDest, Infinity);
  const dEnd = numOr(opts && opts.distToRouteEnd, Infinity);
  const tot = numOr(opts && opts.totalDist, 0);
  const pct = opts && opts.pct != null && Number.isFinite(Number(opts.pct))
    ? Number(opts.pct)
    : (tot > 0 && Number.isFinite(rem) ? Math.max(0, Math.min(100, (1 - rem / tot) * 100)) : 0);
  const spd = opts && opts.speedMps != null && Number.isFinite(Number(opts.speedMps)) && Number(opts.speedMps) >= 0
    ? Number(opts.speedMps) : null;

  if (prof !== 'car') {
    const reached = (rem <= 25 && pct >= 85) || dDest <= 22 || (dEnd <= 25 && pct >= 85);
    return reached
      ? { arrived: true, suppressOffRoute: true, reason: 'trail_arrived' }
      : { arrived: false, suppressOffRoute: false, reason: 'in_progress' };
  }
  if (dDest <= 30 || (rem <= 30 && dRoute <= 35 && pct >= 80) || (dEnd <= 30 && pct >= 80)) {
    return { arrived: true, suppressOffRoute: true, reason: 'car_direct' };
  }
  const isSlow = spd == null || spd < 7.0;
  if (isSlow && pct >= 80 && (dDest <= 65 || (dEnd <= 55 && rem <= 80))) {
    return { arrived: true, suppressOffRoute: true, reason: 'car_parking' };
  }
  if (!isSlow && (dDest <= 80 || dEnd <= 80)) {
    return { arrived: false, suppressOffRoute: false, reason: 'passing_fast' };
  }
  return { arrived: false, suppressOffRoute: false, reason: 'in_progress' };
}

/**
 * Decides whether sustained opposite-direction driving on a car route triggers
 * automatic rerouting (guarded against tunnel/poor GPS > 35 m and slow maneuvers).
 */
export function shouldTriggerWrongWayReroute(opts = {}) {
  const o = opts || {};
  if (o.prof !== 'car' || o.atEnd) return { trigger: false, wrongWay: false, reason: 'ineligible' };
  const accM = o.accM != null && Number.isFinite(Number(o.accM)) && Number(o.accM) > 0 ? Number(o.accM) : null;
  if (accM != null && accM > 35) return { trigger: false, wrongWay: false, reason: 'poor_gps' };
  const spd = o.speedMps != null && Number.isFinite(Number(o.speedMps)) ? Number(o.speedMps) : 0;
  if (spd < 4.2) return { trigger: false, wrongWay: false, reason: 'too_slow' };
  const delta = o.hdgDelta != null && Number.isFinite(Number(o.hdgDelta)) ? Math.abs(Number(o.hdgDelta)) : 0;
  if (delta < 135) return { trigger: false, wrongWay: false, reason: 'aligned' };
  const distToRoute = o.distToRoute != null && Number.isFinite(Number(o.distToRoute)) ? Number(o.distToRoute) : 0;
  if (distToRoute > 45) return { trigger: false, wrongWay: true, reason: 'already_off_route' };
  const wrongWayMs = Number.isFinite(Number(o.wrongWayMs)) ? Number(o.wrongWayMs) : 0;
  if (wrongWayMs < 4000) return { trigger: false, wrongWay: true, reason: 'confirming' };
  const sinceLast = o.sinceLastRerouteMs != null && Number.isFinite(Number(o.sinceLastRerouteMs)) ? Number(o.sinceLastRerouteMs) : Infinity;
  if (sinceLast < 12000) return { trigger: false, wrongWay: true, reason: 'cooldown' };
  return { trigger: true, wrongWay: true, reason: 'wrong_way' };
}
