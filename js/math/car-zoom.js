// ViaPeak — Car navigation speed-adaptive & turn-by-turn auto-zoom controller
import { haversineApproxM } from './geo.js';

/**
 * Computes close-up speed-adaptive car-navigation target zoom on bridge 256px scale (Z_L = Z_ML + 1):
 *   0-20 km/h  -> 18.6 in 3D (18.0 in 2D) — urban / slow / parking exit
 *   50 km/h    -> 18.1 in 3D (17.5 in 2D) — city driving
 *   80 km/h    -> 17.4 in 3D (16.8 in 2D) — regional road
 *   110 km/h   -> 16.7 in 3D (16.1 in 2D) — expressway
 *   >=130 km/h -> 16.1 in 3D (15.5 in 2D) — highway
 * Within 220 m (or 400 m above 80 km/h) of an upcoming turn, smoothly glides toward
 * 18.6 (3D) or 18.0 (2D), then returns cleanly to speed-based zoom after passing.
 */
export function calcCarSpeedZoomTarget(speedKmh, nextTurnDistM, nextTurnType, viewMode) {
  const is2d = viewMode === '2d';
  const v = Math.max(0, Number.isFinite(speedKmh) ? speedKmh : 0);
  const knots = is2d
    ? [
        [0, 18.0],
        [20, 18.0],
        [50, 17.5],
        [80, 16.8],
        [110, 16.1],
        [130, 15.5]
      ]
    : [
        [0, 18.6],
        [20, 18.6],
        [50, 18.1],
        [80, 17.4],
        [110, 16.7],
        [130, 16.1]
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

  // Turn lookahead: <= 220 m normally, <= 400 m above 80 km/h
  const lookaheadM = v > 80 ? 400 : 220;
  if (Number.isFinite(nextTurnDistM) && nextTurnDistM >= 0 && nextTurnDistM <= lookaheadM) {
    const isTight = nextTurnType === 'roundabout' || nextTurnType === 'uturn' || nextTurnType === 'sharp-left' || nextTurnType === 'sharp-right';
    const closeZ = is2d ? (isTight ? 18.15 : 18.0) : (isTight ? 18.75 : 18.6);
    const blend = nextTurnDistM <= 60 ? 1 : (lookaheadM - nextTurnDistM) / (lookaheadM - 60);
    const turnZ = z + (closeZ - z) * Math.max(0, Math.min(1, blend));
    if (turnZ > z) z = turnZ;
  }

  const minZ = is2d ? 14.5 : 15.0;
  const maxZ = is2d ? 18.2 : 18.8;
  return Math.round(Math.max(minZ, Math.min(maxZ, z)) * 100) / 100;
}

/**
 * Stateful, anti-jitter asymmetric speed & turn-by-turn auto-zoom controller for car driving.
 * - Active during car navigation (profile === 'car') OR free driving at >= 18 km/h
 *   (with 20s stop grace so red lights keep car-zoom smoothly engaged).
 * - Asymmetric low-pass speed filter: faster zoom-out on acceleration (tau_out = 2.0s),
 *   slower zoom-in on deceleration (tau_in = 4.5s), deadzone >= 0.12 so 49 <-> 51 km/h holds steady.
 * - Respects 9s manual pause, maxZoom, and speedMps === null fallback (accM <= 25 m).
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
      // Asymmetric low-pass: faster zoom-out on accel (2.0s), slower zoom-in on decel (4.5s)
      const dtS = st.lastSpeedMs > 0 ? Math.max(0.25, Math.min(5, (now - st.lastSpeedMs) / 1000)) : 1.0;
      const tau = rawKmh > st.smoothKmh ? 2.0 : 4.5;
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

  const effSpeed = speedKmh != null ? speedKmh : 0;
  const turnDist = isCarNav && Number.isFinite(inp.nextTurnDistM) ? inp.nextTurnDistM : null;
  const lookaheadM = effSpeed > 80 ? 400 : 220;
  const imminentTurn = turnDist != null && turnDist >= 0 && turnDist <= lookaheadM;
  const viewMode = inp.viewMode === '2d' ? '2d' : '3d';
  const maxCap = Number.isFinite(inp.maxZoom) && inp.maxZoom > 0 ? Math.min(18.8, inp.maxZoom) : 18.8;
  const rawTarget = hasRecentSpeed || imminentTurn
    ? calcCarSpeedZoomTarget(effSpeed, turnDist, isCarNav ? inp.nextTurnType : null, viewMode)
    : curZ;
  const targetZoom = Math.round(Math.max(14.5, Math.min(maxCap, rawTarget)) * 100) / 100;

  if (!eligible) {
    return { nextState: st, zoom: null, targetZoom, speedKmh: effSpeed, active: false };
  }

  // If GPS speed is missing/stale and no turn is imminent, hold current zoom steadily
  if (!hasRecentSpeed && !imminentTurn) {
    return { nextState: st, zoom: null, targetZoom: curZ, speedKmh: effSpeed, active: true };
  }

  const diff = targetZoom - curZ;
  const absDiff = Math.abs(diff);
  const imminentZoomIn = imminentTurn && diff > 0;
  const dir = Math.sign(diff);
  const isReversal = st.lastZoomDir !== 0 && dir !== 0 && dir !== st.lastZoomDir;
  const deadband = imminentZoomIn ? 0.12 : (isReversal ? 0.25 : 0.15);
  const cooldownMs = imminentZoomIn ? 900 : (diff < 0 ? 1400 : 2200);

  if (absDiff < deadband || (st.lastZoomMs > 0 && (now - st.lastZoomMs) < cooldownMs)) {
    return { nextState: st, zoom: null, targetZoom, speedKmh: effSpeed, active: true };
  }

  const maxStep = 0.8;
  const stepped = Math.abs(diff) > maxStep ? curZ + dir * maxStep : targetZoom;
  const nextZoom = Math.round(Math.max(14.5, Math.min(maxCap, stepped)) * 100) / 100;
  st.lastZoomMs = now;
  st.lastZoomDir = dir;

  return { nextState: st, zoom: nextZoom, targetZoom, speedKmh: effSpeed, active: true };
}
