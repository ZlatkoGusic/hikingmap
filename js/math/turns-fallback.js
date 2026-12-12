// ViaPeak — Fallback GPX turn detection, multi-segment turn merging & turn resolution
import { turnLabelFor } from './turns-parse.js';

/**
 * Conservative fallback turn detector for imported raw GPX files that lack router
 * junction metadata. Suppresses serpentines / alternating switchbacks and only flags
 * clear directional changes (>= 55 deg) spaced >= 80 m apart.
 */
export function extractFallbackTurns(pts, cumD) {
  if (!Array.isArray(pts) || !(Array.isArray(cumD) || ArrayBuffer.isView(cumD)) || pts.length < 5 || cumD.length !== pts.length) {
    return [];
  }
  const n = pts.length;
  const totalD = Number(cumD[n - 1]);
  if (!Number.isFinite(totalD) || totalD < 120) return [];

  const brgBetween = (a, b) => {
    const r = Math.PI / 180;
    const dLng = (b.lng - a.lng) * r;
    const lat1 = a.lat * r, lat2 = b.lat * r;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };

  const idxAtDist = (startIdx, deltaM) => {
    const target = cumD[startIdx] + deltaM;
    let i = startIdx;
    if (deltaM < 0) {
      while (i > 0 && cumD[i] > target) i--;
    } else {
      while (i < n - 1 && cumD[i] < target) i++;
    }
    return i;
  };

  const raw = [];
  for (let i = 1; i < n - 1; i++) {
    const dHere = cumD[i];
    if (dHere < 35 || totalD - dHere < 35) continue;
    const iPrev = idxAtDist(i, -28);
    const iNext = idxAtDist(i, 28);
    if (iPrev === i || iNext === i) continue;
    const b1 = brgBetween(pts[iPrev], pts[i]);
    const b2 = brgBetween(pts[i], pts[iNext]);
    const delta = (((b2 - b1) % 360) + 540) % 360 - 180; // + right, - left
    if (Math.abs(delta) >= 55) {
      raw.push({ ptIdx: i, d: dHere, delta });
    }
  }
  if (!raw.length) return [];

  // Cluster nearby vertices of the same bend and pick the peak angle
  const peaks = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    const prev = peaks[peaks.length - 1];
    if (prev && cur.d - prev.d < 45 && Math.sign(cur.delta) === Math.sign(prev.delta)) {
      if (Math.abs(cur.delta) > Math.abs(prev.delta)) peaks[peaks.length - 1] = cur;
    } else {
      peaks.push(cur);
    }
  }

  // Suppress alternating serpentine / switchback pairs (opposite turns close together)
  const drop = new Set();
  for (let i = 0; i < peaks.length - 1; i++) {
    const a = peaks[i], b = peaks[i + 1];
    if (Math.sign(a.delta) !== Math.sign(b.delta) && b.d - a.d <= 125) {
      const bothHairpin = Math.abs(a.delta) >= 95 && Math.abs(b.delta) >= 95;
      const closeSCurve = b.d - a.d <= 85 && Math.abs(a.delta) < 85 && Math.abs(b.delta) < 85;
      if (bothHairpin || closeSCurve) {
        drop.add(i);
        drop.add(i + 1);
      }
    }
  }

  const out = [];
  let lastD = -Infinity;
  for (let i = 0; i < peaks.length; i++) {
    if (drop.has(i)) continue;
    const p = peaks[i];
    if (p.d - lastD < 80) continue;
    lastD = p.d;
    const absA = Math.abs(p.delta);
    const right = p.delta > 0;
    const type = absA >= 120
      ? (right ? 'sharp-right' : 'sharp-left')
      : (right ? 'right' : 'left');
    out.push({
      ptIdx: p.ptIdx,
      type,
      label: turnLabelFor(type, 0),
      exitNo: 0,
      name: ''
    });
  }
  return out;
}

/**
 * Merges per-segment junction turns across multi-waypoint route segments (A -> B -> C)
 * using exact point-array offsets matching `rSegs.flatMap(s => s.pts)`.
 */
export function mergeSegmentTurns(segs) {
  if (!Array.isArray(segs) || !segs.length) return [];
  const out = [];
  let offset = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const len = s && Array.isArray(s.pts) ? s.pts.length : 0;
    if (s && Array.isArray(s.turns) && len > 0) {
      for (let j = 0; j < s.turns.length; j++) {
        const t = s.turns[j];
        if (!t || !Number.isInteger(t.ptIdx)) continue;
        const idx = offset + t.ptIdx;
        if (out.length && out[out.length - 1].ptIdx === idx) continue;
        const merged = {
          ptIdx: idx,
          type: t.type,
          label: t.label || turnLabelFor(t.type, t.exitNo),
          exitNo: t.exitNo || 0,
          name: t.name || ''
        };
        if (t.exitAngleDeg != null && Number.isFinite(Number(t.exitAngleDeg))) {
          merged.exitAngleDeg = Number(t.exitAngleDeg);
        }
        if (Array.isArray(t.lanes) && t.lanes.length >= 2) {
          merged.lanes = t.lanes;
        }
        out.push(merged);
      }
    }
    offset += len;
  }
  return out;
}

/**
 * Resolves route turn instructions: uses router-provided turns when present,
 * and falls back to geometry-based junction detection when router turns are
 * missing or empty (e.g. mountain singletracks with no BRouter voicehints).
 */
export function resolveNavTurns(rawTurns, pts, cumD) {
  if (Array.isArray(rawTurns) && rawTurns.length > 0) return rawTurns;
  return extractFallbackTurns(pts, cumD);
}
