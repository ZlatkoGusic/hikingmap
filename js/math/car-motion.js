// ViaPeak — Car navigation 60 FPS motion interpolator & speed-adaptive auto-zoom controller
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

/**
 * Computes close-up speed-adaptive car-navigation target zoom from speed (km/h),
 * upcoming turn distance (m), and active viewMode ('3d' default or '2d'):
 *   < 25 km/h    -> 18.2 in 3D (17.6 in 2D) — urban / slow / turn < 150 m
 *   25 - 50 km/h -> 17.5 in 3D (17.0 in 2D) — city driving
 *   50 - 80 km/h -> 16.7 in 3D (16.2 in 2D) — regional road
 *   80 - 110 km/h -> 15.8 in 3D (15.3 in 2D) — expressway
 *   > 110 km/h   -> 15.0 in 3D (14.5 in 2D) — highway
 * Within 150 m of an upcoming turn or roundabout, smoothly zooms toward 18.2 (3D)
 * or 17.6 (2D), then returns cleanly to speed-based zoom after passing the maneuver.
 */
export function calcCarSpeedZoomTarget(speedKmh, nextTurnDistM, nextTurnType, viewMode) {
  const is2d = viewMode === '2d';
  const v = Math.max(0, Number.isFinite(speedKmh) ? speedKmh : 0);
  const knots = is2d
    ? [
        [0, 17.6],
        [25, 17.6],
        [38, 17.0],
        [50, 16.6],
        [65, 16.2],
        [80, 15.75],
        [95, 15.3],
        [110, 14.65],
        [120, 14.5]
      ]
    : [
        [0, 18.2],
        [25, 18.2],
        [38, 17.5],
        [50, 17.1],
        [65, 16.7],
        [80, 16.25],
        [95, 15.8],
        [110, 15.15],
        [120, 15.0]
      ];
  let z = knots[knots.length - 1][1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [v0, z0] = knots[i];
    const [v1, z1] = knots[i + 1];
    if (v <= v1) {
      const t = v1 > v0 ? Math.max(0, Math.min(1, (v - v0) / (v1 - v0))) : 0;
      z = z0 + (z1 - z0) * t;
      break;
    }
  }

  // Approach zoom-in within 150 m of an upcoming turn or roundabout during car navigation
  if (Number.isFinite(nextTurnDistM) && nextTurnDistM >= 0 && nextTurnDistM <= 150) {
    const isTight = nextTurnType === 'roundabout' || nextTurnType === 'uturn' || nextTurnType === 'sharp-left' || nextTurnType === 'sharp-right';
    const closeZ = is2d ? (isTight ? 17.75 : 17.6) : (isTight ? 18.35 : 18.2);
    const blend = nextTurnDistM <= 60 ? 1 : (150 - nextTurnDistM) / (150 - 60);
    const turnZ = z + (closeZ - z) * Math.max(0, Math.min(1, blend));
    if (turnZ > z) z = turnZ;
  }

  const minZ = is2d ? 14.4 : 14.9;
  const maxZ = is2d ? 17.8 : 18.4;
  return Math.round(Math.max(minZ, Math.min(maxZ, z)) * 100) / 100;
}

/**
 * Stateful, anti-jitter speed & turn-by-turn auto-zoom controller for car driving.
 * - Active during car navigation (profile === 'car') OR free driving at >= 18 km/h
 *   (with 20s stop grace so red lights keep car-zoom smoothly engaged).
 * - Never interferes with hiking/foot routes, active recording, calibration, tools,
 *   unlocked panning, or manual user pan/zoom (respects manualPauseUntil).
 * - Smooths GPS speed via time-aware exponential low-pass filter (3.8s accel / 2.2s brake),
 *   applies directional reversal hysteresis + deadband + cooldown so 49 <-> 51 km/h jitter
 *   never oscillates zoom, and handles lost GPS speed (speed === null) without snapping.
 */
export function stepCarAutoZoom(prevState, input) {
  const st = Object.assign({
    smoothKmh: null,
    lastSpeedMs: 0,
    drivingActive: false,
    lastDriveMs: 0,
    lastZoomMs: 0,
    lastZoomDir: 0,
    prevLat: null,
    prevLng: null,
    prevMs: 0
  }, prevState || {});

  const inp = input || {};
  const now = Number.isFinite(inp.nowMs) ? inp.nowMs : Date.now();
  const curZ = Number.isFinite(inp.currentZoom) ? inp.currentZoom : 15;
  const accM = Number.isFinite(inp.accuracyM) ? inp.accuracyM : 15;

  // Estimate raw speed (km/h) from GPS speed or consecutive accurate points
  let rawKmh = null;
  if (inp.speedMps != null && Number.isFinite(inp.speedMps) && inp.speedMps >= 0 && accM <= 45) {
    rawKmh = inp.speedMps * 3.6;
  } else if (
    Number.isFinite(inp.lat) && Number.isFinite(inp.lng) &&
    Number.isFinite(st.prevLat) && Number.isFinite(st.prevLng) &&
    st.prevMs > 0 && accM <= 25
  ) {
    const dtS = (now - st.prevMs) / 1000;
    if (dtS >= 0.5 && dtS <= 5) {
      const dm = haversineApproxM(st.prevLat, st.prevLng, inp.lat, inp.lng);
      rawKmh = (dm / dtS) * 3.6;
    }
  }

  if (Number.isFinite(inp.lat) && Number.isFinite(inp.lng)) {
    st.prevLat = inp.lat;
    st.prevLng = inp.lng;
    st.prevMs = now;
  }

  if (rawKmh != null && rawKmh <= 220) {
    if (st.smoothKmh == null) {
      st.smoothKmh = rawKmh;
    } else {
      // Time-aware exponential low-pass filter (~3.8s accel, ~2.2s braking)
      const dtS = st.lastSpeedMs > 0 ? Math.max(0.25, Math.min(5, (now - st.lastSpeedMs) / 1000)) : 1.0;
      const tau = rawKmh < st.smoothKmh ? 2.2 : 3.8;
      const alpha = 1 - Math.exp(-dtS / tau);
      st.smoothKmh = st.smoothKmh + alpha * (rawKmh - st.smoothKmh);
    }
    st.lastSpeedMs = now;
  }

  const hasRecentSpeed = st.smoothKmh != null && (st.lastSpeedMs === 0 || (now - st.lastSpeedMs) <= 8000);
  const speedKmh = st.smoothKmh != null ? st.smoothKmh : null;
  const isCarNav = !!inp.navActive && inp.navProfile === 'car';
  const isNonCarNav = !!inp.navActive && inp.navProfile !== 'car';
  const isHikingRec = !!inp.recActive && !isCarNav;

  if (isCarNav) {
    st.drivingActive = true;
    st.lastDriveMs = now;
  } else if (!isNonCarNav && !isHikingRec) {
    if (speedKmh != null && speedKmh >= 18) {
      st.drivingActive = true;
      st.lastDriveMs = now;
    } else if (st.drivingActive && (now - st.lastDriveMs) > 20000) {
      st.drivingActive = false;
    }
  } else {
    st.drivingActive = false;
  }

  const eligible = !!inp.enabled
    && !!inp.locLock
    && !inp.calOn
    && !inp.toolActive
    && st.drivingActive
    && !(Number.isFinite(inp.manualPauseUntil) && now < inp.manualPauseUntil);

  const turnDist = isCarNav && Number.isFinite(inp.nextTurnDistM) ? inp.nextTurnDistM : null;
  const imminentTurn = turnDist != null && turnDist >= 0 && turnDist <= 150;
  const viewMode = inp.viewMode === '2d' ? '2d' : '3d';
  const targetZoom = hasRecentSpeed || imminentTurn
    ? calcCarSpeedZoomTarget(speedKmh != null ? speedKmh : 0, turnDist, isCarNav ? inp.nextTurnType : null, viewMode)
    : curZ;

  if (!eligible) {
    return { nextState: st, zoom: null, targetZoom, speedKmh: speedKmh != null ? speedKmh : 0, active: false };
  }

  // If GPS speed is missing/stale and no turn is imminent, hold current zoom steadily
  if (!hasRecentSpeed && !imminentTurn) {
    return { nextState: st, zoom: null, targetZoom: curZ, speedKmh: speedKmh != null ? speedKmh : 0, active: true };
  }

  const diff = targetZoom - curZ;
  const absDiff = Math.abs(diff);
  const imminentZoomIn = imminentTurn && diff > 0;
  const dir = Math.sign(diff);
  const isReversal = st.lastZoomDir !== 0 && dir !== 0 && dir !== st.lastZoomDir;
  const deadband = imminentZoomIn ? 0.2 : (isReversal ? 0.45 : 0.35);
  const cooldownMs = imminentZoomIn ? 1200 : 2200;

  if (absDiff < deadband || (st.lastZoomMs > 0 && (now - st.lastZoomMs) < cooldownMs)) {
    return { nextState: st, zoom: null, targetZoom, speedKmh: speedKmh != null ? speedKmh : 0, active: true };
  }

  const maxStep = 0.8;
  const stepped = Math.abs(diff) > maxStep ? curZ + dir * maxStep : targetZoom;
  const nextZoom = Math.round(Math.max(13.5, Math.min(17.5, stepped)) * 100) / 100;
  st.lastZoomMs = now;
  st.lastZoomDir = dir;

  return { nextState: st, zoom: nextZoom, targetZoom, speedKmh: speedKmh != null ? speedKmh : 0, active: true };
}
