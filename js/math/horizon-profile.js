// ViaPeak — 2.5D Terrain Horizon raycasting, shading, ridge chains & LoS visibility math

import { normAngle360 } from './geo.js';

/**
 * Computes apparent vertical elevation angle (degrees) from observer to a distant
 * point, accounting for Earth curvature and standard atmospheric refraction (k=0.13).
 */
export function calcHorizonElevationAngle(obsElevM, targetElevM, distM) {
  const d = Math.max(1, Number(distM) || 1);
  const oE = Number(obsElevM) || 0;
  const tE = Number(targetElevM) || 0;
  const curvatureDropM = 0.87 * (d * d) / (2 * 6371000);
  return (Math.atan2((tE - oE) - curvatureDropM, d) * 180) / Math.PI;
}

/**
 * Peak-preserving 3-tap circular smoothing for rendered ridge silhouettes so
 * DEM elevation lines look silky-smooth and natural without flattening summits.
 */
export function smoothHorizonBand(arr, passes = 2) {
  const n = arr.length;
  let src = arr;
  for (let p = 0; p < passes; p++) {
    const dst = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const c = src[i];
      if (c <= -22) { dst[i] = c; continue; }
      const l = src[(i - 1 + n) % n];
      const r = src[(i + 1) % n];
      if (l > -22 && r > -22) {
        // Slightly preserve sharp local summit peaks while smoothing slopes/stairs
        const avg = 0.22 * l + 0.56 * c + 0.22 * r;
        dst[i] = (c > l && c > r) ? (0.45 * c + 0.55 * avg) : avg;
      } else {
        dst[i] = c;
      }
    }
    src = dst;
  }
  return src;
}

/**
 * Casts high-resolution front-to-back 2.5D rays across logarithmic distance steps (0.12 -> 80 km)
 * using `sampleElevFn(lat, lng)` to build:
 *  - `visSpans`: exact visible terrain slices per ray with 3D hillshading & ridge-edge flags (for 60 FPS 2.5D panorama rendering),
 *  - `cumMax`: exact unsmoothed distance-indexed LoS occlusion envelope,
 *  - `skyline` / `skylineDist` / `bands`: continuous skyline + 5 depth band envelopes.
 */
export function computeHorizonProfile(obsLat, obsLng, obsElevM, sampleElevFn, opts = {}) {
  const numRays = Number(opts.numRays) || 720;
  const eyeHeightM = Number.isFinite(Number(opts.eyeHeightM)) ? Number(opts.eyeHeightM) : 2;
  const maxDistM = Math.max(15000, Number(opts.maxDistM) || 80000);
  const stepCount = Number(opts.stepCount) || 132;
  const baseElev = (Number(obsElevM) || 0) + eyeHeightM;

  // Smooth logarithmic spacing: ~10-50m resolution up close (for z=12 near hills) stretching smoothly to 80km
  const minD = 120;
  const ratio = Math.pow(maxDistM / minD, 1 / Math.max(1, stepCount - 1));
  const sampleDists = new Array(stepCount);
  const sampleBands = new Uint8Array(stepCount);
  for (let s = 0; s < stepCount; s++) {
    const d = Math.round(minD * Math.pow(ratio, s));
    sampleDists[s] = d;
    sampleBands[s] = d <= 3000 ? 0 : d <= 8000 ? 1 : d <= 16000 ? 2 : d <= 30000 ? 3 : 4;
  }

  const rawBands = [
    new Float32Array(numRays),
    new Float32Array(numRays),
    new Float32Array(numRays),
    new Float32Array(numRays),
    new Float32Array(numRays)
  ];
  const skyline = new Float32Array(numRays);
  const skylineDist = new Float32Array(numRays);
  const cumMax = new Float32Array(numRays * stepCount);

  // Compact per-ray visible 2.5D terrain spans for instant shaded panorama rendering
  const rayOffsets = new Int32Array(numRays + 1);
  const spanLo = [];
  const spanHi = [];
  const spanDist = [];
  const spanShade = [];
  const spanFlags = [];

  const R_EARTH = 6371008.8;
  const DEG_TO_RAD = Math.PI / 180;
  const RAD_TO_DEG = 180 / Math.PI;
  const obsLatRad = obsLat * DEG_TO_RAD;
  const sinObsLat = Math.sin(obsLatRad);
  const cosObsLat = Math.cos(obsLatRad);
  const sinDelta = new Float64Array(stepCount);
  const cosDelta = new Float64Array(stepCount);
  for (let s = 0; s < stepCount; s++) {
    const angDist = sampleDists[s] / R_EARTH;
    sinDelta[s] = Math.sin(angDist);
    cosDelta[s] = Math.cos(angDist);
  }
  const degPerM_Lat = 1 / 111320;
  // Crisp NW/W alpine directional sunlight vector (normalized)
  const sunX = -0.62, sunY = 0.45, sunZ = 0.64;

  for (let r = 0; r < numRays; r++) {
    rayOffsets[r] = spanLo.length;
    const azDeg = (r * 360) / numRays;
    const azRad = azDeg * DEG_TO_RAD;
    const sinA = Math.sin(azRad);
    const cosA = Math.cos(azRad);
    let b0 = -25, b1 = -25, b2 = -25, b3 = -25, b4 = -25;
    let runMax = -45;
    let skyD = 4000;
    let prevVisDist = 0;
    let firstValid = false;
    const baseOff = r * stepCount;

    for (let s = 0; s < stepCount; s++) {
      const d = sampleDists[s];
      const sinD = sinDelta[s];
      const cosD = cosDelta[s];
      const sinLat = Math.max(-1, Math.min(1, sinObsLat * cosD + cosObsLat * sinD * cosA));
      const latRad = Math.asin(sinLat);
      const lat = latRad * RAD_TO_DEG;
      const lng = obsLng + Math.atan2(sinA * sinD * cosObsLat, cosD - sinObsLat * sinLat) * RAD_TO_DEG;
      const el = typeof sampleElevFn === 'function' ? sampleElevFn(lat, lng) : null;
      if (el != null && Number.isFinite(el)) {
        const ang = calcHorizonElevationAngle(baseElev, el, d);
        const bIdx = sampleBands[s];
        if (bIdx === 0 && ang > b0) b0 = ang;
        else if (bIdx === 1 && ang > b1) b1 = ang;
        else if (bIdx === 2 && ang > b2) b2 = ang;
        else if (bIdx === 3 && ang > b3) b3 = ang;
        else if (bIdx === 4 && ang > b4) b4 = ang;

        if (!firstValid || ang > runMax) {
          // Compute local 3D surface normal & hillshade ONLY on genuinely visible terrain slices
          const hStep = d < 8500 ? Math.max(30, d * 0.025) : Math.max(120, Math.min(350, d * 0.018));
          const localDegPerM_Lng = degPerM_Lat / Math.max(0.05, Math.cos(latRad));
          const eEast = sampleElevFn(lat, lng + hStep * localDegPerM_Lng);
          const eNorth = sampleElevFn(lat + hStep * degPerM_Lat, lng);
          let shade = 0.56;
          if (eEast != null && Number.isFinite(eEast) && eNorth != null && Number.isFinite(eNorth)) {
            const dzdx = (eEast - el) / hStep;
            const dzdy = (eNorth - el) / hStep;
            const invLen = 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
            const nx = -dzdx * invLen, ny = -dzdy * invLen, nz = invLen;
            const dot = nx * sunX + ny * sunY + nz * sunZ;
            shade = Math.max(0.14, Math.min(1, 0.18 + Math.max(0, dot) * 0.88));
          }
          const loAng = firstValid ? runMax : -35;
          const isRidge = firstValid && prevVisDist > 0 && ((d - prevVisDist) > Math.max(340, prevVisDist * 0.22));
          spanLo.push(loAng);
          spanHi.push(ang);
          spanDist.push(d);
          spanShade.push(shade);
          spanFlags.push(isRidge ? 1 : 0);
          runMax = ang;
          skyD = d;
          prevVisDist = d;
          firstValid = true;
        }
      }
      cumMax[baseOff + s] = runMax;
    }

    // Mark final visible slice on this ray as skyline crest
    if (spanFlags.length > rayOffsets[r]) {
      spanFlags[spanFlags.length - 1] |= 2;
    }

    rawBands[0][r] = b0;
    rawBands[1][r] = b1;
    rawBands[2][r] = b2;
    rawBands[3][r] = b3;
    rawBands[4][r] = b4;
    skyline[r] = runMax > -30 ? runMax : -25;
    skylineDist[r] = skyD;
  }
  rayOffsets[numRays] = spanLo.length;

  const bands = rawBands.map(arr => smoothHorizonBand(arr, 1));
  let minAngle = 90, maxAngle = -90;
  for (let r = 0; r < numRays; r++) {
    const sky = skyline[r];
    if (sky > -25) {
      if (sky < minAngle) minAngle = sky;
      if (sky > maxAngle) maxAngle = sky;
    }
  }

  if (maxAngle < minAngle) { minAngle = -4; maxAngle = 14; }
  return {
    numRays,
    sampleDists,
    stepCount,
    bands,
    skyline,
    skylineDist,
    cumMax,
    visSpans: {
      rayOffsets,
      angLo: Float32Array.from(spanLo),
      angHi: Float32Array.from(spanHi),
      distM: Float32Array.from(spanDist),
      shade: Float32Array.from(spanShade),
      flags: Uint8Array.from(spanFlags)
    },
    obsElevM: baseElev,
    minAngle,
    maxAngle
  };
}

/**
 * Linearly interpolates a horizon profile angle array (either a specific depth band
 * 0..4 or `skyline` when depthBand < 0) at fractional azimuth `azDeg`.
 */
export function sampleHorizonRidgeAngle(profile, depthBand, azDeg) {
  if (!profile || !profile.bands) return null;
  const arr = depthBand >= 0 && depthBand < profile.bands.length ? profile.bands[depthBand] : profile.skyline;
  if (!arr || !arr.length) return null;
  const numRays = profile.numRays || arr.length;
  const normAz = normAngle360(azDeg);
  const rf = (normAz * numRays) / 360;
  const r0 = Math.floor(rf) % numRays;
  const r1 = (r0 + 1) % numRays;
  const frac = rf - Math.floor(rf);
  const a0 = arr[r0], a1 = arr[r1];
  if (a0 > -22 && a1 > -22) return a0 + (a1 - a0) * frac;
  const mx = Math.max(a0, a1);
  return mx > -22 ? mx : null;
}

/**
 * Interpolates the foreground cumulative blocking angle (degrees) along ray `azDeg`
 * strictly up to `checkRatio * distM` (default 0.96). Returns null if unobstructed/unavailable.
 */
export function sampleHorizonBlockingAngle(profile, azDeg, distM, checkRatio = 0.96) {
  if (!profile || !profile.cumMax || !profile.sampleDists || !profile.stepCount) return null;
  const ratio = Number.isFinite(Number(checkRatio)) ? Math.max(0.5, Math.min(1, Number(checkRatio))) : 0.96;
  const dCheck = Math.max(0, Number(distM) * ratio);
  if (dCheck < profile.sampleDists[0]) return null;
  const numRays = profile.numRays || 360;
  const normAz = normAngle360(azDeg);
  const rf = (normAz * numRays) / 360;
  const r0 = Math.floor(rf) % numRays;
  const r1 = (r0 + 1) % numRays;
  const frac = rf - Math.floor(rf);
  let sIdx = -1;
  for (let s = 0; s < profile.stepCount; s++) {
    if (profile.sampleDists[s] <= dCheck) sIdx = s;
    else break;
  }
  if (sIdx < 0) return null;
  const b0 = profile.cumMax[r0 * profile.stepCount + sIdx];
  const b1 = profile.cumMax[r1 * profile.stepCount + sIdx];
  const blockingAng = (b0 > -35 && b1 > -35) ? (b0 + (b1 - b0) * frac) : Math.max(b0, b1);
  return Number.isFinite(blockingAng) && blockingAng > -35 ? blockingAng : null;
}

/**
 * Strict Line-of-Sight check: returns true ONLY if a target at (azDeg, distM, targetAngleDeg)
 * genuinely clears the intervening terrain along the ray up to `0.96 * distM` (0.04 deg tolerance).
 */
export function checkHorizonVisibility(profile, azDeg, distM, targetAngleDeg) {
  const blockingAng = sampleHorizonBlockingAngle(profile, azDeg, distM, 0.96);
  if (blockingAng == null || blockingAng <= -30) return true;
  return Number(targetAngleDeg) >= blockingAng - 0.04;
}
