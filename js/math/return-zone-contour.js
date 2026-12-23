// ViaPeak — Real-Time Marching Squares Isochrone Extraction, RDP Simplification & RFC 7946 Spotlight
// Pure ESM math module: 0 DOM/window/storage/fetch, 0 top-level await.
import { buildSpotlightPolygon } from './radius-present.js';

// Standard 16-case Marching Squares lookup (edges: 0=top, 1=right, 2=bottom, 3=left)
const MS_CASES = [
  [],
  [[3, 2]],
  [[2, 1]],
  [[3, 1]],
  [[0, 1]],
  [[0, 3], [1, 2]],
  [[0, 2]],
  [[0, 3]],
  [[0, 3]],
  [[0, 2]],
  [[0, 1], [2, 3]],
  [[0, 1]],
  [[3, 1]],
  [[2, 1]],
  [[3, 2]],
  []
];

function samplePaddedCost(costMin, size, px, py) {
  if (px <= 0 || py <= 0 || px > size || py > size) return Infinity;
  return costMin[(py - 1) * size + (px - 1)];
}

function edgeInterp(va, vb, threshold) {
  const aOk = Number.isFinite(va);
  const bOk = Number.isFinite(vb);
  if (!aOk && !bOk) return 0.5;
  if (!aOk) return 0.99;
  if (!bOk) return 0.01;
  const span = vb - va;
  if (Math.abs(span) < 1e-6) return 0.5;
  return Math.max(0, Math.min(1, (threshold - va) / span));
}

function pointInRing2D(px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi);
    if (hit) inside = !inside;
  }
  return inside;
}

function ringAreaAbs2D(ring) {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(s) * 0.5;
}

function rdpSimplify(pts, tolSq) {
  if (pts.length <= 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop();
    const ax = pts[lo][0], ay = pts[lo][1];
    const bx = pts[hi][0], by = pts[hi][1];
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let maxD = -1;
    let maxIdx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const px = pts[i][0], py = pts[i][1];
      let dSq;
      if (lenSq < 1e-12) {
        dSq = (px - ax) * (px - ax) + (py - ay) * (py - ay);
      } else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
        const ex = ax + t * dx - px;
        const ey = ay + t * dy - py;
        dSq = ex * ex + ey * ey;
      }
      if (dSq > maxD) {
        maxD = dSq;
        maxIdx = i;
      }
    }
    if (maxD > tolSq && maxIdx > lo && maxIdx < hi) {
      keep[maxIdx] = 1;
      stack.push([lo, maxIdx], [maxIdx, hi]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out.length >= 4 ? out : pts;
}

function extractMainRingCells(grid, threshold) {
  const { size, costMin, baseCx, baseCy } = grid;
  const padSize = size + 2;
  const segs = [];
  let cappedAtMax = false;

  for (let y = 0; y < padSize - 1; y++) {
    for (let x = 0; x < padSize - 1; x++) {
      const v0 = samplePaddedCost(costMin, size, x, y);
      const v1 = samplePaddedCost(costMin, size, x + 1, y);
      const v2 = samplePaddedCost(costMin, size, x + 1, y + 1);
      const v3 = samplePaddedCost(costMin, size, x, y + 1);
      const mask =
        (v0 <= threshold ? 8 : 0) |
        (v1 <= threshold ? 4 : 0) |
        (v2 <= threshold ? 2 : 0) |
        (v3 <= threshold ? 1 : 0);
      if (mask === 0 || mask === 15) continue;
      if (x === 0 || y === 0 || x === size || y === size) cappedAtMax = true;

      const pairs = MS_CASES[mask];
      for (let p = 0; p < pairs.length; p++) {
        const ptFor = (edge) => {
          let cx, cy;
          if (edge === 0) { cx = x + edgeInterp(v0, v1, threshold); cy = y; }
          else if (edge === 1) { cx = x + 1; cy = y + edgeInterp(v1, v2, threshold); }
          else if (edge === 2) { cx = x + edgeInterp(v3, v2, threshold); cy = y + 1; }
          else { cx = x; cy = y + edgeInterp(v0, v3, threshold); }
          // Shift back from padded coordinates (1..size) to grid coordinates (0..size-1)
          return [Math.max(0, Math.min(size - 1, cx - 1)), Math.max(0, Math.min(size - 1, cy - 1))];
        };
        segs.push([ptFor(pairs[p][0]), ptFor(pairs[p][1])]);
      }
    }
  }
  if (!segs.length) return { ringCells: [], cappedAtMax };

  const keyOf = (pt) => Math.round(pt[0] * 1000) + ',' + Math.round(pt[1] * 1000);
  const adj = new Map();
  for (let i = 0; i < segs.length; i++) {
    const k0 = keyOf(segs[i][0]);
    const k1 = keyOf(segs[i][1]);
    if (!adj.has(k0)) adj.set(k0, []);
    if (!adj.has(k1)) adj.set(k1, []);
    adj.get(k0).push([i, 0]);
    adj.get(k1).push([i, 1]);
  }

  const used = new Uint8Array(segs.length);
  const rings = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain = [segs[i][0], segs[i][1]];
    let curKey = keyOf(chain[1]);
    while (true) {
      const list = adj.get(curKey);
      let next = null;
      if (list) {
        for (let j = 0; j < list.length; j++) {
          if (!used[list[j][0]]) { next = list[j]; break; }
        }
      }
      if (!next) break;
      used[next[0]] = 1;
      const nextPt = segs[next[0]][next[1] === 0 ? 1 : 0];
      chain.push(nextPt);
      curKey = keyOf(nextPt);
    }
    if (chain.length < 4) continue;
    const first = chain[0], last = chain[chain.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 1e-4) chain.push([first[0], first[1]]);
    rings.push({ chain, area: ringAreaAbs2D(chain), hasBase: pointInRing2D(baseCx, baseCy, chain) });
  }
  if (!rings.length) return { ringCells: [], cappedAtMax };

  const withBase = rings.filter((r) => r.hasBase);
  const pool = withBase.length ? withBase : rings;
  pool.sort((a, b) => b.area - a.area);
  return { ringCells: pool[0].chain, cappedAtMax };
}

function signedGeoArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return a * 0.5;
}

function cellsToGeoRing(grid, ringCells, simplifyM = 25) {
  if (!ringCells || ringCells.length < 4) return { ring: [], maxRadiusM: 0, minRadiusM: 0 };
  const tolCells = Math.max(0, Number(simplifyM) || 0) / grid.cellM;
  const open = ringCells.slice(0, ringCells.length - 1);
  const simp = tolCells > 0 ? rdpSimplify(open, tolCells * tolCells) : open;
  const ring = [];
  let maxRadiusM = 0;
  let minRadiusM = Infinity;
  for (let i = 0; i < simp.length; i++) {
    const gx = simp[i][0], gy = simp[i][1];
    const rM = Math.hypot((gx - grid.baseCx) * grid.cellM, (gy - grid.baseCy) * grid.cellM);
    if (rM > maxRadiusM) maxRadiusM = rM;
    if (rM < minRadiusM) minRadiusM = rM;
    const lat = grid.baseLat + ((grid.baseCy - gy) * grid.cellM) / grid.mPerDegLat;
    const lng = grid.baseLng + ((gx - grid.baseCx) * grid.cellM) / grid.mPerDegLng;
    ring.push([+lng.toFixed(6), +lat.toFixed(6)]);
  }
  if (ring.length >= 3) ring.push([ring[0][0], ring[0][1]]);
  // Canonical CCW winding (signedGeoArea > 0): MapLibre line-offset > 0 is strictly OUTWARD, < 0 is strictly INWARD
  if (ring.length >= 4 && signedGeoArea(ring) < 0) ring.reverse();
  return { ring, maxRadiusM, minRadiusM: Number.isFinite(minRadiusM) ? minRadiusM : 0 };
}

export function computeDistanceToRingM(pt, ring) {
  if (!pt || !Array.isArray(ring) || ring.length < 4) return NaN;
  const lat = Number(pt.lat), lng = Number(pt.lng !== undefined ? pt.lng : pt.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return NaN;
  const ky = 111320, kx = Math.cos(lat * Math.PI / 180) * 111320;
  let minD = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1];
    if (!a || !b) continue;
    const ax = (a[0] - lng) * kx, ay = (a[1] - lat) * ky;
    const bx = (b[0] - lng) * kx, by = (b[1] - lat) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < minD) minD = d;
  }
  return Number.isFinite(minD) ? minD : NaN;
}

/**
 * Real-time Marching Squares isochrone extraction from a 2D Dijkstra costGrid (0 DEM calls).
 * Returns null when budgetMin <= 0 (MRAK / after_sunset).
 */
export function extractIsochronePolygon(costGrid, budgetMin, paceFactor = 1.0, twilightBudgetMin = 0) {
  if (!costGrid || !costGrid.costMin || !costGrid.size) return null;
  const safeB = Number(budgetMin);
  if (!Number.isFinite(safeB) || safeB <= 0.05) return null;

  const pf = Math.max(0.4, Math.min(2.0, Number(paceFactor) || 1.0));
  const safeRes = extractMainRingCells(costGrid, safeB * pf);
  const safeGeo = cellsToGeoRing(costGrid, safeRes.ringCells, 25);
  if (safeGeo.ring.length < 4) return null;

  const twiB = Number(twilightBudgetMin);
  let twilightRing = [];
  if (Number.isFinite(twiB) && twiB > safeB + 1) {
    const twiRes = extractMainRingCells(costGrid, twiB * pf);
    twilightRing = cellsToGeoRing(costGrid, twiRes.ringCells, 25).ring;
  }

  const spotlightFeature = buildSpotlightPolygon(safeGeo.ring);
  let minLng = costGrid.baseLng, maxLng = costGrid.baseLng;
  let minLat = costGrid.baseLat, maxLat = costGrid.baseLat;
  const extendBbox = (ring) => {
    for (let i = 0; i < ring.length; i++) {
      const lng = ring[i][0], lat = ring[i][1];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };
  extendBbox(safeGeo.ring);
  extendBbox(twilightRing);

  return {
    safeRing: safeGeo.ring,
    twilightRing,
    spotlightFeature,
    bbox: [minLng, minLat, maxLng, maxLat],
    maxRadiusM: safeGeo.maxRadiusM,
    minRadiusM: safeGeo.minRadiusM,
    cappedAtMax: safeRes.cappedAtMax
  };
}
