// ViaPeak — 2.5D Terrain Horizon HiDPI sampling, cartographic shading & interior ridge chains

import { normAngle360 } from './geo.js';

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
