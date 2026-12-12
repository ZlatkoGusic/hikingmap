// ViaPeak — Route elevation profile, trail grade calculation & slope-colored polyline runs
import { sliceRemainingRoute } from './route-geometry.js';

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
