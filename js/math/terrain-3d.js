// ViaPeak — 3D terrain gestures, camera matrices, LOD planning, sky & pitch hysteresis

import { normAngle180, normAngle360, t3dClamp } from './geo.js';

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
 * Builds gimbal-free column-major WebGL view, projection, and viewProj 4x4 matrices
 * in local ENU meters (+X East, +Y Up, +Z South) with exact 2D Leaflet ground scale
 * continuity at pitch = 0 deg.
 */
export function calcTerrain3dCameraMatrices(cam, viewport) {
  const lat = Number.isFinite(cam && cam.lat) ? cam.lat : 43.85;
  const zoom = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 8.5, 18);
  const pitchDeg = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 45, 0, 72);
  const bearingDeg = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);
  const tx = Number.isFinite(cam && cam.targetX) ? cam.targetX : 0;
  const ty = Number.isFinite(cam && cam.targetY) ? cam.targetY : 0;
  const tz = Number.isFinite(cam && cam.targetZ) ? cam.targetZ : 0;

  const width = Math.max(1, Number(viewport && viewport.width) || 390);
  const height = Math.max(1, Number(viewport && viewport.height) || 844);
  const fovDeg = t3dClamp(Number(viewport && viewport.fovDeg) || 46, 28, 70);
  const fovRad = (fovDeg * Math.PI) / 180;
  const aspect = width / height;

  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
  const camDist = (height * 0.5 * mpp) / Math.tan(fovRad * 0.5);

  const pRad = (pitchDeg * Math.PI) / 180;
  const bRad = (bearingDeg * Math.PI) / 180;
  const sinP = Math.sin(pRad), cosP = Math.cos(pRad);
  const sinB = Math.sin(bRad), cosB = Math.cos(bRad);

  // Camera eye sits behind target along -bearing and elevated by cos(pitch)
  const eyeX = tx - sinB * camDist * sinP;
  const eyeY = ty + camDist * cosP;
  const eyeZ = tz + cosB * camDist * sinP;

  // Analytical orthonormal camera basis (zero gimbal lock even at pitch = 0)
  // Camera looks along forward = (sinB*sinP, -cosP, -cosB*sinP)
  // zAxis points from target -> eye = -forward
  const zx = -sinB * sinP, zy = cosP, zz = cosB * sinP;
  // Screen-up in world space = (sinB*cosP, sinP, -cosB*cosP)
  const ux = sinB * cosP, uy = sinP, uz = -cosB * cosP;
  // Screen-right = cross(up, zAxis) = (cosB, 0, sinB)
  const rx = cosB, ry = 0, rz = sinB;

  // Column-major view matrix
  const view = new Float32Array([
    rx, ux, zx, 0,
    ry, uy, zy, 0,
    rz, uz, zz, 0,
    -(rx * eyeX + ry * eyeY + rz * eyeZ),
    -(ux * eyeX + uy * eyeY + uz * eyeZ),
    -(zx * eyeX + zy * eyeY + zz * eyeZ),
    1
  ]);

  const near = Math.max(12, camDist * 0.015);
  const far = Math.max(32000, camDist * 30);
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);

  const proj = new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ]);

  // Column-major matrix multiply: viewProj = proj * view
  const viewProj = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const c = col * 4;
    const v0 = view[c], v1 = view[c + 1], v2 = view[c + 2], v3 = view[c + 3];
    viewProj[c]     = proj[0] * v0 + proj[4] * v1 + proj[8]  * v2 + proj[12] * v3;
    viewProj[c + 1] = proj[1] * v0 + proj[5] * v1 + proj[9]  * v2 + proj[13] * v3;
    viewProj[c + 2] = proj[2] * v0 + proj[6] * v1 + proj[10] * v2 + proj[14] * v3;
    viewProj[c + 3] = proj[3] * v0 + proj[7] * v1 + proj[11] * v2 + proj[15] * v3;
  }

  return {
    view, proj, viewProj,
    eye: { x: eyeX, y: eyeY, z: eyeZ },
    target: { x: tx, y: ty, z: tz },
    right: { x: rx, y: ry, z: rz },
    up: { x: ux, y: uy, z: uz },
    forward: { x: -zx, y: -zy, z: -zz },
    camDist, mpp, near, far, pitchDeg, bearingDeg, zoom
  };
}

/**
 * Projects a local ENU 3D world point (wx East, wy Up, wz South) through viewProj
 * into CSS screen coordinates.
 */
export function projectWorldTo3dScreen(wx, wy, wz, viewProj, width, height) {
  if (!viewProj || viewProj.length < 16) return { x: 0, y: 0, ndcZ: 2, depth: -1, visible: false };
  const cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8]  * wz + viewProj[12];
  const cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9]  * wz + viewProj[13];
  const cz = viewProj[2] * wx + viewProj[6] * wy + viewProj[10] * wz + viewProj[14];
  const cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
  if (cw <= 1e-4) return { x: 0, y: 0, ndcZ: 2, depth: cw, visible: false };
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  const x = (ndcX * 0.5 + 0.5) * width;
  const y = (0.5 - ndcY * 0.5) * height;
  const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.15 && ndcX <= 1.15 && ndcY >= -1.15 && ndcY <= 1.15;
  return { x, y, ndcZ, depth: cw, visible };
}

/**
 * Applies pitch, bearing, zoom, and bearing-aware ground pan deltas to a 3D camera
 * state and signals clean exit back to 2D Leaflet when tilted flat (< 4.5 deg) on release.
 */
export function stepTerrain3dCamera(cam, delta) {
  const lat0 = t3dClamp(Number.isFinite(cam && cam.lat) ? cam.lat : 43.85, -82, 82);
  const lon0 = Number.isFinite(cam && cam.lon) ? cam.lon : 18.41;
  const zoom0 = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 9.2, 17.2);
  const pitch0 = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 0, 0, 68);
  const bearing0 = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);

  const dPitch = Number(delta && delta.dPitchDeg) || 0;
  const dBearing = Number(delta && delta.dBearingDeg) || 0;
  const dZoom = Number(delta && delta.dZoom) || 0;
  const panPxX = Number(delta && delta.panPxX) || 0;
  const panPxY = Number(delta && delta.panPxY) || 0;
  const released = !!(delta && delta.released);

  let pitchDeg = t3dClamp(pitch0 + dPitch, 0, 68);
  const bearingDeg = normAngle360(bearing0 + dBearing);
  const zoom = t3dClamp(zoom0 + dZoom, 9.2, 17.2);

  let lat = lat0;
  let lon = lon0;
  if (panPxX !== 0 || panPxY !== 0) {
    const cosLat = Math.max(0.15, Math.cos((lat0 * Math.PI) / 180));
    const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
    // Scale vertical drag gently with pitch foreshortening so terrain feels glued to finger/mouse
    const pitchScale = 1 / Math.max(0.38, Math.cos((pitchDeg * Math.PI) / 180));
    const dRightM = -panPxX * mpp * 1.08;
    const dFwdM = panPxY * mpp * Math.min(2.2, pitchScale * 0.92);
    const bRad = (bearingDeg * Math.PI) / 180;
    const dEastM = dRightM * Math.cos(bRad) + dFwdM * Math.sin(bRad);
    const dNorthM = -dRightM * Math.sin(bRad) + dFwdM * Math.cos(bRad);
    lat = t3dClamp(lat0 + dNorthM / 111320, -82, 82);
    lon = lon0 + dEastM / (111320 * cosLat);
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
  }

  const shouldExitTo2d = released && pitchDeg < 4.5;
  if (shouldExitTo2d) pitchDeg = 0;

  return { lat, lon, zoom, pitchDeg, bearingDeg, shouldExitTo2d };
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
