// ViaPeak — Screen-space route snap, remaining route slicing & off-route rerouting
import { haversineApproxM } from './geo.js';

/**
 * Finds the closest magnetic snap point along candidate route polylines in screen space.
 * Prefers non-selected alternative trails ('alt') over the active trail ('selected')
 * when both are within thresholdPx.
 */
export function findBestRouteSnap(crossPt, candidates, thresholdPx) {
  if (!crossPt || !Array.isArray(candidates) || !candidates.length) return null;
  const limit = thresholdPx != null ? Number(thresholdPx) : 24;
  const cx = Number(crossPt.x), cy = Number(crossPt.y);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;

  let bestAlt = null;
  let bestSel = null;

  for (const cand of candidates) {
    if (!cand || !Array.isArray(cand.points) || cand.points.length === 0) continue;
    const pts = cand.points;
    let candBest = null;

    if (pts.length === 1) {
      const p = pts[0];
      const d = Math.hypot(cx - p.x, cy - p.y);
      if (d < limit) {
        candBest = { distPx: d, point: { x: p.x, y: p.y, lat: p.lat, lng: p.lng } };
      }
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        let t = lenSq > 1e-6 ? ((cx - a.x) * dx + (cy - a.y) * dy) / lenSq : 0;
        t = Math.max(0, Math.min(1, t));
        const px = a.x + t * dx;
        const py = a.y + t * dy;
        const d = Math.hypot(cx - px, cy - py);
        if (d < limit && (!candBest || d < candBest.distPx)) {
          candBest = {
            distPx: d,
            point: {
              x: px,
              y: py,
              lat: a.lat + t * (b.lat - a.lat),
              lng: a.lng + t * (b.lng - a.lng)
            }
          };
        }
      }
    }

    if (!candBest) continue;
    const hit = {
      kind: cand.kind === 'alt' ? 'alt' : 'selected',
      altIdx: cand.altIdx != null ? cand.altIdx : null,
      distPx: candBest.distPx,
      point: candBest.point
    };
    if (hit.kind === 'alt') {
      if (!bestAlt || hit.distPx < bestAlt.distPx) bestAlt = hit;
    } else {
      if (!bestSel || hit.distPx < bestSel.distPx) bestSel = hit;
    }
  }

  return bestAlt || bestSel || null;
}

/**
 * Returns the index of the closest screen-space point to tapPt within maxDistPx,
 * or -1 when no point is within range.
 */
export function findNearestPointIdx(tapPt, screenPts, maxDistPx) {
  if (!tapPt || !Array.isArray(screenPts) || !screenPts.length) return -1;
  const tx = Number(tapPt.x), ty = Number(tapPt.y);
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return -1;
  const limit = Number.isFinite(Number(maxDistPx)) && Number(maxDistPx) > 0 ? Number(maxDistPx) : 28;
  let bestIdx = -1;
  let bestD = limit;
  for (let i = 0; i < screenPts.length; i++) {
    const p = screenPts[i];
    if (!p) continue;
    const px = Number(p.x), py = Number(p.y);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    const d = Math.hypot(px - tx, py - ty);
    if (d <= bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Slices a route polyline starting at the snapped projection point so the passed
 * trail behind the user disappears and only the ahead route to the finish remains.
 */
export function sliceRemainingRoute(pts, snap) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  if (!snap || !snap.pt || !Number.isFinite(snap.pt.lat) || !Number.isFinite(snap.pt.lng)) {
    return pts.map(p => [p.lat, p.lng]);
  }
  const n = pts.length;
  const startIdx = Math.max(0, Math.min(n - 1, (Number.isInteger(snap.idx) ? snap.idx : 0) + 1));
  const out = [[snap.pt.lat, snap.pt.lng]];
  for (let i = startIdx; i < n; i++) {
    out.push([pts[i].lat, pts[i].lng]);
  }
  if (out.length < 2) {
    const last = pts[n - 1];
    out.push([last.lat, last.lng]);
  }
  return out;
}

/**
 * Decides whether automatic off-route rerouting should fire.
 * Only enabled for Car profile; Trail and Foot keep the original planned route
 * untouched and display a direct red dashed bearing line back to the route.
 */
export function shouldTriggerReroute(state) {
  if (!state || !state.isRouteNav || !state.isOnline || state.inFlight || state.atEnd) return false;
  if (state.profile !== 'car') return false;
  const accM = Number(state.accuracyM);
  const minOffM = Number.isFinite(accM) && accM > 0
    ? Math.max(45, Math.min(110, Math.round(accM * 1.15)))
    : 45;
  const holdMs = state.inRoundabout ? 5000 : 3000;
  const cooldownMs = 10000;
  if (!(Number(state.offTrailDistM) > minOffM)) return false;
  const nowMs = Number(state.nowMs) || 0;
  const sinceMs = Number(state.offTrailSinceMs) || 0;
  if (!sinceMs || nowMs - sinceMs < holdMs) return false;
  const lastMs = Number(state.lastRerouteMs) || 0;
  if (lastMs > 0) {
    const elapsed = nowMs - lastMs;
    if (elapsed < cooldownMs) return false;
    const movedM = Number(state.lastRerouteDistFromPosM);
    if (Number.isFinite(movedM) && movedM < 20 && elapsed < cooldownMs * 3) return false;
  }
  return true;
}

/**
 * Picks the best target point for off-route rerouting:
 * - Car (non-loop): routes directly to the final destination for optimal road turn-by-turn.
 * - Hiking / Foot / Loop: routes back onto a smart ahead rejoin point on the planned trail
 *   and preserves the remaining planned route afterward.
 */
export function pickRerouteTarget(rt, snap, profile) {
  if (!rt || !Array.isArray(rt.pts) || rt.pts.length < 2) return null;
  const pts = rt.pts;
  const n = pts.length;
  const dest = pts[n - 1];
  const doneD = snap && Number.isFinite(snap.doneD) ? snap.doneD : 0;
  const offD = snap && Number.isFinite(snap.d) ? snap.d : 60;
  const totalD = Number(rt.totalD) || 0;
  const isCar = profile === 'car';
  const startToEndM = haversineApproxM(pts[0].lat, pts[0].lng, dest.lat, dest.lng);
  const isLoop = startToEndM < 400 && doneD < totalD * 0.65;

  if (isCar && !isLoop) {
    return { mode: 'to-dest', target: dest, rejoinIdx: n - 1 };
  }

  const lookaheadM = isCar ? 350 : Math.min(240, Math.max(90, offD * 1.4));
  const targetD = doneD + lookaheadM;
  if (targetD >= totalD - 80 || !rt.cumD || rt.cumD.length !== n) {
    return { mode: 'to-dest', target: dest, rejoinIdx: n - 1 };
  }
  let rejoinIdx = Math.max(1, (snap && Number.isInteger(snap.idx) ? snap.idx + 1 : 1));
  while (rejoinIdx < n - 1 && rt.cumD[rejoinIdx] < targetD) rejoinIdx++;
  if (rejoinIdx >= n - 1) {
    return { mode: 'to-dest', target: dest, rejoinIdx: n - 1 };
  }
  return { mode: 'rejoin', target: pts[rejoinIdx], rejoinIdx };
}

/**
 * Splices a newly computed connector segment back onto the remaining tail of an
 * existing route, shifting remaining turn-by-turn indices accurately.
 */
export function spliceRerouteTail(connectorSeg, oldRt, rejoinIdx, mode) {
  const connPts = connectorSeg && Array.isArray(connectorSeg.pts) ? connectorSeg.pts : [];
  const connTurns = connectorSeg && Array.isArray(connectorSeg.turns) ? connectorSeg.turns : [];
  if (mode !== 'rejoin' || !oldRt || !Array.isArray(oldRt.pts) || !Number.isInteger(rejoinIdx) || rejoinIdx >= oldRt.pts.length - 1) {
    return { pts: connPts.slice(), turns: connTurns.slice() };
  }
  const tailPts = oldRt.pts.slice(rejoinIdx + 1);
  const pts = connPts.concat(tailPts);
  const shift = connPts.length - (rejoinIdx + 1);
  const turns = connTurns.slice();
  if (Array.isArray(oldRt.turns)) {
    for (let i = 0; i < oldRt.turns.length; i++) {
      const t = oldRt.turns[i];
      if (!t || !Number.isInteger(t.ptIdx) || t.ptIdx <= rejoinIdx) continue;
      const newIdx = t.ptIdx + shift;
      if (newIdx >= 1 && newIdx < pts.length - 1) {
        turns.push({ ...t, ptIdx: newIdx });
      }
    }
  }
  return { pts, turns };
}

/**
 * Selects a trustworthy GPS driving heading (0..359) for live car rerouting.
 * Never falls back to magnetic compass; returns null when stopped/slow (< 2.5 m/s),
 * course is stale (> 5000 ms), or GPS accuracy is poor (> 45 m).
 */
export function selectCarRerouteHeading(opts) {
  if (!opts || typeof opts !== 'object') return null;
  const rawCourse = opts.courseDeg;
  if (rawCourse === null || rawCourse === undefined || rawCourse === '') return null;
  const course = Number(rawCourse);
  const speed = opts.speedMps !== null && opts.speedMps !== undefined && opts.speedMps !== '' ? Number(opts.speedMps) : NaN;
  const age = opts.courseAgeMs !== null && opts.courseAgeMs !== undefined && opts.courseAgeMs !== '' ? Number(opts.courseAgeMs) : NaN;
  if (!Number.isFinite(course) || !Number.isFinite(speed) || speed < 2.5) return null;
  if (!Number.isFinite(age) || age < 0 || age > 5000) return null;
  const hasAcc = opts.accuracyM !== null && opts.accuracyM !== undefined && opts.accuracyM !== '';
  if (hasAcc) {
    const acc = Number(opts.accuracyM);
    if (!Number.isFinite(acc) || acc <= 0 || acc > 45) return null;
  }
  return ((Math.round(course) % 360) + 360) % 360;
}

function normLatLng(p) {
  if (!p) return null;
  if (Array.isArray(p) && p.length >= 2) {
    const lat = Number(p[0]), lng = Number(p[1]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  if (typeof p === 'object') {
    const lat = Number(p.lat);
    const lng = Number(p.lng !== undefined ? p.lng : p.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  return null;
}

/**
 * Picks the forward rejoin target along the trail (snap.aim, ~40m ahead) for pedestrian
 * off-trail return guidance, falling back cleanly to perpendicular snap.pt when aim is absent.
 */
export function pickTrailReturnTarget(me, snap) {
  if (!snap || typeof snap !== 'object') return null;
  const pt = normLatLng(snap.pt);
  const aim = normLatLng(snap.aim);
  if (!aim) return pt;
  const pos = normLatLng(me);
  if (pos && pt) {
    const dPt = haversineApproxM(pos.lat, pos.lng, pt.lat, pt.lng);
    const dAim = haversineApproxM(pos.lat, pos.lng, aim.lat, aim.lng);
    if (Number.isFinite(dPt) && Number.isFinite(dAim) && dAim > dPt + 120) return pt;
  }
  return aim;
}
