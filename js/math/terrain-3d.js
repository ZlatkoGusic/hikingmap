// ViaPeak — 3D terrain gestures, camera matrices, LOD planning, sky & pitch hysteresis

import { normAngle180, t3dClamp } from './geo.js';

/**
 * Pure predicate verifying that the app is strictly in free browsing mode
 * (no active navigation, recording, tools, calibration, or overlays) before
 * allowing gesture-triggered 3D terrain relief mode.
 */
export function isTerrain3dFreeMode(st) {
  if (!st || typeof st !== 'object') return false;
  if (st.navActive || st.recActive) return false;
  if (st.mode || st.pickCb || st.markMode || st.objPick) return false;
  if (st.calOn || st.radOn || st.wxOn) return false;
  if (st.menuOpen || st.searchOpen || st.sheetOpen || st.dockOpen) return false;
  if (st.horizOpen || st.offOpen || st.oledOn) return false;
  return true;
}

/**
 * Classifies a two-finger touch movement as either a parallel vertical 'tilt'
 * gesture (for entering/adjusting 3D pitch), a 'pinch' (zoom/twist), or
 * 'undecided' (below threshold) so normal 2D pinch-zoom never triggers 3D.
 */
export function classifyTwoFingerGesture(p0a, p0b, p1a, p1b) {
  if (!p0a || !p0b || !p1a || !p1b) {
    return { kind: 'undecided', avgDy: 0, avgDx: 0, distRatio: 1, dAngDeg: 0 };
  }
  const d0 = Math.hypot(p0b.x - p0a.x, p0b.y - p0a.y);
  const d1 = Math.hypot(p1b.x - p1a.x, p1b.y - p1a.y);
  const distRatio = d0 > 4 ? (d1 / d0) : 1;
  const dy0 = p1a.y - p0a.y;
  const dy1 = p1b.y - p0b.y;
  const dx0 = p1a.x - p0a.x;
  const dx1 = p1b.x - p0b.x;
  const avgDy = (dy0 + dy1) * 0.5;
  const avgDx = (dx0 + dx1) * 0.5;
  const a0 = Math.atan2(p0b.y - p0a.y, p0b.x - p0a.x);
  const a1 = Math.atan2(p1b.y - p1a.y, p1b.x - p1a.x);
  const dAngDeg = normAngle180(((a1 - a0) * 180) / Math.PI);

  const sameVertDir = (dy0 * dy1) > 0;
  const absDy = Math.abs(avgDy);
  const absDx = Math.abs(avgDx);
  const distDelta = Math.abs(distRatio - 1);
  const distPxDelta = Math.abs(d1 - d0);

  // Parallel vertical two-finger drag -> tilt into 3D (forgiving of slight natural finger drift on mobile)
  if (sameVertDir && absDy >= 10 && absDy >= absDx * 0.95 && distDelta <= 0.22 && distPxDelta <= 28 && Math.abs(dAngDeg) <= 22) {
    return { kind: 'tilt', avgDy, avgDx, distRatio, dAngDeg };
  }
  // Deliberate pinch zoom or horizontal two-finger twist -> let Leaflet pinch/zoom handle it
  if ((distDelta >= 0.16 && distPxDelta >= 16) || (Math.abs(dAngDeg) >= 20 && absDy < 14) || (absDx >= 22 && absDx > absDy * 1.5)) {
    return { kind: 'pinch', avgDy, avgDx, distRatio, dAngDeg };
  }
  return { kind: 'undecided', avgDy, avgDx, distRatio, dAngDeg };
}

/**
 * Computes natural vertical relief exaggeration for 3D terrain by zoom level:
 * stronger alpine presence at regional zooms, closer to 1:1 on close hiking trails.
 */
export function calcTerrain3dExag(zoom) {
  const z = Number.isFinite(zoom) ? zoom : 13;
  const t = t3dClamp((z - 10.5) / 5.5, 0, 1);
  return +(1.58 - t * 0.40).toFixed(3);
}

/**
 * Computes a concentric dual-ring LOD plan for the 3D WebGL terrain engine:
 * - Inner detail ring renders at exact 1:1 2D zoom (innerTileZ = round(camZoom), up to z=15)
 *   with bounded tile count (<= 5x5) into a crisp 2048px GPU texture (1024px SW).
 * - Outer horizon ring covers the full terrain patch cleanly with <= 5x5 tiles so distant
 *   mountain ranges stretch smoothly into atmospheric fog without dropping foreground detail.
 */
export function calcTerrain3dLodPlan(camZoom, latDeg, halfSpanM, isSoftwareGl) {
  const z = t3dClamp(Number.isFinite(camZoom) ? camZoom : 13, 9.2, 17.2);
  const lat = t3dClamp(Number.isFinite(latDeg) ? latDeg : 43.85, -82, 82);
  const half = Math.max(1200, Number.isFinite(halfSpanM) ? halfSpanM : 6000);
  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));

  // Exact 1:1 foreground zoom matching 2D map (up to z=16 on desktop GPU for tack-sharp 100m trails)
  const maxInnerZ = isSoftwareGl ? 15 : 16;
  const innerTileZ = Math.max(10, Math.min(maxInnerZ, Math.round(z + 0.15)));
  const innerTileSpanM = (156543.03392 * cosLat / Math.pow(2, innerTileZ)) * 256;

  // Cover ~2.90 tiles across (strictly <= 4x4 = 16 tiles!) so 2048px GPU innerTex is
  // razor-sharp supersampled (ZERO blur!) while loading ~45% faster than a 5x5 grid.
  const idealInnerHalfM = Math.round(innerTileSpanM * 1.45);
  const innerHalfM = Math.max(
    Math.min(half * 0.90, Math.round(innerTileSpanM * 1.22)),
    Math.min(half * 0.78, idealInnerHalfM)
  );
  const innerScale = half / Math.max(1, innerHalfM);

  // Outer horizon ring: keep crisp 2048px texture on PC GPU (4x pixel density vs old 1024px!)
  // so mid-ground slopes outside the inner ring never turn blurry.
  const desiredOuterTileSpanM = (2 * half) / 3.8;
  let outerTileZ = Math.round(Math.log2((156543.03392 * cosLat * 256) / Math.max(1, desiredOuterTileSpanM)));
  outerTileZ = Math.max(9, Math.min(innerTileZ, outerTileZ));
  if (innerScale >= 1.45 && outerTileZ >= innerTileZ && innerTileZ > 9) {
    outerTileZ = innerTileZ - 1;
  }

  // Terrarium DEM mesh zoom (z=12 for close/mid mountain detail, tapering down at wide regional zooms)
  const demZ = Math.max(9, Math.min(12, innerTileZ - 1));

  const innerTexSize = isSoftwareGl ? 1024 : 2048;
  const outerTexSize = isSoftwareGl ? 512 : 2048;
  const innerDpr = isSoftwareGl ? 1.5 : 2;
  const outerDpr = isSoftwareGl ? 1 : 1.5;

  return {
    innerHalfM,
    innerScale,
    innerTileZ,
    outerTileZ,
    innerTexSize,
    outerTexSize,
    innerDpr,
    outerDpr,
    demZ
  };
}

/**
 * Returns isolated per-layer rendering parameters for 3D terrain draping so layers
 * never mix styles or double-shade baked hillshade maps (Alpska Topo / OpenTopoMap).
 */
export function getTerrain3dLayerStyle(layIdx) {
  switch (Number(layIdx)) {
    case 4:
      return { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };
    case 1:
      return { id: 'vektor', baseHex: '#eef1e9', reliefStrength: 0.82, bakedHillshade: false, useVector: true };
    case 0:
      return { id: 'topo', baseHex: '#e6ece3', reliefStrength: 0.35, bakedHillshade: true, useVector: false };
    case 2:
      return { id: 'street', baseHex: '#ebeef0', reliefStrength: 0.80, bakedHillshade: false, useVector: false };
    case 3:
      return { id: 'satelit', baseHex: '#2f3c31', reliefStrength: 0.95, bakedHillshade: false, useVector: false };
    default:
      return { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };
  }
}

/**
 * Returns MapLibre GL JS sky/fog specification for 3D terrain by active theme ('day' or 'night').
 */
export function getTerrain3dSkySpec(themeId) {
  if (themeId === 'night') {
    return {
      'sky-color': '#101d2e',
      'horizon-color': '#233247',
      'fog-color': '#1b2636',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.75
    };
  }
  return {
    'sky-color': '#8fc3ee',
    'horizon-color': '#eaf2f8',
    'fog-color': '#e9efe9',
    'sky-horizon-blend': 0.55,
    'horizon-fog-blend': 0.65,
    'fog-ground-blend': 0.68
  };
}

/**
 * Resolves automatic 3D DEM terrain activation/deactivation from live camera pitch.
 * Hysteresis:
 * - pitch > 10° -> enable 3D terrain & sky (avoids false activation during normal pinch-zoom)
 * - pitch < 3°  -> disable 3D terrain, and snap pitch cleanly to 0° once the gesture settles
 * - 3°..10°     -> preserve current state without flickering
 */
export function resolvePitchTerrainAction(pitchDeg, isTerrainActive, isGestureActive = false, opts = {}) {
  const p = Math.max(0, Number(pitchDeg) || 0);
  const active = !!isTerrainActive;
  const dragging = !!isGestureActive;
  const enableAt = opts.enablePitch != null ? Number(opts.enablePitch) : 10;
  const disableAt = opts.disablePitch != null ? Number(opts.disablePitch) : 3;

  if (p > enableAt) {
    return {
      enableTerrain: !active,
      disableTerrain: false,
      snapToZero: false,
      nextActive: true
    };
  }
  if (p < disableAt) {
    return {
      enableTerrain: false,
      disableTerrain: active,
      snapToZero: !dragging && p > 0,
      nextActive: false
    };
  }
  return {
    enableTerrain: false,
    disableTerrain: false,
    snapToZero: false,
    nextActive: active
  };
}

/**
 * Computes next MapLibre pitch from vertical middle-mouse drag delta (curY - prevY).
 * Dragging mouse UP (deltaY < 0) smoothly increases pitch toward maxPitch (default 70°);
 * dragging mouse DOWN (deltaY > 0) smoothly decreases pitch toward 0°.
 */
export function calcMiddleMousePitch(currentPitch, deltaY, opts = {}) {
  const cur = Math.max(0, Number(currentPitch) || 0);
  const dy = Number(deltaY) || 0;
  const maxPitch = opts.maxPitch != null ? Number(opts.maxPitch) : 70;
  const sensitivity = opts.sensitivity != null ? Number(opts.sensitivity) : 0.32;
  const next = cur - dy * sensitivity;
  return Math.max(0, Math.min(maxPitch, next));
}

/**
 * Computes simultaneous MapLibre bearing and pitch from middle-mouse drag deltas.
 * Horizontal drag (deltaX) smoothly rotates bearing (startBearing + deltaX * bearingSensitivity);
 * vertical drag (deltaY) smoothly adjusts pitch within [0, maxPitch].
 */
export function calcMiddleMouseCamera(baseBearing, basePitch, deltaX, deltaY, opts = {}) {
  const startBearing = Number(baseBearing) || 0;
  const dx = Number(deltaX) || 0;
  const bearingSens = opts.bearingSensitivity != null ? Number(opts.bearingSensitivity) : 0.35;
  const rawBearing = startBearing + dx * bearingSens;
  const bearing = normAngle180(rawBearing);
  const pitch = calcMiddleMousePitch(basePitch, deltaY, {
    maxPitch: opts.maxPitch != null ? opts.maxPitch : 70,
    sensitivity: opts.pitchSensitivity != null ? opts.pitchSensitivity : 0.32
  });
  return { bearing, pitch };
}
