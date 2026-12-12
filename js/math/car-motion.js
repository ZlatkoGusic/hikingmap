// ViaPeak — Car navigation 60 FPS motion interpolator
import {
  normAngle360,
  shortestAngleDelta,
  haversineApproxM
} from './geo.js';

/**
 * Creates stateful 60 FPS Car Navigation camera & vehicle interpolator.
 * Drives center, shortest-arc bearing, zoom, 2D<->3D pitch, and paddingTop from a single
 * unified requestAnimationFrame loop without competing easeTo animations.
 */
export function createCarNavInterpolator(initial) {
  const o = initial || {};
  const now = Number.isFinite(o.nowMs) ? o.nowMs : Date.now();
  const lat = Number.isFinite(o.lat) ? o.lat : 0;
  const lng = Number.isFinite(o.lng) ? o.lng : 0;
  const bearing = normAngle360(o.bearing || 0);
  const zoom = Number.isFinite(o.zoom) ? o.zoom : 17.9;
  const pitch = Number.isFinite(o.pitch) ? Math.max(0, Math.min(70, o.pitch)) : 62;
  const paddingTop = Number.isFinite(o.paddingTop) ? Math.max(0, o.paddingTop) : null;
  const tLat = Number.isFinite(o.targetLat) ? o.targetLat : lat;
  const tLng = Number.isFinite(o.targetLng) ? o.targetLng : lng;
  const tBearing = o.targetBearing != null && Number.isFinite(o.targetBearing) ? normAngle360(o.targetBearing) : bearing;
  const tZoom = Number.isFinite(o.targetZoom) ? o.targetZoom : zoom;
  const tPitch = Number.isFinite(o.targetPitch) ? Math.max(0, Math.min(70, o.targetPitch)) : pitch;
  const tPaddingTop = Number.isFinite(o.targetPaddingTop) ? Math.max(0, o.targetPaddingTop) : paddingTop;

  return {
    lat, lng, bearing, zoom, pitch, paddingTop,
    fromLat: lat, fromLng: lng,
    targetLat: tLat, targetLng: tLng,
    targetBearing: tBearing,
    targetZoom: tZoom,
    targetPitch: tPitch,
    targetPaddingTop: tPaddingTop,
    segStartMs: now,
    segDurationMs: Number.isFinite(o.segDurationMs) ? Math.max(1, o.segDurationMs) : 450,
    lastFrameMs: now,
    lastGpsMs: 0,
    lastSpeedMps: null,
    snapped: o.snapped !== false,
    lockedBearing: tBearing
  };
}

/**
 * Feeds a new 1 Hz (or variable rate) GPS fix into the 60 FPS car interpolator.
 * Bridges normal steps smoothly over the observed GPS interval; snaps cleanly if
 * emerging from a long tunnel with a sudden >150 m teleport jump.
 */
export function pushCarNavGpsTarget(state, target) {
  if (!state || !target) return state;
  const now = Number.isFinite(target.nowMs) ? target.nowMs : Date.now();

  if (Number.isFinite(target.lat) && Number.isFinite(target.lng)) {
    const jumpM = haversineApproxM(state.lat, state.lng, target.lat, target.lng);

    if (jumpM > 150) {
      // Tunnel exit / huge GPS teleport: jump immediately instead of dragging slowly behind
      state.lat = target.lat;
      state.lng = target.lng;
      state.fromLat = target.lat;
      state.fromLng = target.lng;
      state.targetLat = target.lat;
      state.targetLng = target.lng;
      state.segStartMs = now;
      state.segDurationMs = 1;
    } else {
      const dtGps = state.lastGpsMs > 0 ? (now - state.lastGpsMs) : 950;
      const dur = Math.max(350, Math.min(1300, dtGps));
      state.fromLat = state.lat;
      state.fromLng = state.lng;
      state.targetLat = target.lat;
      state.targetLng = target.lng;
      state.segStartMs = now;
      state.segDurationMs = dur;
    }
  }

  if (target.bearing != null && Number.isFinite(target.bearing)) {
    state.targetBearing = normAngle360(target.bearing);
  }
  if (target.lockedBearing != null && Number.isFinite(target.lockedBearing)) {
    state.lockedBearing = normAngle360(target.lockedBearing);
  } else if (target.bearing != null && Number.isFinite(target.bearing)) {
    state.lockedBearing = normAngle360(target.bearing);
  }
  if (target.zoom != null && Number.isFinite(target.zoom)) {
    state.targetZoom = Math.max(14.0, Math.min(19.0, target.zoom));
  }
  if (target.snapped !== undefined) state.snapped = !!target.snapped;
  if (target.speedMps !== undefined) state.lastSpeedMps = target.speedMps;
  state.lastGpsMs = now;
  return state;
}

/**
 * Updates camera targets (e.g. 2D <-> 3D pitch/padding/zoom switch or manual pan resume)
 * inside the unified 60 FPS interpolator without starting competing easeTo animations.
 */
export function setCarNavInterpolatorTargets(state, patch) {
  if (!state || !patch) return state;
  const now = Number.isFinite(patch.nowMs) ? patch.nowMs : Date.now();
  if (patch.syncCamera) {
    const sc = patch.syncCamera;
    if (Number.isFinite(sc.lat)) { state.lat = sc.lat; state.fromLat = sc.lat; }
    if (Number.isFinite(sc.lng)) { state.lng = sc.lng; state.fromLng = sc.lng; }
    if (Number.isFinite(sc.bearing)) state.bearing = normAngle360(sc.bearing);
    if (Number.isFinite(sc.zoom)) state.zoom = sc.zoom;
    if (Number.isFinite(sc.pitch)) state.pitch = Math.max(0, Math.min(70, sc.pitch));
    if (Number.isFinite(sc.paddingTop)) state.paddingTop = Math.max(0, sc.paddingTop);
    state.segStartMs = now;
    state.segDurationMs = 420;
    state.lastFrameMs = now;
  }
  if (Number.isFinite(patch.targetLat) && Number.isFinite(patch.targetLng)) {
    state.fromLat = state.lat;
    state.fromLng = state.lng;
    state.targetLat = patch.targetLat;
    state.targetLng = patch.targetLng;
    state.segStartMs = now;
    state.segDurationMs = Number.isFinite(patch.durationMs) ? Math.max(1, patch.durationMs) : 420;
  }
  if (patch.targetBearing != null && Number.isFinite(patch.targetBearing)) {
    state.targetBearing = normAngle360(patch.targetBearing);
  }
  if (patch.targetZoom != null && Number.isFinite(patch.targetZoom)) {
    state.targetZoom = Math.max(14.0, Math.min(19.0, patch.targetZoom));
  }
  if (patch.targetPitch != null && Number.isFinite(patch.targetPitch)) {
    state.targetPitch = Math.max(0, Math.min(70, patch.targetPitch));
  }
  if (patch.targetPaddingTop != null && Number.isFinite(patch.targetPaddingTop)) {
    state.targetPaddingTop = Math.max(0, patch.targetPaddingTop);
    if (state.paddingTop == null) state.paddingTop = state.targetPaddingTop;
  }
  return state;
}

/**
 * Advances the 60 FPS car interpolator by one animation frame.
 * - Position glides linearly over segDurationMs and clamps cleanly at target during tunnels.
 * - Bearing smoothly interpolates along shortest arc across 359° <-> 0° North.
 * - Zoom, 2D<->3D pitch, and paddingTop interpolate smoothly with frame-rate-independent damping.
 */
export function stepCarNavInterpolator(state, nowMs) {
  if (!state) return null;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const dtMs = Math.max(4, Math.min(500, now - (state.lastFrameMs || now)));

  // 1. Position: linear constant-speed glide, clamped at target (never blindly extrapolates in tunnels)
  const u = state.segDurationMs > 0
    ? Math.max(0, Math.min(1, (now - state.segStartMs) / state.segDurationMs))
    : 1;
  state.lat = state.fromLat + (state.targetLat - state.fromLat) * u;
  state.lng = state.fromLng + (state.targetLng - state.fromLng) * u;

  // 2. Bearing: shortest-arc exponential smoothing (never spins 359° across North)
  const bDelta = shortestAngleDelta(state.bearing, state.targetBearing);
  if (Math.abs(bDelta) < 0.03) {
    state.bearing = state.targetBearing;
  } else {
    const bAlpha = 1 - Math.exp(-dtMs / 180);
    state.bearing = normAngle360(state.bearing + bDelta * bAlpha);
  }

  // 3. Zoom: smooth exponential glide
  const zDelta = state.targetZoom - state.zoom;
  if (Math.abs(zDelta) < 0.002) {
    state.zoom = state.targetZoom;
  } else {
    const zAlpha = 1 - Math.exp(-dtMs / 240);
    state.zoom += zDelta * zAlpha;
  }

  // 4. Pitch: smooth 2D (0°) <-> 3D (62°) transition inside the same 60 FPS loop
  const pDelta = state.targetPitch - state.pitch;
  if (Math.abs(pDelta) < 0.12) {
    state.pitch = state.targetPitch;
  } else {
    const pAlpha = 1 - Math.exp(-dtMs / 115);
    state.pitch = Math.max(0, Math.min(70, state.pitch + pDelta * pAlpha));
  }

  // 5. Vertical camera padding (smooth 3D 0.58H <-> 2D 0.52H transition)
  let padSettled = true;
  if (state.targetPaddingTop != null && Number.isFinite(state.targetPaddingTop)) {
    if (state.paddingTop == null) state.paddingTop = state.targetPaddingTop;
    const padDelta = state.targetPaddingTop - state.paddingTop;
    if (Math.abs(padDelta) < 0.8) {
      state.paddingTop = state.targetPaddingTop;
    } else {
      const padAlpha = 1 - Math.exp(-dtMs / 115);
      state.paddingTop = Math.max(0, state.paddingTop + padDelta * padAlpha);
      padSettled = Math.abs(state.targetPaddingTop - state.paddingTop) < 1;
    }
  }

  state.lastFrameMs = now;
  const settled = u >= 1
    && Math.abs(shortestAngleDelta(state.bearing, state.targetBearing)) < 0.05
    && Math.abs(state.targetZoom - state.zoom) < 0.005
    && Math.abs(state.targetPitch - state.pitch) < 0.15
    && padSettled;

  return {
    lat: state.lat,
    lng: state.lng,
    bearing: state.bearing,
    zoom: state.zoom,
    pitch: state.pitch,
    paddingTop: state.paddingTop != null ? Math.round(state.paddingTop) : null,
    snapped: state.snapped,
    settled
  };
}

