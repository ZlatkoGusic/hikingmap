// ViaPeak — 2.5D Terrain Horizon pitch range, sight reach, anti-collision label layout & visible list

import { normAngle360, shortestAngleDelta } from './geo.js';
import { sampleHorizonRidgeAngle } from './horizon-profile.js';

/**
 * Computes STRICT 1:1 human-eye optical vertical pitch bounds [pMin, pMax] where
 * vertical degrees per pixel === horizontal degrees per pixel (zero vertical stretching!),
 * matching real eye & camera proportions anywhere on Earth.
 */
export function calcHorizonPitchRange(profile, viewAzDeg, fovDeg, width, height, pitchOffDeg = 0) {
  const W = Math.max(120, Number(width) || 360);
  const H = Math.max(100, Number(height) || 220);
  const fov = Math.max(35, Number(fovDeg) || 56);
  const topPad = 30, botPad = 14;
  const plotH = Math.max(40, H - topPad - botPad);

  // STRICT 1:1 optical human-eye proportion (pxPerDegY === pxPerDegX — zero distortion!)
  const pxPerDeg = W / fov;
  const pSpan = plotH / pxPerDeg;

  let localMax = 5;
  if (profile && profile.skyline && profile.skyline.length) {
    const half = fov / 2;
    let mx = -30;
    for (let d = -half; d <= half; d += 2) {
      const a = sampleHorizonRidgeAngle(profile, -1, viewAzDeg + d);
      if (a != null && a > mx) mx = a;
    }
    if (mx > -25) localMax = mx;
  }
  const globalMax = profile && Number.isFinite(profile.maxAngle) ? profile.maxAngle : localMax;
  const refMax = Math.max(localMax, Math.min(globalMax, localMax + 3.5));

  // Place highest local peak cleanly below ~42% sky headroom (natural eye framing + label room)
  const skyHeadroom = pSpan * 0.44;
  const clampedOff = Math.max(-18, Math.min(24, Number(pitchOffDeg) || 0));
  const pMax = refMax + skyHeadroom + clampedOff;
  const pMin = pMax - pSpan;
  return { pMin, pMax, pSpan, pxPerDeg };
}

/**
 * Computes how far the observer's unobstructed line-of-sight reaches in the current
 * viewing sector (meters), used to auto-zoom the bottom 2D topo map to the exact sight horizon.
 */
export function calcHorizonViewReachM(profile, targets, viewAzDeg, fovDeg) {
  const fov = Math.max(30, Number(fovDeg) || 56);
  const half = fov / 2;

  let maxVisTargetM = 0;
  const list = Array.isArray(targets) ? targets : [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t || !t.visible) continue;
    if (Math.abs(shortestAngleDelta(viewAzDeg, t.azDeg)) <= half + 2) {
      if (t.distM > maxVisTargetM) maxVisTargetM = t.distM;
    }
  }

  let skyReachM = 0;
  if (profile && profile.skylineDist && profile.skylineDist.length) {
    const numRays = profile.numRays || profile.skylineDist.length;
    const dists = [];
    for (let d = -half; d <= half; d += 2) {
      const az = normAngle360(viewAzDeg + d);
      const r = Math.round((az * numRays) / 360) % numRays;
      const sd = profile.skylineDist[r];
      if (Number.isFinite(sd) && sd > 0) dists.push(sd);
    }
    if (dists.length) {
      dists.sort((a, b) => a - b);
      skyReachM = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.85))];
    }
  }

  const raw = Math.max(maxVisTargetM * 1.12, skyReachM * 1.05);
  return Math.round(Math.max(3500, Math.min(80000, raw || 12000)));
}

/**
 * Projects horizon targets into current FOV canvas coordinates, selects the
 * center-reticle locked target, and performs multi-tier anti-collision layout
 * so mountain/peak labels stay crisp and never overlap.
 */
export function layoutHorizonLabels(targets, viewAzDeg, fovDeg, width, height, pitchMinDeg, pitchMaxDeg) {
  const W = Math.max(100, Number(width) || 360);
  const H = Math.max(100, Number(height) || 240);
  const fov = Math.max(30, Number(fovDeg) || 84);
  const halfFov = fov / 2;
  const pMin = Number.isFinite(Number(pitchMinDeg)) ? Number(pitchMinDeg) : -6;
  const pMax = Number.isFinite(Number(pitchMaxDeg)) ? Number(pitchMaxDeg) : 22;
  const pSpan = Math.max(6, pMax - pMin);
  const topPad = 30;
  const botPad = 14;
  const plotH = Math.max(40, H - topPad - botPad);

  const list = Array.isArray(targets) ? targets : [];
  const inView = [];

  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t || !t.visible) continue;
    const dAz = shortestAngleDelta(viewAzDeg, t.azDeg);
    if (Math.abs(dAz) > halfFov + 3) continue;
    const x = W * 0.5 + (dAz / fov) * W;
    const rawAng = Number.isFinite(Number(t.anchorAngleDeg)) ? Number(t.anchorAngleDeg) : Number(t.elevAngleDeg);
    const clampedAng = Math.max(pMin, Math.min(pMax, rawAng));
    const y = topPad + (1 - (clampedAng - pMin) / pSpan) * plotH;
    inView.push({ ...t, dAz, x, y });
  }

  // Strict line-of-sight only: never display occluded peaks/mountains hidden behind closer ridges
  const filtered = inView;

  // Find center-reticle locked target (closest to 0 deg within +-14 deg)
  let locked = null;
  let bestLockScore = Infinity;
  for (let i = 0; i < filtered.length; i++) {
    const t = filtered[i];
    if (Math.abs(t.dAz) > 14) continue;
    const sc = Math.abs(t.dAz);
    if (sc < bestLockScore) {
      bestLockScore = sc;
      locked = t;
    }
  }

  // Sort candidates: locked first, then by score (prominence)
  const ordered = filtered.slice().sort((a, b) => {
    if (a === locked) return -1;
    if (b === locked) return 1;
    return b.score - a.score;
  });

  const placed = [];
  const extraDots = [];
  const tiers = 5;
  const maxLabels = Math.min(11, Math.max(6, Math.floor(W / 34)));
  for (let i = 0; i < ordered.length; i++) {
    const t = ordered[i];
    if (t.x < 12 || t.x > W - 12) continue;
    if (placed.length >= maxLabels) {
      extraDots.push({ ...t, isLocked: t === locked, unlabeled: true });
      continue;
    }
    const fullTxt = t.name + ' · ' + t.eleM + 'm';
    const dispLen = fullTxt.length > 20 ? 18 : fullTxt.length;
    const estW = Math.min(144, Math.max(66, dispLen * 6.5 + 16));
    const halfW = estW / 2;
    const lx = Math.max(halfW + 6, Math.min(W - halfW - 6, t.x));
    let chosenY = null;
    for (let tier = 0; tier < tiers; tier++) {
      const candY = Math.max(topPad + 12, Math.min(t.y - 18 - tier * 23, H - botPad - 10));
      let collides = false;
      for (let j = 0; j < placed.length; j++) {
        const p = placed[j];
        if (Math.abs(p.lx - lx) < (p.halfW + halfW + 8) && Math.abs(p.ly - candY) < 21) {
          collides = true;
          break;
        }
        // Keep label pill cleanly clear of already-placed summit diamonds (zero pill-over-diamond overlap)
        if (Math.abs(p.x - lx) < (halfW + 8) && Math.abs(p.y - candY) < 14) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        chosenY = candY;
        break;
      }
    }
    if (chosenY === null) {
      extraDots.push({ ...t, isLocked: t === locked, unlabeled: true });
      continue;
    }
    placed.push({
      ...t,
      lx,
      ly: chosenY,
      halfW,
      isLocked: t === locked
    });
  }

  return { placed, extraDots, locked };
}

/**
 * Formats complete, hiker-friendly metadata for any visible horizon target
 * (type, elevation, relative climb, air distance, bearing, elevation angle,
 * average grade, depth band label, rough Naismith hiking effort, and GPS coordinates).
 */
export function formatHorizonTargetDetails(target, obs) {
  if (!target) return null;
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const normAz = normAngle360(target.azDeg);
  const dirTxt = dirs[Math.round(normAz / 22.5) % 16];
  const typeMap = {
    mountain: 'Planina',
    ridge: 'Greben',
    peak: 'Vrh',
    volcano: 'Vulkan',
    hill: 'Brdo',
    viewpoint: 'Vidikovac',
    saddle: 'Prevoj'
  };
  const subKey = target.subKind || target.kind || 'peak';
  const typeLabel = typeMap[subKey] || 'Vrh';
  const distM = Math.max(1, Math.round(Number(target.distM) || 0));
  const distTxt = distM >= 1000 ? (distM / 1000).toFixed(1) + ' km' : distM + ' m';
  const eleM = Math.round(Number(target.eleM) || 0);
  const obsEle = obs && Number.isFinite(Number(obs.ele)) ? Number(obs.ele) : (eleM - (Number(target.relElevM) || 0));
  const relElevM = Number.isFinite(Number(target.relElevM)) ? Math.round(Number(target.relElevM)) : Math.round(eleM - obsEle);
  const gradePct = Math.round((relElevM / distM) * 1000) / 10;
  const depthLabels = [
    'Prvi plan · 0–3 km',
    'Blizu · 3–8 km',
    'Srednje · 8–16 km',
    'Daleko · 16–30 km',
    'Horizont · 30+ km'
  ];
  const bIdx = Math.max(0, Math.min(4, Number(target.depthBand) || 0));
  const depthLabel = depthLabels[bIdx];

  // Rough Naismith hiking effort estimate (assuming ~1.3x real trail winding factor) for reachable peaks <= 25 km
  let estHikeMin = null;
  let estHikeTxt = '';
  if (distM <= 25000) {
    const trailKm = (distM / 1000) * 1.3;
    const climbM = Math.max(0, relElevM);
    estHikeMin = Math.max(10, Math.round((trailKm / 4.2 + climbM / 550) * 60));
    const h = Math.floor(estHikeMin / 60);
    const m = estHikeMin % 60;
    estHikeTxt = h > 0 ? ('~' + h + 'h ' + (m < 10 ? '0' : '') + m + 'm') : ('~' + m + ' min');
  }

  const lat = Number(target.lat) || 0;
  const lng = Number(target.lng) || 0;
  const coordsTxt = Math.abs(lat).toFixed(4) + '° ' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lng).toFixed(4) + '° ' + (lng >= 0 ? 'E' : 'W');
  return {
    typeLabel,
    eleM,
    relElevM,
    distM,
    distTxt,
    azDeg: Math.round(normAz),
    dirTxt,
    elevAngleDeg: Number.isFinite(Number(target.elevAngleDeg)) ? Number(target.elevAngleDeg) : 0,
    gradePct,
    estHikeMin,
    estHikeTxt,
    depthLabel,
    coordsTxt
  };
}

/**
 * Builds the full list of strictly-visible horizon targets in 360 deg, tagging
 * which ones sit inside the current camera FOV (`inView`) so the user can inspect
 * EVERY visible peak/hill/mountain without missing anything.
 */
export function buildHorizonVisibleList(targets, viewAzDeg, fovDeg) {
  const fov = Math.max(30, Number(fovDeg) || 56);
  const half = fov / 2;
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const list = Array.isArray(targets) ? targets : [];
  const allVisible = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t || !t.visible) continue;
    const dAz = shortestAngleDelta(viewAzDeg, t.azDeg);
    const normAz = normAngle360(t.azDeg);
    const inView = Math.abs(dAz) <= half + 1;
    allVisible.push({
      ...t,
      dAz: Math.round(dAz * 10) / 10,
      dirTxt: dirs[Math.round(normAz / 22.5) % 16],
      inView
    });
  }
  const inView = allVisible.filter(t => t.inView).sort((a, b) => a.dAz - b.dAz);
  allVisible.sort((a, b) => (a.distM - b.distM) || (b.eleM - a.eleM));
  return {
    allVisible,
    inView,
    totalCount: allVisible.length,
    inViewCount: inView.length
  };
}
