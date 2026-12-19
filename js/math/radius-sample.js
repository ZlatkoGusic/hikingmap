// ViaPeak — Alat #4: Pure 3-Phase Adaptive DEM Extremum Sampling Math (Level 1)
// Zero window/DOM/storage/fetch/top-level await; strict Haversine distM <= radiusM & null/NaN guards.
import { destinationPoint, haversineApproxM } from './geo.js';
import { clampRadiusM } from './radius-calc.js';

const GOLDEN_ANGLE_DEG = (180 * (3 - Math.sqrt(5)));
const METERS_PER_DEG_LAT = 111320;
const CARDINAL_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function finNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normCenter(pt) {
  if (!pt || typeof pt !== 'object') return null;
  const lat = finNum(pt.lat);
  const lng = finNum(pt.lng !== undefined ? pt.lng : pt.lon);
  if (lat == null || lng == null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return null;
  return { lat, lng };
}

function forwardAzDeg(lat1, lng1, lat2, lng2) {
  const p1 = (lat1 * Math.PI) / 180, p2 = (lat2 * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((((Math.atan2(y, x) * 180) / Math.PI) % 360) + 360) % 360;
}

function azToCardinal8(azDeg) {
  const a = ((((Number(azDeg) || 0) % 360) + 360) % 360);
  return CARDINAL_8[Math.round(a / 45) % 8];
}

export function getRadiusCoarseSpec(radiusM) {
  const r = clampRadiusM(radiusM);
  let count = 220;
  if (r > 10000) count = 600;
  else if (r > 5000) count = Math.round(480 + ((r - 5000) / 5000) * 100);
  else if (r > 1000) count = Math.round(220 + ((r - 1000) / 4000) * 260);
  const coarseSpacingM = Math.max(20, Math.round(r / Math.sqrt(count)));
  const phase2HalfSpanM = Math.max(35, Math.min(r, Math.round(coarseSpacingM * 1.25)));
  const phase2StepM = phase2HalfSpanM / 2;
  const phase3StepM = r <= 12000
    ? Math.max(25, Math.min(40, Math.round(phase2StepM / 6.2)))
    : Math.max(35, Math.round(phase2StepM / 5.5));
  return { radiusM: r, count, coarseSpacingM, phase2HalfSpanM, phase3StepM };
}

export function buildRadiusCoarseGrid(center, radiusM) {
  const c = normCenter(center);
  if (!c) return { center: null, radiusM: clampRadiusM(radiusM), count: 0, coarseSpacingM: 0, phase2HalfSpanM: 0, phase3StepM: 35, points: [] };
  const spec = getRadiusCoarseSpec(radiusM);
  const r = spec.radiusM;
  const n = spec.count;
  const pts = [{ lat: c.lat, lng: c.lng, distM: 0, azDeg: 0, isCenter: true }];

  for (let i = 1; i < n; i++) {
    const targetDist = r * Math.sqrt(i / (n - 1));
    const azDeg = ((((i * GOLDEN_ANGLE_DEG) % 360) + 360) % 360);
    let p = destinationPoint(c.lat, c.lng, targetDist, azDeg);
    let d = haversineApproxM(c.lat, c.lng, p.lat, p.lng);
    if (d > r) {
      p = destinationPoint(c.lat, c.lng, Math.max(0, r * (1 - 1e-5)), azDeg);
      d = haversineApproxM(c.lat, c.lng, p.lat, p.lng);
    }
    if (Number.isFinite(d) && d <= r) {
      pts.push({ lat: p.lat, lng: p.lng, distM: d, azDeg, isCenter: false });
    }
  }
  return { center: c, ...spec, count: pts.length, points: pts };
}

export function pickSeparatedExtrema(samples, radiusM, coarseSpacingM, opts = {}) {
  if (!Array.isArray(samples) || samples.length === 0) return { highest: [], lowest: [], validCount: 0 };
  const r = clampRadiusM(radiusM);
  const spacing = finNum(coarseSpacingM) || getRadiusCoarseSpec(r).coarseSpacingM;
  const minSepM = Math.max(20, spacing * 1.15);
  const maxHigh = Math.max(1, Math.min(12, Math.round(finNum(opts.maxHigh) || 6)));
  const maxLow = Math.max(1, Math.min(8, Math.round(finNum(opts.maxLow) || 3)));

  const valid = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s || typeof s !== 'object') continue;
    const elevM = finNum(s.elevM);
    const lat = finNum(s.lat);
    const lng = finNum(s.lng !== undefined ? s.lng : s.lon);
    if (elevM == null || lat == null || lng == null) continue;
    valid.push({ lat, lng, elevM, distM: finNum(s.distM) || 0, azDeg: finNum(s.azDeg) || 0 });
  }
  if (!valid.length) return { highest: [], lowest: [], validCount: 0 };

  const selectGreedy = (sorted, limit) => {
    const picked = [];
    for (let i = 0; i < sorted.length && picked.length < limit; i++) {
      const cand = sorted[i];
      let farEnough = true;
      for (let j = 0; j < picked.length; j++) {
        if (haversineApproxM(cand.lat, cand.lng, picked[j].lat, picked[j].lng) < minSepM) {
          farEnough = false;
          break;
        }
      }
      if (farEnough) picked.push(cand);
    }
    return picked;
  };

  const desc = valid.slice().sort((a, b) => (b.elevM - a.elevM) || (a.distM - b.distM));
  const asc = valid.slice().sort((a, b) => (a.elevM - b.elevM) || (a.distM - b.distM));
  return { highest: selectGreedy(desc, maxHigh), lowest: selectGreedy(asc, maxLow), validCount: valid.length };
}

function buildOffsetGridPoints(c, r, candidates, halfN, stepM) {
  const out = [];
  const seen = new Set();
  for (let ci = 0; ci < candidates.length; ci++) {
    const cand = normCenter(candidates[ci]);
    if (!cand) continue;
    const cosLat = Math.max(0.05, Math.cos((cand.lat * Math.PI) / 180));
    const dLatStep = stepM / METERS_PER_DEG_LAT;
    const dLonStep = stepM / (METERS_PER_DEG_LAT * cosLat);
    for (let iy = -halfN; iy <= halfN; iy++) {
      const lat = cand.lat + iy * dLatStep;
      if (lat < -85.05 || lat > 85.05) continue;
      for (let ix = -halfN; ix <= halfN; ix++) {
        const lng = cand.lng + ix * dLonStep;
        if (lng < -180 || lng > 180) continue;
        const distM = haversineApproxM(c.lat, c.lng, lat, lng);
        if (!Number.isFinite(distM) || distM > r) continue;
        const key = lat.toFixed(6) + ',' + lng.toFixed(6);
        if (seen.has(key)) continue;
        seen.add(key);
        const azDeg = distM > 1e-3 ? forwardAzDeg(c.lat, c.lng, lat, lng) : 0;
        out.push({ lat, lng, distM, azDeg, isCenter: false });
      }
    }
  }
  return out;
}

export function buildLocalRefinementGrid(center, radiusM, candidates, halfSpanM) {
  const c = normCenter(center);
  if (!c || !Array.isArray(candidates) || !candidates.length) return [];
  const r = clampRadiusM(radiusM);
  const span = Math.max(20, Math.min(r, finNum(halfSpanM) || getRadiusCoarseSpec(r).phase2HalfSpanM));
  return buildOffsetGridPoints(c, r, candidates, 2, span / 2);
}

export function buildSummitLockGrid(center, radiusM, extrema, stepM) {
  const c = normCenter(center);
  if (!c || !extrema) return [];
  const r = clampRadiusM(radiusM);
  const list = Array.isArray(extrema) ? extrema : [extrema.highest, extrema.lowest].filter(Boolean);
  if (!list.length) return [];
  const step = Math.max(10, Math.min(r / 4, finNum(stepM) || getRadiusCoarseSpec(r).phase3StepM));
  return buildOffsetGridPoints(c, r, list, 3, step);
}

export function mergeRadiusExtrema(acc, samples) {
  const state = acc && typeof acc === 'object' ? { ...acc } : {
    validCount: 0, centerElevM: null, minElevM: Infinity, maxElevM: -Infinity, highestPoint: null, lowestPoint: null
  };
  if (!Array.isArray(samples) || !samples.length) return state;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s || typeof s !== 'object') continue;
    const e = finNum(s.elevM);
    if (e == null) continue;
    const lat = finNum(s.lat);
    const lng = finNum(s.lng !== undefined ? s.lng : s.lon);
    if (lat == null || lng == null) continue;
    const distM = Math.max(0, finNum(s.distM) || 0);
    const azDeg = ((((finNum(s.azDeg) || 0) % 360) + 360) % 360);
    if ((s.isCenter || distM === 0) && state.centerElevM == null) state.centerElevM = e;
    state.validCount++;
    if (e < state.minElevM || (e === state.minElevM && state.lowestPoint && distM < state.lowestPoint.distM)) {
      state.minElevM = e;
      state.lowestPoint = { lat, lng, elevM: e, distM, azDeg, cardinal: azToCardinal8(azDeg) };
    }
    if (e > state.maxElevM || (e === state.maxElevM && state.highestPoint && distM < state.highestPoint.distM)) {
      state.maxElevM = e;
      state.highestPoint = { lat, lng, elevM: e, distM, azDeg, cardinal: azToCardinal8(azDeg) };
    }
  }
  return state;
}

export function finalizeRadiusTerrain(acc) {
  if (!acc || !acc.validCount || !acc.highestPoint || !Number.isFinite(acc.minElevM) || !Number.isFinite(acc.maxElevM)) return null;
  const centerElevM = finNum(acc.centerElevM);
  const minElevM = centerElevM != null ? Math.min(acc.minElevM, centerElevM) : acc.minElevM;
  const maxElevM = centerElevM != null ? Math.max(acc.maxElevM, centerElevM) : acc.maxElevM;
  return {
    centerElevM,
    minElevM,
    maxElevM,
    reliefSpanM: Math.max(0, maxElevM - minElevM),
    deltaToMaxM: centerElevM != null ? (maxElevM - centerElevM) : null,
    highestPoint: acc.highestPoint,
    lowestPoint: acc.lowestPoint,
    validCount: acc.validCount
  };
}

export function parsePeakElevationM(val) {
  if (val === null || val === undefined || typeof val === 'boolean') return null;
  const n = typeof val === 'number'
    ? val
    : (typeof val === 'string' ? Number(val.trim().replace(/\s*m(?:\s+n\.?\s*v\.?)?$/i, '').trim() || NaN) : NaN);
  return Number.isFinite(n) && n > 0 && n < 9000 ? n : null;
}

export function mergeKnownPeaksIntoTerrain(terrain, center, radiusM, knownPeaks) {
  const c = normCenter(center);
  if (!c) return terrain || null;
  const r = clampRadiusM(radiusM);
  const hasDem = Boolean(terrain && terrain.validCount > 0 && finNum(terrain.minElevM) != null && finNum(terrain.maxElevM) != null);
  const demMax = hasDem ? finNum(terrain.maxElevM) : -Infinity;
  let best = null;

  if (Array.isArray(knownPeaks)) {
    for (let i = 0; i < knownPeaks.length; i++) {
      const p = knownPeaks[i], pc = normCenter(p);
      if (!pc) continue;
      const elevM = parsePeakElevationM(p.elevM !== undefined ? p.elevM : (p.ele !== undefined ? p.ele : p.elevation));
      if (elevM == null) continue;
      const distM = haversineApproxM(c.lat, c.lng, pc.lat, pc.lng);
      if (!Number.isFinite(distM) || distM > r) continue;
      const name = typeof p.name === 'string' ? p.name.trim() : '';
      const better = !best || elevM > best.elevM + 1e-6 || (
        Math.abs(elevM - best.elevM) <= 1e-6 && ((name && !best.name) || (Boolean(name) === Boolean(best.name) && distM < best.distM))
      );
      if (better) best = { lat: pc.lat, lng: pc.lng, elevM, distM, name };
    }
  }

  if (best && best.elevM >= demMax) {
    const azDeg = best.distM > 1e-3 ? forwardAzDeg(c.lat, c.lng, best.lat, best.lng) : 0;
    const fused = {
      lat: best.lat, lng: best.lng, lon: best.lng, elevM: best.elevM, distM: best.distM,
      azDeg, cardinal: azToCardinal8(azDeg), name: best.name, source: 'map'
    };
    if (!hasDem) {
      return {
        centerElevM: null, minElevM: null, maxElevM: null, reliefSpanM: null, deltaToMaxM: null,
        highestPoint: fused, lowestPoint: null, peak: fused, validCount: 0
      };
    }
    const ctr = finNum(terrain.centerElevM);
    const nextMax = Math.max(best.elevM, demMax, ctr != null ? ctr : -Infinity);
    const nextMin = Math.min(finNum(terrain.minElevM), ctr != null ? ctr : Infinity, nextMax);
    return {
      ...terrain, centerElevM: ctr, minElevM: nextMin, maxElevM: nextMax,
      reliefSpanM: Math.max(0, nextMax - nextMin), deltaToMaxM: ctr != null ? (nextMax - ctr) : null,
      highestPoint: fused, peak: fused
    };
  }

  if (hasDem && terrain.highestPoint) {
    const hpLng = finNum(terrain.highestPoint.lng !== undefined ? terrain.highestPoint.lng : terrain.highestPoint.lon);
    const hp = {
      ...terrain.highestPoint, lng: hpLng, lon: hpLng,
      name: typeof terrain.highestPoint.name === 'string' ? terrain.highestPoint.name : '',
      source: terrain.highestPoint.source || 'dem'
    };
    return { ...terrain, highestPoint: hp, peak: hp };
  }
  return terrain || null;
}

