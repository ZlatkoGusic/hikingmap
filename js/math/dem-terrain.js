// ViaPeak — Pure Offline DEM Terrain Math (Level 1: imports only ./geo.js, pure browser-free ESM)
// Bilinear sampling, Horn 3x3 slope/aspect, 4 slope zones, TPI classification,
// ISA barometric pressure, lapse-rate temperature delta, and 72-azimuth Earth-curvature horizon profile.

import { normAngle360 } from './geo.js';

export const DEM_EARTH_RADIUS_M = 6371008.8;
export const DEM_REFRACTION_COEFF = 0.13;
export const DEM_HORIZON_STEP_DEG = 5;
export const DEM_HORIZON_AZIMUTH_COUNT = 72;

const COMPASS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const DEM_SLOPE_ZONES = Object.freeze({
  gentle: Object.freeze({ id: 'gentle', label: 'Blag nagib', short: 'Blag' }),
  steep: Object.freeze({ id: 'steep', label: 'Strmo', short: 'Strmo' }),
  avalanche: Object.freeze({ id: 'avalanche', label: 'Lavinska zona', short: 'Lavinska' }),
  extreme: Object.freeze({ id: 'extreme', label: 'Ekstremno', short: 'Ekstremno' })
});

/**
 * Decodes a Mapzen Terrarium RGB triplet into elevation in meters.
 * Formula: (R * 256 + G + B / 256) - 32768.
 */
export function decodeTerrariumPixel(r, g, b) {
  const rn = Number(r);
  const gn = Number(g);
  const bn = Number(b);
  if (!Number.isFinite(rn) || !Number.isFinite(gn) || !Number.isFinite(bn)) return NaN;
  return (rn * 256 + gn + bn / 256) - 32768;
}

/**
 * Computes Web Mercator ground resolution (meters per pixel) at latitude and zoom.
 */
export function demMetersPerPixel(latDeg, z, tileSize = 256) {
  const lat = Number(latDeg);
  const zoom = Number(z);
  const ts = Number(tileSize) || 256;
  if (!Number.isFinite(lat) || !Number.isFinite(zoom)) return NaN;
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const cosLat = Math.cos((clampedLat * Math.PI) / 180);
  const worldPx = ts * Math.pow(2, zoom);
  return (2 * Math.PI * DEM_EARTH_RADIUS_M * cosLat) / worldPx;
}

/**
 * Bilinearly samples a 2D row-major elevation grid (Float32Array / Array) at fractional (fx, fy).
 * Gracefully degrades to weighted valid corners if any corner is non-finite.
 */
export function sampleBilinear(grid, w, h, fx, fy) {
  if (!grid || w < 1 || h < 1 || !Number.isFinite(fx) || !Number.isFinite(fy)) return NaN;
  const cx = Math.max(0, Math.min(w - 1, fx));
  const cy = Math.max(0, Math.min(h - 1, fy));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;

  const z00 = grid[y0 * w + x0];
  const z10 = grid[y0 * w + x1];
  const z01 = grid[y1 * w + x0];
  const z11 = grid[y1 * w + x1];

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  if (Number.isFinite(z00) && Number.isFinite(z10) && Number.isFinite(z01) && Number.isFinite(z11)) {
    return z00 * w00 + z10 * w10 + z01 * w01 + z11 * w11;
  }
  let sum = 0;
  let wSum = 0;
  if (Number.isFinite(z00)) { sum += z00 * w00; wSum += w00; }
  if (Number.isFinite(z10)) { sum += z10 * w10; wSum += w10; }
  if (Number.isFinite(z01)) { sum += z01 * w01; wSum += w01; }
  if (Number.isFinite(z11)) { sum += z11 * w11; wSum += w11; }
  return wSum > 0 ? sum / wSum : NaN;
}

/**
 * Classifies terrain slope (degrees) into 4 mountaineering/avalanche safety zones:
 * gentle (<25°), steep (25–30°), avalanche (30–45°), extreme (>=45°).
 */
export function classifySlopeZone(slopeDeg) {
  const s = Number(slopeDeg);
  if (!Number.isFinite(s) || s < 25) return DEM_SLOPE_ZONES.gentle;
  if (s < 30) return DEM_SLOPE_ZONES.steep;
  if (s < 45) return DEM_SLOPE_ZONES.avalanche;
  return DEM_SLOPE_ZONES.extreme;
}

/**
 * Converts aspect azimuth in degrees [0..360) to 8-point compass direction (N..NW).
 */
export function aspectDegToCompass(deg) {
  if (!Number.isFinite(deg)) return '—';
  const norm = normAngle360(deg);
  return COMPASS_8[Math.round(norm / 45) % 8];
}

/**
 * Computes terrain slope (deg & %), downhill aspect (deg & compass) and safety zone
 * from a 3x3 elevation neighborhood [z00,z10,z20, z01,z11,z21, z02,z12,z22] (x->East, y->South)
 * using Horn's 1981 weighted finite-difference kernel.
 */
export function computeSlopeAspectHorn(z3x3, cellSizeM) {
  const cell = Number(cellSizeM);
  if (!z3x3 || z3x3.length < 9 || !Number.isFinite(cell) || cell <= 0) {
    return null;
  }
  const center = Number(z3x3[4]);
  if (!Number.isFinite(center)) return null;
  const g = new Float64Array(9);
  for (let i = 0; i < 9; i++) {
    const v = Number(z3x3[i]);
    g[i] = Number.isFinite(v) ? v : center;
  }

  const dzdx = ((g[2] + 2 * g[5] + g[8]) - (g[0] + 2 * g[3] + g[6])) / (8 * cell);
  const dzdy = ((g[6] + 2 * g[7] + g[8]) - (g[0] + 2 * g[1] + g[2])) / (8 * cell);
  const grad = Math.hypot(dzdx, dzdy);
  const slopeDeg = (Math.atan(grad) * 180) / Math.PI;
  const slopePct = grad * 100;

  let aspectDeg = null;
  let aspectCompass = '—';
  if (slopeDeg >= 0.5) {
    // Downhill vector in (East, North) coordinates is (-dzdx, +dzdy) since y points South
    aspectDeg = normAngle360((Math.atan2(-dzdx, dzdy) * 180) / Math.PI);
    aspectCompass = aspectDegToCompass(aspectDeg);
  }

  return {
    slopeDeg,
    slopePct,
    aspectDeg,
    aspectCompass,
    zone: classifySlopeZone(slopeDeg)
  };
}

/**
 * Computes Topographic Position Index (TPI) relative to a surrounding elevation ring
 * and classifies landform as ridge (>= +15 m), valley (<= -15 m), or slope.
 */
export function computeTpiAndClass(centerElevM, ringElevsM, thresholdM = 15) {
  const c = Number(centerElevM);
  if (!Number.isFinite(c) || !ringElevsM || !ringElevsM.length) return null;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < ringElevsM.length; i++) {
    const v = Number(ringElevsM[i]);
    if (Number.isFinite(v)) {
      sum += v;
      count++;
    }
  }
  if (count === 0) return null;
  const tpiM = c - sum / count;
  const thr = Number.isFinite(thresholdM) && thresholdM > 0 ? thresholdM : 15;
  if (tpiM >= thr) return { tpiM, id: 'ridge', label: 'Greben / vrh' };
  if (tpiM <= -thr) return { tpiM, id: 'valley', label: 'Dolina / uvala' };
  return { tpiM, id: 'slope', label: 'Padina' };
}

/**
 * Standard Atmosphere (ISA) barometric pressure in hPa for a given elevation in meters.
 */
export function stdPressureHpa(elevM) {
  const h = Number(elevM);
  if (!Number.isFinite(h)) return NaN;
  const clamped = Math.max(-500, Math.min(11000, h));
  return 1013.25 * Math.pow(Math.max(0.01, 1 - 2.25577e-5 * clamped), 5.25588);
}

/**
 * Standard environmental temperature delta (°C) for an elevation change deltaElevM (m):
 * -6.5°C per +1000 m ascent.
 */
export function tempDeltaC(deltaElevM) {
  const d = Number(deltaElevM);
  if (!Number.isFinite(d)) return NaN;
  return -6.5 * (d / 1000);
}

/**
 * Builds progressive raymarch distances (meters) from minDistM up to maxDistM.
 */
function buildHorizonDistances(minDistM, maxDistM, stepCount) {
  const dists = [];
  const lo = Math.max(30, Number(minDistM) || 120);
  const hi = Math.max(lo, Number(maxDistM) || 10000);
  const n = Math.max(4, Math.min(64, Math.round(Number(stepCount) || 28)));
  const ratio = Math.pow(hi / lo, 1 / (n - 1));
  for (let i = 0; i < n; i++) {
    dists.push(Math.round(lo * Math.pow(ratio, i)));
  }
  dists[n - 1] = hi;
  return dists;
}

/**
 * Computes a 72-azimuth (5° step) skyline horizon elevation angle profile up to maxDistM (default 10 km),
 * accounting for Earth curvature and standard atmospheric refraction (k = 0.13).
 *
 * @param {number} obsElevM Observer ground elevation in meters
 * @param {(azDeg: number, distM: number) => number} sampleAtAzDist Returns elevation (m) or NaN if uncached
 * @param {object} [opts]
 */
export function computeDemHorizonProfile(obsElevM, sampleAtAzDist, opts = {}) {
  const obs = Number(obsElevM);
  if (!Number.isFinite(obs) || typeof sampleAtAzDist !== 'function') return null;

  const eyeH = Number.isFinite(opts.eyeHeightM) ? opts.eyeHeightM : 1.7;
  const obsH = obs + eyeH;
  const stepDeg = Number(opts.stepDeg) > 0 ? Number(opts.stepDeg) : DEM_HORIZON_STEP_DEG;
  const count = Math.round(360 / stepDeg);
  const maxDistM = Number(opts.maxDistM) > 0 ? Number(opts.maxDistM) : 10000;
  const distances = Array.isArray(opts.distancesM) && opts.distancesM.length
    ? opts.distancesM
    : buildHorizonDistances(opts.minDistM || 120, maxDistM, opts.stepCount || 28);
  const k = Number.isFinite(opts.refractionCoeff) ? opts.refractionCoeff : DEM_REFRACTION_COEFF;
  const curvFactor = (1 - k) / (2 * DEM_EARTH_RADIUS_M);

  const anglesDeg = new Float32Array(count);
  const peakDistM = new Float32Array(count);
  let validCount = 0;
  let maxAltDeg = -90;
  let minAltDeg = 90;
  let sumAlt = 0;

  for (let i = 0; i < count; i++) {
    const azDeg = i * stepDeg;
    let bestAngle = -90;
    let bestDist = 0;
    let hasSample = false;

    for (let j = 0; j < distances.length; j++) {
      const d = distances[j];
      if (!Number.isFinite(d) || d <= 0) continue;
      const z = sampleAtAzDist(azDeg, d);
      if (!Number.isFinite(z)) continue;
      hasSample = true;
      const dropM = curvFactor * d * d;
      const altDeg = (Math.atan2(z - obsH - dropM, d) * 180) / Math.PI;
      if (altDeg > bestAngle) {
        bestAngle = altDeg;
        bestDist = d;
      }
    }

    if (hasSample) {
      anglesDeg[i] = bestAngle;
      peakDistM[i] = bestDist;
      validCount++;
      if (bestAngle > maxAltDeg) maxAltDeg = bestAngle;
      if (bestAngle < minAltDeg) minAltDeg = bestAngle;
      sumAlt += bestAngle;
    } else {
      anglesDeg[i] = NaN;
      peakDistM[i] = 0;
    }
  }

  return {
    stepDeg,
    count,
    maxDistM,
    anglesDeg,
    peakDistM,
    validCount,
    maxAltDeg: validCount ? maxAltDeg : NaN,
    minAltDeg: validCount ? minAltDeg : NaN,
    meanAltDeg: validCount ? sumAlt / validCount : NaN
  };
}

/**
 * Formats elevation in meters as clean localized string (e.g. '1 428 m' or '— m').
 */
export function formatElevationMeters(elevM) {
  const e = Number(elevM);
  if (!Number.isFinite(e)) return '— m';
  return Math.round(e) + ' m';
}

/**
 * Formats terrain slope in degrees and percent (e.g. '32° (62%)').
 */
export function formatSlopeDegPct(slopeDeg, slopePct) {
  const d = Number(slopeDeg);
  if (!Number.isFinite(d)) return '—';
  const p = Number.isFinite(slopePct) ? slopePct : Math.tan((d * Math.PI) / 180) * 100;
  return Math.round(d) + '° (' + Math.round(p) + '%)';
}
