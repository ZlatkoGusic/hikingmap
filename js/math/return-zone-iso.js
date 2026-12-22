// ViaPeak — Pure Polar Return-Time Isochrone, Point Evaluator & Route Turnaround Math (0 DOM/window/storage/fetch)
import { destinationPoint, haversineApproxM, latLngToTilePx, normAngle360 } from './geo.js';
import { computeDemHorizonProfile, sampleBilinear } from './dem-terrain.js';
import { toblerSpeedKmh } from './route-plan-calc.js';
import { buildSpotlightPolygon } from './radius-present.js';
import { calcHikingEdgeMinutes, sampleCostGridElev, snapPointToRouteGeo } from './return-zone-grid.js';

export const RETURN_ZONE_RAYS = 60;
export const RETURN_ZONE_STEP_M = 120;
export const RETURN_ZONE_STEPS = 120;
export const RETURN_ZONE_MAX_RADIUS_M = RETURN_ZONE_STEP_M * RETURN_ZONE_STEPS;
export const RETURN_ZONE_DEM_Z = 12;

function wrapX(x, z) {
  const n = 1 << z;
  return ((x % n) + n) % n;
}

function bearingDeg(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180, p1 = lat1 * r, p2 = lat2 * r, dl = (lng2 - lng1) * r;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return normAngle360((Math.atan2(y, x) * 180) / Math.PI);
}

export function enumerateZ12TilesInRadius(lat, lng, radiusM = RETURN_ZONE_MAX_RADIUS_M, z = RETURN_ZONE_DEM_Z) {
  const la = Number(lat), lo = Number(lng);
  const r = Math.max(500, Number(radiusM) || RETURN_ZONE_MAX_RADIUS_M);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return [];
  const nPt = destinationPoint(la, lo, r, 0), ePt = destinationPoint(la, lo, r, 90);
  const sPt = destinationPoint(la, lo, r, 180), wPt = destinationPoint(la, lo, r, 270);
  const nw = latLngToTilePx(Math.max(la, nPt.lat), Math.min(lo, wPt.lng), z);
  const se = latLngToTilePx(Math.min(la, sPt.lat), Math.max(lo, ePt.lng), z);
  const maxIdx = (1 << z) - 1;
  const yMin = Math.max(0, Math.min(nw.ty, se.ty)), yMax = Math.min(maxIdx, Math.max(nw.ty, se.ty));
  const seen = new Set(), out = [];
  for (let ty = yMin; ty <= yMax; ty++) {
    for (let tx = nw.tx; tx <= se.tx; tx++) {
      const wx = wrapX(tx, z), key = z + '/' + wx + '/' + ty;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ z, x: wx, y: ty, key });
    }
  }
  return out;
}

export function sampleTileMapElevation(tileMap, lat, lng, z = RETURN_ZONE_DEM_Z) {
  if (!tileMap || typeof tileMap.get !== 'function') return NaN;
  const p = latLngToTilePx(lat, lng, z);
  const tile = tileMap.get(z + '/' + wrapX(p.tx, z) + '/' + p.ty);
  if (!tile || !tile.grid) return NaN;
  return sampleBilinear(tile.grid, tile.w || 256, tile.h || 256, p.pxF, p.pyF);
}

export function computeReturnPolarGrid(baseLat, baseLng, sampleElevFn, opts = {}) {
  const la = Number(baseLat), lo = Number(baseLng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  const sample = typeof sampleElevFn === 'function' ? sampleElevFn : () => NaN;
  const rays = Math.max(12, Math.min(180, Math.round(Number(opts.rays) || RETURN_ZONE_RAYS)));
  const steps = Math.max(10, Math.min(240, Math.round(Number(opts.steps) || RETURN_ZONE_STEPS)));
  const stepM = Math.max(25, Number(opts.stepM) || RETURN_ZONE_STEP_M);
  const stride = steps + 1;
  const tRetMin = new Float32Array(rays * stride);
  const elevGrid = new Float32Array(rays * stride);
  const rawBaseEle = Number(sample(la, lo));
  const baseElevM = Number.isFinite(rawBaseEle) ? rawBaseEle : null;
  let missingSamples = baseElevM === null ? 1 : 0;

  for (let r = 0; r < rays; r++) {
    const azDeg = (r * 360) / rays, off = r * stride;
    tRetMin[off] = 0;
    elevGrid[off] = baseElevM !== null ? baseElevM : NaN;
    let prevEle = baseElevM, accMin = 0;
    for (let k = 1; k <= steps; k++) {
      const pt = destinationPoint(la, lo, k * stepM, azDeg);
      const rawE = Number(sample(pt.lat, pt.lng));
      const curEle = Number.isFinite(rawE) ? rawE : null;
      elevGrid[off + k] = curEle !== null ? curEle : NaN;
      // Slope evaluated strictly in the RETURN direction (from step k back to step k-1 / Base)
      let gradeReturn = 0;
      if (prevEle !== null && curEle !== null) {
        gradeReturn = Math.max(-0.6, Math.min(0.6, (prevEle - curEle) / stepM));
      } else {
        missingSamples++;
      }
      accMin += (stepM / (toblerSpeedKmh(gradeReturn, 1.0) * 1000)) * 60;
      tRetMin[off + k] = accMin;
      prevEle = curEle;
    }
  }
  return {
    baseLat: la, baseLng: lo, baseElevM, rays, steps, stepM,
    maxRadiusM: steps * stepM, tRetMin, elevGrid,
    missingSamples, totalSamples: rays * steps, partialDem: missingSamples > 0
  };
}

export function buildWorkerReturnZonePayload(baseLat, baseLng, tileMap, z = RETURN_ZONE_DEM_Z) {
  const sampleFn = (la, lo) => sampleTileMapElevation(tileMap, la, lo, z);
  const polarGrid = computeReturnPolarGrid(baseLat, baseLng, sampleFn);
  if (!polarGrid) return null;
  let horizon = null;
  if (polarGrid.baseElevM !== null) {
    horizon = computeDemHorizonProfile(polarGrid.baseElevM, (azDeg, distM) => {
      const pt = destinationPoint(baseLat, baseLng, distM, azDeg);
      return sampleFn(pt.lat, pt.lng);
    }, { maxDistM: 10000 });
  }
  return { polarGrid, horizon };
}

function rayRadiusForBudget(tRetMin, off, steps, stepM, effBudgetMin) {
  if (effBudgetMin <= 0) return { distM: 0, capped: false };
  if (effBudgetMin >= tRetMin[off + steps]) return { distM: steps * stepM, capped: true };
  let lo = 0, hi = steps;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (tRetMin[off + mid] <= effBudgetMin) lo = mid;
    else hi = mid;
  }
  const t0 = tRetMin[off + lo], span = tRetMin[off + hi] - t0;
  const frac = span > 1e-6 ? Math.max(0, Math.min(1, (effBudgetMin - t0) / span)) : 0;
  return { distM: (lo + frac) * stepM, capped: false };
}

function buildRingFromGrid(grid, effBudgetMin) {
  if (!grid || effBudgetMin <= 0.05) return { ring: [], maxRadiusM: 0, minRadiusM: 0, capped: false };
  const { baseLat, baseLng, rays, steps, stepM, tRetMin } = grid;
  const stride = steps + 1, ring = [];
  let maxRadiusM = 0, minRadiusM = Infinity, capped = false;
  for (let r = 0; r < rays; r++) {
    const res = rayRadiusForBudget(tRetMin, r * stride, steps, stepM, effBudgetMin);
    if (res.capped) capped = true;
    if (res.distM > maxRadiusM) maxRadiusM = res.distM;
    if (res.distM < minRadiusM) minRadiusM = res.distM;
    const pt = destinationPoint(baseLat, baseLng, res.distM, (r * 360) / rays);
    ring.push([+pt.lng.toFixed(6), +pt.lat.toFixed(6)]);
  }
  if (ring.length >= 3) ring.push([ring[0][0], ring[0][1]]);
  return { ring, maxRadiusM, minRadiusM: Number.isFinite(minRadiusM) ? minRadiusM : 0, capped };
}

export function interpolateReturnPolygon(polarGrid, budgetMin, paceFactor = 1.0, twilightBudgetMin = 0) {
  if (!polarGrid || !polarGrid.tRetMin) {
    return { safeRing: [], twilightRing: [], spotlightFeature: null, bbox: null, maxRadiusM: 0, minRadiusM: 0, cappedAtMax: false };
  }
  const pf = Math.max(0.4, Math.min(2.0, Number(paceFactor) || 1.0));
  const safeBudget = Math.max(0, Number(budgetMin) || 0);
  const twiBudget = Math.max(0, Number(twilightBudgetMin) || 0);
  const safe = buildRingFromGrid(polarGrid, safeBudget * pf);
  const twilight = twiBudget > safeBudget + 1 ? buildRingFromGrid(polarGrid, twiBudget * pf) : { ring: [] };
  const spotlightFeature = safe.ring.length >= 4 ? buildSpotlightPolygon(safe.ring) : null;

  let minLng = polarGrid.baseLng, maxLng = polarGrid.baseLng, minLat = polarGrid.baseLat, maxLat = polarGrid.baseLat;
  const extendBbox = (ring) => {
    for (let i = 0; i < ring.length; i++) {
      const lng = ring[i][0], lat = ring[i][1];
      if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
  };
  extendBbox(safe.ring); extendBbox(twilight.ring);
  return { safeRing: safe.ring, twilightRing: twilight.ring, spotlightFeature, bbox: [minLng, minLat, maxLng, maxLat], maxRadiusM: safe.maxRadiusM, minRadiusM: safe.minRadiusM, cappedAtMax: safe.capped };
}

function samplePolarScalar(arr, stride, steps, r0, r1, wt, kF) {
  const k0 = Math.max(0, Math.min(steps, Math.floor(kF)));
  const k1 = Math.min(steps, k0 + 1), tk = kF - k0;
  const v00 = arr[r0 * stride + k0], v01 = arr[r0 * stride + k1];
  const v10 = arr[r1 * stride + k0], v11 = arr[r1 * stride + k1];
  const a = Number.isFinite(v00) && Number.isFinite(v01) ? (v00 + (v01 - v00) * tk) : (Number.isFinite(v00) ? v00 : v01);
  const b = Number.isFinite(v10) && Number.isFinite(v11) ? (v10 + (v11 - v10) * tk) : (Number.isFinite(v10) ? v10 : v11);
  if (Number.isFinite(a) && Number.isFinite(b)) return a + (b - a) * wt;
  return Number.isFinite(a) ? a : b;
}

export function evaluatePointReturn(polarGrid, ptLat, ptLng, paceFactor = 1.0, safeBudgetMin = 0) {
  const la = Number(ptLat), lo = Number(ptLng);
  if (!polarGrid || !polarGrid.tRetMin || !Number.isFinite(la) || !Number.isFinite(lo)) {
    return { returnMin: 0, returnGradePct: null, distToBaseM: 0, distToEdgeM: 0, inside: true, extrapolated: false };
  }
  const { baseLat, baseLng, baseElevM, rays, steps, stepM, maxRadiusM, tRetMin, elevGrid } = polarGrid;
  const pf = Math.max(0.4, Math.min(2.0, Number(paceFactor) || 1.0));
  const distToBaseM = haversineApproxM(baseLat, baseLng, la, lo);
  const sb = Math.max(0, Number(safeBudgetMin) || 0);
  if (distToBaseM < 5) {
    return { returnMin: 0, returnGradePct: 0, distToBaseM, distToEdgeM: sb > 0 ? stepM : 0, inside: sb > 0, extrapolated: false };
  }

  const az = bearingDeg(baseLat, baseLng, la, lo);
  const rPos = (az / 360) * rays;
  const r0 = Math.floor(rPos) % rays, r1 = (r0 + 1) % rays, wt = rPos - Math.floor(rPos);
  const stride = steps + 1, clampedD = Math.min(distToBaseM, maxRadiusM), kF = clampedD / stepM;
  let tNeutral = samplePolarScalar(tRetMin, stride, steps, r0, r1, wt, kF);
  if (!Number.isFinite(tNeutral)) tNeutral = (clampedD / (toblerSpeedKmh(0, 1.0) * 1000)) * 60;

  const extrapolated = distToBaseM > maxRadiusM;
  if (extrapolated) tNeutral += ((distToBaseM - maxRadiusM) / (toblerSpeedKmh(0, 1.0) * 1000)) * 60;

  let returnGradePct = null;
  if (!extrapolated && elevGrid && baseElevM !== null) {
    const ptEle = samplePolarScalar(elevGrid, stride, steps, r0, r1, wt, kF);
    if (Number.isFinite(ptEle)) returnGradePct = +(((baseElevM - ptEle) / Math.max(30, distToBaseM)) * 100).toFixed(1);
  }

  const returnMin = tNeutral / pf;
  const edge0 = rayRadiusForBudget(tRetMin, r0 * stride, steps, stepM, sb * pf).distM;
  const edge1 = rayRadiusForBudget(tRetMin, r1 * stride, steps, stepM, sb * pf).distM;
  const distToEdgeM = (edge0 + (edge1 - edge0) * wt) - distToBaseM;
  return { returnMin, returnGradePct, distToBaseM, distToEdgeM, inside: sb > 0 && returnMin <= sb + 1e-6, extrapolated };
}

function sampleRoutePointElev(grid, lat, lng) {
  if (!grid) return null;
  if (grid.eleM && grid.size) {
    const e = sampleCostGridElev(grid, lat, lng);
    return Number.isFinite(e) ? e : null;
  }
  if (grid.elevGrid) {
    const d = haversineApproxM(grid.baseLat, grid.baseLng, lat, lng);
    if (d <= grid.maxRadiusM) {
      const rPos = (bearingDeg(grid.baseLat, grid.baseLng, lat, lng) / 360) * grid.rays;
      const r0 = Math.floor(rPos) % grid.rays;
      const e = samplePolarScalar(grid.elevGrid, grid.steps + 1, grid.steps, r0, (r0 + 1) % grid.rays, rPos - Math.floor(rPos), d / grid.stepM);
      if (Number.isFinite(e)) return e;
    }
  }
  return null;
}

function edgePairMin(dM, dzOut, pf) {
  return {
    outMin: calcHikingEdgeMinutes(dM, dzOut, { tortuosity: 1.0, offRoute: false }) / pf,
    retMin: calcHikingEdgeMinutes(dM, -dzOut, { tortuosity: 1.0, offRoute: false }) / pf
  };
}

export function computeRouteTurnaround(routePts, gridOrPolar = null, opts = {}) {
  if (!Array.isArray(routePts) || routePts.length < 2) return null;
  const pf = Math.max(0.4, Math.min(2.0, Number(opts.paceFactor) || 1.0));
  const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : 0;
  const cutoffMs = Number.isFinite(Number(opts.cutoffMs)) ? Number(opts.cutoffMs) : null;
  const marginMin = Math.max(0, Number(opts.marginMin) || 0);
  const budgetMin = Number.isFinite(Number(opts.budgetMin))
    ? Math.max(0, Number(opts.budgetMin))
    : (cutoffMs !== null ? Math.max(0, (cutoffMs - nowMs) / 60000 - marginMin) : 0);

  const pts = [];
  for (let i = 0; i < routePts.length; i++) {
    const p = routePts[i];
    if (!p || typeof p !== 'object') continue;
    const lat = Number(p.lat), lng = Number(p.lng !== undefined ? p.lng : p.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    let eleM = Number.isFinite(Number(p.eleM)) ? Number(p.eleM) : (Number.isFinite(Number(p.alt)) ? Number(p.alt) : null);
    if (eleM === null && gridOrPolar) eleM = sampleRoutePointElev(gridOrPolar, lat, lng);
    pts.push({ lat, lng, eleM });
  }
  if (pts.length < 2) return null;

  const snapMaxM = Number.isFinite(Number(opts.snapMaxM)) ? Number(opts.snapMaxM) : 250;
  const uPt = opts.userPt && typeof opts.userPt === 'object' ? opts.userPt : null;
  const snap = uPt ? snapPointToRouteGeo(pts, uPt.lat, uPt.lng !== undefined ? uPt.lng : uPt.lon, snapMaxM) : null;

  let backDistM = 0, backRetMin = 0, backAscM = 0, backDescM = 0, fwdPts = pts;
  if (snap) {
    const snapPt = { lat: snap.lat, lng: snap.lng, eleM: snap.eleM };
    const backPts = [...pts.slice(0, snap.segIdx + 1), snapPt];
    for (let i = 1; i < backPts.length; i++) {
      const a = backPts[i - 1], b = backPts[i], dM = haversineApproxM(a.lat, a.lng, b.lat, b.lng);
      if (!Number.isFinite(dM) || dM < 0.5) continue;
      const dzRet = (a.eleM !== null && b.eleM !== null) ? (a.eleM - b.eleM) : 0;
      backDistM += dM;
      backRetMin += calcHikingEdgeMinutes(dM, dzRet, { tortuosity: 1.0, offRoute: false }) / pf;
      if (dzRet > 0) backAscM += dzRet;
      else if (dzRet < 0) backDescM += -dzRet;
    }
    fwdPts = [snapPt, ...pts.slice(snap.segIdx + 1)];
  }
  const routeReturn = snap ? { returnMin: backRetMin, ascentM: Math.round(backAscM), descentM: Math.round(backDescM), distToBaseM: backDistM, snapDistM: snap.distM, source: 'route' } : null;

  if (budgetMin <= 0.05 || (snap && backRetMin > budgetMin)) {
    const p0 = snap ? { lat: snap.lat, lng: snap.lng } : pts[0];
    return { lat: p0.lat, lng: p0.lng, distM: backDistM, turnaroundMs: nowMs, outMin: 0, returnMinAtPoint: backRetMin, reachableEnd: false, snappedToRoute: Boolean(snap), routeReturn };
  }

  let accDistM = backDistM, accOutMin = 0, accRetMin = backRetMin;
  for (let i = 1; i < fwdPts.length; i++) {
    const a = fwdPts[i - 1], b = fwdPts[i], dM = haversineApproxM(a.lat, a.lng, b.lat, b.lng);
    if (!Number.isFinite(dM) || dM < 0.5) continue;
    const dzOut = (a.eleM !== null && b.eleM !== null) ? (b.eleM - a.eleM) : 0;
    const { outMin: segOutMin, retMin: segRetMin } = edgePairMin(dM, dzOut, pf);
    const prevTotal = accOutMin + accRetMin, nextTotal = prevTotal + segOutMin + segRetMin;
    if (nextTotal > budgetMin) {
      const span = nextTotal - prevTotal;
      const frac = span > 1e-6 ? Math.max(0, Math.min(1, (budgetMin - prevTotal) / span)) : 0;
      const outAt = accOutMin + segOutMin * frac;
      return { lat: a.lat + (b.lat - a.lat) * frac, lng: a.lng + (b.lng - a.lng) * frac, distM: accDistM + dM * frac, turnaroundMs: nowMs + outAt * 60000, outMin: outAt, returnMinAtPoint: accRetMin + segRetMin * frac, reachableEnd: false, snappedToRoute: Boolean(snap), routeReturn };
    }
    accDistM += dM; accOutMin += segOutMin; accRetMin += segRetMin;
  }
  const end = fwdPts[fwdPts.length - 1];
  return { lat: end.lat, lng: end.lng, distM: accDistM, turnaroundMs: nowMs + accOutMin * 60000, outMin: accOutMin, returnMinAtPoint: accRetMin, reachableEnd: true, snappedToRoute: Boolean(snap), routeReturn };
}
