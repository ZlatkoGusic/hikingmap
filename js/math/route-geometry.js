// ViaPeak — Route elevation profile, slope coloring, screen-space route snap & rerouting
import { haversineApproxM } from './geo.js';

/**
 * Sanitizes elevation samples and computes Y-axis scaling and normalized plot points
 * so elevation charts are never squashed by null/NaN values or cramped heights.
 */
export function computeElevationProfile(rawElev, opts) {
  if (!Array.isArray(rawElev)) return null;
  const values = [];
  for (let i = 0; i < rawElev.length; i++) {
    const v = rawElev[i];
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) values.push(n);
  }
  if (values.length < 2) return null;

  let min = Infinity;
  let max = -Infinity;
  let maxIdx = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) {
      max = values[i];
      maxIdx = i;
    }
  }
  const rawSpan = max - min;
  const minSpan = (opts && Number(opts.minSpan)) || 20;
  let yMin;
  let yMax;
  if (rawSpan < minSpan) {
    const mid = (min + max) / 2;
    yMin = Math.floor(mid - minSpan / 2);
    yMax = Math.ceil(mid + minSpan / 2);
  } else {
    const pad = Math.max(4, rawSpan * 0.08);
    yMin = Math.floor(min - pad);
    yMax = Math.ceil(max + pad);
  }
  const ySpan = Math.max(1, yMax - yMin);
  const yMid = Math.round((yMin + yMax) / 2);
  const points = values.map((v, i) => ({
    xNorm: i / (values.length - 1),
    yNorm: (v - yMin) / ySpan,
    elev: v
  }));
  return { values, min, max, maxIdx, yMin, yMid, yMax, ySpan, points };
}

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
 * Computes smoothed local trail grade (%) over a forward lookahead window (default 80 m)
 * using interpolated route altitudes, avoiding single-point GPS/DEM noise.
 * Returns { pct, level, arrow, label } or null when elevation data is unavailable.
 */
export function calcRouteSlopePct(pts, cumD, doneD, windowM) {
  if (!Array.isArray(pts) || !(Array.isArray(cumD) || ArrayBuffer.isView(cumD)) || pts.length < 2 || cumD.length !== pts.length) return null;
  const totalD = Number(cumD[cumD.length - 1]);
  if (!Number.isFinite(totalD) || totalD < 10) return null;
  const win = Math.max(20, Number(windowM) || 80);
  const curD = Math.max(0, Math.min(totalD, Number(doneD) || 0));

  let d0 = curD;
  let d1 = Math.min(totalD, curD + win);
  if (d1 - d0 < 15) {
    d1 = totalD;
    d0 = Math.max(0, totalD - win);
  }
  const span = d1 - d0;
  if (span < 10) return null;

  const altAt = targetD => {
    if (targetD <= cumD[0]) return pts[0] && Number.isFinite(Number(pts[0].alt)) ? Number(pts[0].alt) : null;
    if (targetD >= totalD) {
      const last = pts[pts.length - 1];
      return last && Number.isFinite(Number(last.alt)) ? Number(last.alt) : null;
    }
    let lo = 0, hi = cumD.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumD[mid] <= targetD) lo = mid; else hi = mid;
    }
    const a0 = pts[lo] && pts[lo].alt != null ? Number(pts[lo].alt) : NaN;
    const a1 = pts[hi] && pts[hi].alt != null ? Number(pts[hi].alt) : NaN;
    if (!Number.isFinite(a0) && !Number.isFinite(a1)) return null;
    if (!Number.isFinite(a0)) return a1;
    if (!Number.isFinite(a1)) return a0;
    const seg = cumD[hi] - cumD[lo];
    const u = seg > 1e-6 ? (targetD - cumD[lo]) / seg : 0;
    return a0 + u * (a1 - a0);
  };

  const alt0 = altAt(d0);
  const alt1 = altAt(d1);
  if (alt0 == null || alt1 == null) return null;

  const rawPct = ((alt1 - alt0) / span) * 100;
  const pct = Math.max(-60, Math.min(60, Math.round(rawPct)));
  let level = 'flat';
  let arrow = '→';
  if (pct >= 15) { level = 'steep-up'; arrow = '⬆'; }
  else if (pct >= 6) { level = 'up'; arrow = '↗'; }
  else if (pct <= -8) { level = 'steep-down'; arrow = '↘'; }
  else if (pct <= -4) { level = 'flat'; arrow = '↘'; }
  else if (pct >= 3) { level = 'flat'; arrow = '↗'; }

  return {
    pct,
    level,
    arrow,
    label: (pct > 0 ? '+' : '') + pct + '%'
  };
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
 * Maps a smoothed trail gradient (%) to a high-contrast topo-map color:
 * steep up (>=12%): red, up (>=5%): amber, flat (-5..5%): emerald,
 * down (<=-5%): sky cyan, steep down (<=-12%): vivid violet.
 */
export function slopeColorForPct(pct) {
  const p = Number(pct);
  if (!Number.isFinite(p)) return '#00e5ff';
  if (p >= 12) return '#ef4444';
  if (p >= 5) return '#f59e0b';
  if (p <= -12) return '#a855f7';
  if (p <= -5) return '#38bdf8';
  return '#22c55e';
}

/**
 * Builds merged slope-colored polyline runs for the remaining route ahead of `snap`.
 * Uses a smoothed ±35 m elevation window along `cumD` to eliminate noisy DEM jitter
 * and merges consecutive segments sharing the same color into contiguous runs.
 */
export function buildSlopeColoredSegments(pts, cumD, snap) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  const aheadLL = sliceRemainingRoute(pts, snap);
  const hasAlt = Array.isArray(cumD) || ArrayBuffer.isView(cumD)
    ? cumD.length === pts.length && pts.some(p => p && p.alt != null && Number.isFinite(Number(p.alt)))
    : false;
  if (!hasAlt) {
    return aheadLL.length >= 2 ? [{ color: '#00e5ff', latlngs: aheadLL }] : [];
  }

  const n = pts.length;
  const totalD = Number(cumD[n - 1]) || 0;
  const altAt = targetD => {
    if (targetD <= cumD[0]) return pts[0] && pts[0].alt != null ? Number(pts[0].alt) : null;
    if (targetD >= totalD) return pts[n - 1] && pts[n - 1].alt != null ? Number(pts[n - 1].alt) : null;
    let lo = 0, hi = n - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumD[mid] <= targetD) lo = mid; else hi = mid;
    }
    const a0 = pts[lo] && pts[lo].alt != null ? Number(pts[lo].alt) : NaN;
    const a1 = pts[hi] && pts[hi].alt != null ? Number(pts[hi].alt) : NaN;
    if (!Number.isFinite(a0) && !Number.isFinite(a1)) return null;
    if (!Number.isFinite(a0)) return a1;
    if (!Number.isFinite(a1)) return a0;
    const seg = cumD[hi] - cumD[lo];
    const u = seg > 1e-6 ? (targetD - cumD[lo]) / seg : 0;
    return a0 + u * (a1 - a0);
  };

  const pctAtD = midD => {
    let d0 = Math.max(0, midD - 35);
    let d1 = Math.min(totalD, midD + 35);
    if (d1 - d0 < 12) {
      if (d0 === 0) d1 = Math.min(totalD, 24);
      else d0 = Math.max(0, totalD - 24);
    }
    const span = d1 - d0;
    if (span < 4) return 0;
    const a0 = altAt(d0), a1 = altAt(d1);
    if (a0 == null || a1 == null) return 0;
    return ((a1 - a0) / span) * 100;
  };

  // Build distance array aligned 1:1 with aheadLL
  const startIdx = snap && snap.pt && Number.isFinite(snap.pt.lat)
    ? Math.max(0, Math.min(n - 1, (Number.isInteger(snap.idx) ? snap.idx : 0) + 1))
    : 1;
  const dists = [];
  if (snap && snap.pt && Number.isFinite(snap.pt.lat)) {
    dists.push(Number.isFinite(snap.doneD) ? snap.doneD : cumD[Math.max(0, startIdx - 1)]);
    for (let i = startIdx; i < n; i++) dists.push(cumD[i]);
    if (dists.length < 2) dists.push(totalD);
  } else {
    for (let i = 0; i < n; i++) dists.push(cumD[i]);
  }

  const runs = [];
  for (let i = 0; i < aheadLL.length - 1; i++) {
    const midD = (dists[i] + dists[i + 1]) * 0.5;
    const color = slopeColorForPct(pctAtD(midD));
    const prev = runs[runs.length - 1];
    if (prev && prev.color === color) {
      prev.latlngs.push(aheadLL[i + 1]);
    } else {
      runs.push({ color, latlngs: [aheadLL[i], aheadLL[i + 1]] });
    }
  }
  return runs;
}
