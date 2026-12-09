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
 * Computes optimal HiDPI canvas backing dimensions and dynamic DEM sampling density
 * for the 2.5D Panoramski Horizont so wide PC monitors and Retina screens render razor-sharp
 * ridges, hills, and labels without upscaling blur.
 */
export function calcHorizonSamplingSpec(viewportW, viewportH, dpr, fovDeg) {
  const cssW = Math.max(1, Math.round(Number(viewportW) || 360));
  const cssH = Math.max(1, Math.round(Number(viewportH) || 220));
  const effDpr = Math.max(1, Math.min(3, Number(dpr) || 1));
  const fov = Math.max(10, Math.min(120, Number(fovDeg) || 33));
  const canvasW = Math.max(1, Math.round(cssW * effDpr));
  const canvasH = Math.max(1, Math.round(cssH * effDpr));

  // Scale 360° ray density to viewport width so the visible FOV has dense DEM rays on wide PC monitors
  const targetFovRays = Math.max(180, Math.min(480, Math.round(cssW * 0.34)));
  const rawRays = (targetFovRays * 360) / fov;
  const numRays = Math.max(1800, Math.min(4320, Math.ceil(rawRays / 360) * 360));
  const stepCount = cssW >= 1200 ? 176 : (cssW >= 768 ? 156 : 132);
  const skylineCols = Math.max(240, Math.min(1600, Math.round(cssW * 0.9)));

  return {
    cssW,
    cssH,
    dpr: effDpr,
    canvasW,
    canvasH,
    numRays,
    stepCount,
    skylineCols
  };
}

/**
 * Computes minimalist cartographic RGB color for a visible terrain pixel given real
 * distance (meters), 3D directional hillshade (0..1), and whether it is a ridge/skyline crest.
 * Hills are rendered in pure white to subtle white-light-gray depth layers with delicate relief
 * shading, paired with crisp black ridge and skyline contour lines.
 */
export function shadeHorizonTerrainPixel(distM, shade, isSkyline, isRidge) {
  const dKm = Math.max(0.1, Number(distM) || 0.1) / 1000;
  const sRaw = Math.max(0.1, Math.min(1, Number(shade) || 0.5));
  // Smooth logarithmic depth factor (0 = immediate foreground, 1 = 80km far horizon)
  const depth = Math.max(0, Math.min(1, Math.log(1 + dKm * 0.24) / Math.log(1 + 80 * 0.24)));

  if (isSkyline) {
    // Razor-sharp ink-black skyline contour (subtly softened to dark charcoal only at extreme distance)
    const base = 12 + depth * 28;
    return [
      Math.round(base),
      Math.round(base + 3),
      Math.round(base + 8)
    ];
  }
  if (isRidge) {
    // Crisp black interior ridge crest line separating foreground hills from mountains behind them
    const base = 16 + depth * 38;
    return [
      Math.round(base),
      Math.round(base + 4),
      Math.round(base + 9)
    ];
  }

  // Pure white foreground hills gently stepping to very soft light-gray depth layers on distant ranges
  // with subtle directional hillshade modeling (sunlit faces pure white, shaded slopes light paper-gray)
  const baseWhite = 254 - depth * 24; // 254 (pure white near) -> 230 (very light pale gray far)
  const shadeDrop = (1 - sRaw) * (16 - depth * 6); // gentle cartographic slope modeling
  const lum = Math.max(206, Math.min(255, baseWhite - shadeDrop));
  const coolTint = depth * 3.5;

  return [
    Math.max(0, Math.min(255, Math.round(lum - coolTint * 0.6))),
    Math.max(0, Math.min(255, Math.round(lum - coolTint * 0.15))),
    Math.max(0, Math.min(255, Math.round(Math.min(255, lum + coolTint * 0.5))))
  ];
}

/**
 * Extracts smooth, continuous interior ridge crest polylines from `profile.visSpans` within
 * the active viewing cone `[viewAzDeg - fovDeg/2, viewAzDeg + fovDeg/2]`, handling seamless
 * 0°/360° North wraparound. Each returned chain is a true physical ridge crest ready for
 * razor-sharp vector stroke rendering at native HiDPI canvas resolution.
 */
export function extractHorizonRidgeChains(profile, viewAzDeg, fovDeg) {
  if (!profile || !profile.visSpans || !profile.numRays) return [];
  const { rayOffsets, angLo, distM, flags } = profile.visSpans;
  const numRays = profile.numRays;
  const halfFov = (Number(fovDeg) || 33) / 2;
  const padDeg = Math.max(0.8, (360 / numRays) * 2);
  const spanDeg = halfFov + padDeg;
  const viewAz = normAngle360(viewAzDeg);

  // Step across rays covering [viewAz - spanDeg, viewAz + spanDeg] in continuous relative-angle order
  const stepDeg = 360 / numRays;
  const startIdx = Math.floor((viewAz - spanDeg) / stepDeg);
  const endIdx = Math.ceil((viewAz + spanDeg) / stepDeg);

  let active = [];
  const finished = [];

  for (let idx = startIdx; idx <= endIdx; idx++) {
    const r = ((idx % numRays) + numRays) % numRays;
    const rayAz = idx * stepDeg;
    const relAz = rayAz - viewAz;
    const iStart = rayOffsets[r];
    const iEnd = rayOffsets[r + 1];

    // Gather interior ridge crests on this ray (bit 1 = foreground ridge ends & farther ridge emerges)
    const pts = [];
    for (let i = iStart + 1; i < iEnd; i++) {
      if (flags[i] & 1) {
        const fgDist = distM[i - 1];
        const ang = angLo[i];
        if (ang > -24) {
          pts.push({ relAz, ang, distM: fgDist, used: false });
        }
      }
    }

    const nextActive = [];
    for (let a = 0; a < active.length; a++) {
      const chain = active[a];
      const last = chain.pts[chain.pts.length - 1];
      let bestJ = -1;
      let bestScore = Infinity;
      for (let j = 0; j < pts.length; j++) {
        if (pts[j].used) continue;
        const dAng = Math.abs(pts[j].ang - last.ang);
        if (dAng > 1.35) continue;
        const maxD = Math.max(400, chain.lastDistM, pts[j].distM);
        const relDistDiff = Math.abs(pts[j].distM - chain.lastDistM) / maxD;
        if (relDistDiff > 0.42) continue;
        const score = dAng + relDistDiff * 1.4;
        if (score < bestScore) {
          bestScore = score;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        pts[bestJ].used = true;
        chain.pts.push({ relAz: pts[bestJ].relAz, ang: pts[bestJ].ang });
        chain.lastDistM = pts[bestJ].distM;
        chain.distSum += pts[bestJ].distM;
        chain.distCount += 1;
        chain.gap = 0;
        nextActive.push(chain);
      } else if (chain.gap < 1) {
        // Allow 1-ray bridge across tiny DEM flat spots without breaking a continuous mountain ridge
        chain.gap += 1;
        nextActive.push(chain);
      } else if (chain.pts.length >= 3) {
        finished.push({
          distM: chain.distSum / Math.max(1, chain.distCount),
          pts: chain.pts
        });
      }
    }

    for (let j = 0; j < pts.length; j++) {
      if (!pts[j].used) {
        nextActive.push({
          pts: [{ relAz: pts[j].relAz, ang: pts[j].ang }],
          lastDistM: pts[j].distM,
          distSum: pts[j].distM,
          distCount: 1,
          gap: 0
        });
      }
    }
    active = nextActive;
  }

  for (let a = 0; a < active.length; a++) {
    if (active[a].pts.length >= 3) {
      finished.push({
        distM: active[a].distSum / Math.max(1, active[a].distCount),
        pts: active[a].pts
      });
    }
  }

  // Sort far-to-near so nearer foreground ridge ink strokes cleanly layer above distant ridges
  finished.sort((a, b) => b.distM - a.distM);
  return finished;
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

  const cosLat = Math.max(0.05, Math.cos((obsLat * Math.PI) / 180));
  const degPerM_Lat = 1 / 111320;
  const degPerM_Lng = 1 / (111320 * cosLat);
  // Crisp NW/W alpine directional sunlight vector (normalized)
  const sunX = -0.62, sunY = 0.45, sunZ = 0.64;

  for (let r = 0; r < numRays; r++) {
    rayOffsets[r] = spanLo.length;
    const azDeg = (r * 360) / numRays;
    const azRad = (azDeg * Math.PI) / 180;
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
      const lat = obsLat + cosA * d * degPerM_Lat;
      const lng = obsLng + sinA * d * degPerM_Lng;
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
          const eEast = sampleElevFn(lat, lng + hStep * degPerM_Lng);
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
 * 0..3 or `skyline` when depthBand < 0) at fractional azimuth `azDeg`.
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
 * Strict Line-of-Sight check: returns true ONLY if a target at (azDeg, distM, targetAngleDeg)
 * genuinely clears the intervening terrain along the ray up to `0.95 * distM`.
 */
export function checkHorizonVisibility(profile, azDeg, distM, targetAngleDeg) {
  if (!profile || !profile.cumMax || !profile.sampleDists || !profile.stepCount) return true;
  const dCheck = Math.max(0, Number(distM) * 0.95);
  if (dCheck < profile.sampleDists[0]) return true;
  const numRays = profile.numRays || 360;
  const normAz = normAngle360(azDeg);
  const rf = (normAz * numRays) / 360;
  const r0 = Math.floor(rf) % numRays;
  const r1 = (r0 + 1) % numRays;
  const frac = rf - Math.floor(rf);
  // Find last sample step strictly before dCheck
  let sIdx = -1;
  for (let s = 0; s < profile.stepCount; s++) {
    if (profile.sampleDists[s] <= dCheck) sIdx = s;
    else break;
  }
  if (sIdx < 0) return true;
  const b0 = profile.cumMax[r0 * profile.stepCount + sIdx];
  const b1 = profile.cumMax[r1 * profile.stepCount + sIdx];
  const blockingAng = (b0 > -24 && b1 > -24) ? (b0 + (b1 - b0) * frac) : Math.max(b0, b1);
  if (!Number.isFinite(blockingAng) || blockingAng <= -24) return true;
  // Strict physical visibility: tiny 0.03 deg rounding epsilon only (prevents hidden peaks bleeding over ridges)
  return Number(targetAngleDeg) >= blockingAng - 0.03;
}
