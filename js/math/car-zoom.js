// ViaPeak — Car navigation speed-adaptive & turn-by-turn auto-zoom controller
import { haversineApproxM } from './geo.js';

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
