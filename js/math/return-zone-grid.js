// ViaPeak — Calibrated SAC/DIN 33466 Return Physics, 2D Anisotropic Reverse Dijkstra & Geo Route Snap
// Pure ESM math module: 0 DOM/window/storage/fetch, 0 top-level await.
import { haversineApproxM } from './geo.js';

export const RETURN_ZONE_GRID_SIZE = 160;
export const RETURN_ZONE_GRID_CELL_M = 150;
export const RETURN_ZONE_GRID_RADIUS_M = (RETURN_ZONE_GRID_SIZE >> 1) * RETURN_ZONE_GRID_CELL_M;
export const RETURN_ZONE_MIN_RADIUS_M = RETURN_ZONE_GRID_RADIUS_M;
export const RETURN_ZONE_MAX_RADIUS_M = 32000;
export const RETURN_ZONE_Z11_THRESHOLD_M = 12000;
export const RETURN_ZONE_TORTUOSITY = 1.25;
export const RETURN_ZONE_FALLBACK_KMH = 2.8;
export const RETURN_ZONE_CLIFF_GRADE = 0.80;
export const RETURN_ZONE_STEEP_GRADE = 0.70;

export function computeReturnZoneGridSpec(budgetMin, opts = {}) {
  const safeB = Math.max(0, Number(budgetMin) || 0);
  const twB = Math.max(safeB, Number(opts.twilightBudgetMin) || 0);
  const pf = Math.max(1.0, Math.min(1.5, Number(opts.paceFactor) || 1.0));
  const size = Math.max(16, Math.min(RETURN_ZONE_GRID_SIZE, Math.round(Number(opts.gridSize) || RETURN_ZONE_GRID_SIZE)));
  const half = size >> 1;
  const minR = Math.max(RETURN_ZONE_MIN_RADIUS_M, Number(opts.minRadiusM) || RETURN_ZONE_MIN_RADIUS_M);
  const maxR = Math.max(minR, Math.min(RETURN_ZONE_MAX_RADIUS_M, Number(opts.maxRadiusM) || RETURN_ZONE_MAX_RADIUS_M));
  const flatMPerMin = (4000 / RETURN_ZONE_TORTUOSITY) / 60;
  const safeReachM = safeB * pf * flatMPerMin * 1.10;
  let targetReachM = minR;
  if (safeReachM > minR) {
    const twReachM = twB * pf * flatMPerMin * 1.02;
    targetReachM = Math.min(maxR, Math.max(safeReachM, twReachM));
  }
  const maxCellM = Math.max(RETURN_ZONE_GRID_CELL_M, Math.floor(maxR / half));
  const rawCellM = targetReachM <= minR
    ? Math.max(RETURN_ZONE_GRID_CELL_M, Math.ceil(minR / half / 10) * 10)
    : Math.ceil(targetReachM / Math.max(1, half - 1) / 10) * 10;
  const cellM = Math.max(RETURN_ZONE_GRID_CELL_M, Math.min(maxCellM, rawCellM));
  const radiusM = half * cellM;
  const preferredDemZoom = radiusM > RETURN_ZONE_Z11_THRESHOLD_M ? 11 : 12;
  return { size, cellM, radiusM, maxReachM: radiusM, preferredDemZoom };
}

const DEG_LAT_M = 111320;
const DX = [-1, 0, 1, -1, 1, -1, 0, 1];
const DY = [-1, -1, -1, 0, 0, 1, 1, 1];
const STEP_MUL = [Math.SQRT2, 1, Math.SQRT2, 1, 1, Math.SQRT2, 1, Math.SQRT2];

// Swiss SAC / DIN 33466 neutral edge duration (min): 4.0 km/h flat, +300 m/h up, -500 m/h down,
// <-25% braking (+25% tV), off-route 35°-39° x1.6, >39° cliff Infinity (except allowCliff), missing DEM 2.8 km/h.
export function calcHikingEdgeMinutes(distM, dzM, opts = {}) {
  const d = Number(distM);
  if (!Number.isFinite(d) || d <= 0) return 0;
  const tort = Number.isFinite(Number(opts.tortuosity)) && Number(opts.tortuosity) > 0 ? Number(opts.tortuosity) : 1.0;

  if (opts.missingDem || dzM === null || dzM === undefined || !Number.isFinite(Number(dzM))) {
    return ((d * tort) / 1000 / RETURN_ZONE_FALLBACK_KMH) * 60;
  }

  const dz = Number(dzM);
  const rawGrade = dz / d;
  const absGrade = Math.abs(rawGrade);
  const isOffRoute = opts.offRoute !== undefined ? Boolean(opts.offRoute) : tort > 1.01;
  if (isOffRoute && !opts.allowCliff && absGrade > RETURN_ZONE_CLIFF_GRADE) return Infinity;

  const tH = (((d * tort) / 1000) / 4.0) * 60;
  let tV = dz >= 0 ? (dz / 300) * 60 : (Math.abs(dz) / 500) * 60;
  if (rawGrade < -0.25) tV *= 1.25;

  let tNeutral = Math.max(tH, tV) + 0.5 * Math.min(tH, tV);
  if (isOffRoute && absGrade > RETURN_ZONE_STEEP_GRADE) tNeutral *= 1.6;
  return tNeutral;
}

export function gridCellToLatLng(grid, gx, gy) {
  return {
    lat: grid.baseLat + ((grid.baseCy - gy) * grid.cellM) / grid.mPerDegLat,
    lng: grid.baseLng + ((gx - grid.baseCx) * grid.cellM) / grid.mPerDegLng
  };
}

export function latLngToGridCell(grid, lat, lng) {
  return {
    gx: grid.baseCx + ((lng - grid.baseLng) * grid.mPerDegLng) / grid.cellM,
    gy: grid.baseCy - ((lat - grid.baseLat) * grid.mPerDegLat) / grid.cellM
  };
}

// 2D Anisotropic Reverse Dijkstra over an N x N DEM grid (default 160x160 @ 150m = 12 km radius).
export function computeReturnCostGrid(baseLat, baseLng, sampleElevFn, opts = {}) {
  const la = Number(baseLat), lo = Number(baseLng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;

  const sample = typeof sampleElevFn === 'function' ? sampleElevFn : () => NaN;
  const size = Math.max(16, Math.min(256, Math.round(Number(opts.size) || RETURN_ZONE_GRID_SIZE)));
  const cellM = Math.max(30, Number(opts.cellM) || RETURN_ZONE_GRID_CELL_M);
  const tortuosity = Number.isFinite(Number(opts.tortuosity)) && Number(opts.tortuosity) > 0
    ? Number(opts.tortuosity) : RETURN_ZONE_TORTUOSITY;

  const cx = size >> 1, cy = size >> 1;
  const mPerDegLat = DEG_LAT_M;
  const mPerDegLng = DEG_LAT_M * Math.max(0.1, Math.cos((la * Math.PI) / 180));
  const total = size * size;
  const eleM = new Float32Array(total);
  const costMin = new Float32Array(total);
  const ascentF = new Float32Array(total);
  costMin.fill(Infinity);

  let missingSamples = 0;
  for (let y = 0; y < size; y++) {
    const cellLat = la + ((cy - y) * cellM) / mPerDegLat;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const e = Number(sample(cellLat, lo + ((x - cx) * cellM) / mPerDegLng));
      if (Number.isFinite(e)) eleM[row + x] = e;
      else { eleM[row + x] = NaN; missingSamples++; }
    }
  }

  const baseIdx = cy * size + cx;
  const baseEleM = Number.isFinite(eleM[baseIdx]) ? eleM[baseIdx] : null;
  const stepDist = STEP_MUL.map((m) => m * cellM);

  // Binary min-heap backed by typed arrays (zero GC churn)
  let cap = total * 2, heapIdx = new Int32Array(cap), heapVal = new Float32Array(cap), heapSize = 0;
  const push = (idx, val) => {
    if (heapSize >= cap) {
      cap *= 2;
      const ni = new Int32Array(cap), nv = new Float32Array(cap);
      ni.set(heapIdx); nv.set(heapVal);
      heapIdx = ni; heapVal = nv;
    }
    let i = heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapVal[p] <= val) break;
      heapIdx[i] = heapIdx[p]; heapVal[i] = heapVal[p];
      i = p;
    }
    heapIdx[i] = idx; heapVal[i] = val;
  };

  costMin[baseIdx] = 0;
  ascentF[baseIdx] = 0;
  push(baseIdx, 0);

  while (heapSize > 0) {
    const u = heapIdx[0], du = heapVal[0];
    heapSize--;
    if (heapSize > 0) {
      const lastIdx = heapIdx[heapSize], lastVal = heapVal[heapSize];
      let i = 0;
      const half = heapSize >> 1;
      while (i < half) {
        let l = (i << 1) + 1;
        const r = l + 1;
        if (r < heapSize && heapVal[r] < heapVal[l]) l = r;
        if (lastVal <= heapVal[l]) break;
        heapIdx[i] = heapIdx[l]; heapVal[i] = heapVal[l];
        i = l;
      }
      heapIdx[i] = lastIdx; heapVal[i] = lastVal;
    }

    if (du > costMin[u]) continue;
    const ux = u % size, uy = (u / size) | 0;
    const hu = eleM[u], huOk = Number.isFinite(hu), isBase = u === baseIdx;

    for (let k = 0; k < 8; k++) {
      const nx = ux + DX[k], ny = uy + DY[k];
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
      const v = ny * size + nx, hv = eleM[v], dStep = stepDist[k];
      let edgeMin, dzRet = 0;
      if (huOk && Number.isFinite(hv)) {
        dzRet = hu - hv;
        edgeMin = calcHikingEdgeMinutes(dStep, dzRet, { tortuosity, offRoute: true, allowCliff: isBase });
      } else {
        edgeMin = calcHikingEdgeMinutes(dStep, null, { tortuosity, missingDem: true });
      }
      if (!Number.isFinite(edgeMin)) continue;
      const nd = Math.fround(du + edgeMin);
      if (nd < costMin[v]) {
        costMin[v] = nd;
        ascentF[v] = ascentF[u] + (dzRet > 0 ? dzRet : 0);
        push(v, nd);
      }
    }
  }

  const ascentM = new Uint16Array(total);
  for (let i = 0; i < total; i++) {
    const a = ascentF[i];
    ascentM[i] = Number.isFinite(a) && a > 0 ? Math.min(65535, Math.round(a)) : 0;
  }

  return {
    kind: 'cost-grid', size, cellM, baseLat: la, baseLng: lo, baseCx: cx, baseCy: cy,
    mPerDegLat, mPerDegLng, maxRadiusM: Math.min(cx, cy) * cellM, baseEleM,
    costMin, eleM, ascentM, missingSamples, totalSamples: total,
    partialDem: missingSamples > 0, demMinZoomUsed: opts.demMinZoomUsed ?? null
  };
}

function sampleGridField(arr, size, gx, gy) {
  const x0 = Math.max(0, Math.min(size - 1, Math.floor(gx)));
  const y0 = Math.max(0, Math.min(size - 1, Math.floor(gy)));
  const x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, gx - x0)), ty = Math.max(0, Math.min(1, gy - y0));
  const vals = [arr[y0 * size + x0], arr[y0 * size + x1], arr[y1 * size + x0], arr[y1 * size + x1]];
  const wts = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
  let sum = 0, wSum = 0;
  for (let i = 0; i < 4; i++) {
    if (Number.isFinite(vals[i])) { sum += vals[i] * wts[i]; wSum += wts[i]; }
  }
  return wSum > 1e-6 ? sum / wSum : NaN;
}

export function sampleCostGridElev(grid, lat, lng) {
  if (!grid || !grid.eleM || !grid.size) return NaN;
  const la = Number(lat), lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return NaN;
  const { gx, gy } = latLngToGridCell(grid, la, lo);
  if (gx < 0 || gx > grid.size - 1 || gy < 0 || gy > grid.size - 1) return NaN;
  return sampleGridField(grid.eleM, grid.size, gx, gy);
}

// Evaluates exact 2D Dijkstra return time, cumulative D+/D- and signed edge distance for (ptLat, ptLng).
export function evaluateGridReturn(grid, ptLat, ptLng, paceFactor = 1.0, safeBudgetMin = 0) {
  const la = Number(ptLat), lo = Number(ptLng);
  if (!grid || !grid.costMin || !Number.isFinite(la) || !Number.isFinite(lo)) {
    return { returnMin: 0, returnGradePct: null, ascentM: 0, descentM: 0, distToBaseM: 0, distToEdgeM: 0, inside: true, extrapolated: false, source: 'grid' };
  }
  const pf = Math.max(0.4, Math.min(2.0, Number(paceFactor) || 1.0));
  const sb = Math.max(0, Number(safeBudgetMin) || 0);
  const distToBaseM = haversineApproxM(grid.baseLat, grid.baseLng, la, lo);
  if (distToBaseM < 5) {
    return { returnMin: 0, returnGradePct: 0, ascentM: 0, descentM: 0, distToBaseM, distToEdgeM: sb > 0 ? grid.cellM : 0, inside: sb > 0, extrapolated: false, source: 'grid' };
  }

  const { gx, gy } = latLngToGridCell(grid, la, lo);
  const inBounds = gx >= 0 && gx <= grid.size - 1 && gy >= 0 && gy <= grid.size - 1;
  let tNeutral = inBounds ? sampleGridField(grid.costMin, grid.size, gx, gy) : NaN;
  let extrapolated = !inBounds, ascentM = 0, descentM = 0, returnGradePct = null;

  if (Number.isFinite(tNeutral)) {
    const rawAsc = sampleGridField(grid.ascentM, grid.size, gx, gy);
    ascentM = Number.isFinite(rawAsc) ? Math.max(0, Math.round(rawAsc)) : 0;
    const ptEle = sampleGridField(grid.eleM, grid.size, gx, gy);
    if (Number.isFinite(ptEle) && grid.baseEleM !== null) {
      const netDz = grid.baseEleM - ptEle;
      descentM = Math.max(0, Math.round(ascentM - netDz));
      returnGradePct = +((netDz / Math.max(30, distToBaseM)) * 100).toFixed(1);
    }
  } else {
    extrapolated = true;
    tNeutral = calcHikingEdgeMinutes(distToBaseM, null, { tortuosity: RETURN_ZONE_TORTUOSITY, missingDem: true });
  }

  const returnMin = tNeutral / pf;
  const inside = sb > 0 && returnMin <= sb + 1e-6;
  const distToEdgeM = sb > 0 ? ((sb - returnMin) * pf / 60) * (4000 / RETURN_ZONE_TORTUOSITY) : -distToBaseM;
  return { returnMin, returnGradePct, ascentM, descentM, distToBaseM, distToEdgeM, inside, extrapolated, source: 'grid' };
}

// Geographic projection of (lat, lng) onto a route polyline in meters; null if > maxDistM.
export function snapPointToRouteGeo(routePts, lat, lng, maxDistM = 250) {
  if (!Array.isArray(routePts) || routePts.length < 2) return null;
  const la = Number(lat), lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  const cosLat = Math.max(0.1, Math.cos((la * Math.PI) / 180));
  const limit = Number.isFinite(Number(maxDistM)) && Number(maxDistM) > 0 ? Number(maxDistM) : 250;

  let best = null, bestDistM = Infinity;
  for (let i = 0; i < routePts.length - 1; i++) {
    const a = routePts[i], b = routePts[i + 1];
    if (!a || !b) continue;
    const ax = (a.lng - lo) * DEG_LAT_M * cosLat, ay = (a.lat - la) * DEG_LAT_M;
    const dx = (b.lng - lo) * DEG_LAT_M * cosLat - ax, dy = (b.lat - la) * DEG_LAT_M - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (-ax * dx - ay * dy) / lenSq)) : 0;
    const sLat = a.lat + (b.lat - a.lat) * t, sLng = a.lng + (b.lng - a.lng) * t;
    const dM = haversineApproxM(la, lo, sLat, sLng);
    if (Number.isFinite(dM) && dM < bestDistM) {
      bestDistM = dM;
      const aEle = Number.isFinite(Number(a.eleM)) ? Number(a.eleM) : null;
      const bEle = Number.isFinite(Number(b.eleM)) ? Number(b.eleM) : null;
      const eleM = aEle !== null && bEle !== null ? aEle + (bEle - aEle) * t : (aEle ?? bEle);
      best = { segIdx: i, t, lat: sLat, lng: sLng, eleM, distM: dM };
    }
  }
  return best && bestDistM <= limit ? best : null;
}
