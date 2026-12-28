// ViaPeak — Car navigation initial heading, 2D/3D view config, camera padding & route snapping
import {
  CAR_SNAP_IN_M,
  CAR_SNAP_OUT_M,
  CAR_BEARING_LOCK_SPEED_MPS
} from './constants.js';
import {
  normAngle360,
  shortestAngleDelta,
  haversineApproxM
} from './geo.js';

/**
 * Resolves the initial Heading-Up bearing when Car Navigation starts:
 * - If a fresh valid GPS course is available while moving (>= 1.5 m/s), uses it.
 * - Otherwise (stationary vehicle, heading === null, or pre-fix), computes the
 *   bearing along the first meaningful segment (>= 8 m) of the active route so
 *   car navigation NEVER starts facing default North (0°).
 */
export function computeInitialCarNavHeading(opts) {
  const o = opts || {};
  const gpsH = o.gpsHeading;
  const gpsSpd = o.gpsSpeedMs;
  const fresh = !!o.headingFresh;

  if (
    fresh &&
    gpsH != null &&
    Number.isFinite(Number(gpsH)) &&
    Number(gpsH) >= 0 &&
    (gpsSpd == null || (Number.isFinite(Number(gpsSpd)) && Number(gpsSpd) >= 1.5))
  ) {
    return { headingDeg: Math.round(normAngle360(gpsH) * 10) / 10, source: 'gps' };
  }

  const pts = Array.isArray(o.routePts) ? o.routePts : [];
  const toPt = (p) => {
    if (!p) return null;
    const lat = Array.isArray(p) ? Number(p[0]) : Number(p.lat);
    const lng = Array.isArray(p) ? Number(p[1]) : Number(p.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  };
  const toRad = (d) => d * Math.PI / 180;
  const hvBrg = (a, b) => {
    const p1 = toRad(a.lat), p2 = toRad(b.lat), dl = toRad(b.lng - a.lng);
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return normAngle360(Math.atan2(y, x) * 180 / Math.PI);
  };

  if (pts.length >= 2) {
    let startIdx = 0;
    const pos = toPt(o.pos);
    if (pos) {
      let bestD = Infinity, bestIdx = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const p = toPt(pts[i]);
        if (!p) continue;
        const d = haversineApproxM(pos.lat, pos.lng, p.lat, p.lng);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
      if (bestD <= 120) startIdx = bestIdx;
    }

    const a = toPt(pts[startIdx]);
    if (a) {
      let b = null;
      for (let j = startIdx + 1; j < pts.length; j++) {
        const cand = toPt(pts[j]);
        if (!cand) continue;
        b = cand;
        if (haversineApproxM(a.lat, a.lng, cand.lat, cand.lng) >= 8) break;
      }
      if (b && haversineApproxM(a.lat, a.lng, b.lat, b.lng) > 0.01) {
        return { headingDeg: Math.round(hvBrg(a, b) * 10) / 10, source: 'route' };
      }
    }
  }

  return { headingDeg: 0, source: 'fallback' };
}

/**
 * Resolves Car Navigation 2D / 3D camera & terrain settings.
 * Both modes maintain Heading-Up and lower-quarter positioning; 3D (pitch 62°) is default.
 */
export function resolveCarNavViewModeConfig(mode, lang = 'bs') {
  const en = lang === 'en';
  if (mode === '2d') {
    return {
      mode: '2d',
      nextMode: '3d',
      pitch: 0,
      paddingFraction: 0.52,
      startupZoom: 18.0,
      terrainEnabled: false,
      headingUp: true,
      label: '2D',
      title: en ? 'Car navigation view: 2D (tap for 3D)' : 'Režim auto navigacije: 2D (dodirni za 3D)'
    };
  }
  return {
    mode: '3d',
    nextMode: '2d',
    pitch: 62,
    paddingFraction: 0.58,
    startupZoom: 18.6,
    terrainEnabled: false,
    headingUp: true,
    label: '3D',
    title: en ? 'Car navigation view: 3D (tap for 2D)' : 'Režim auto navigacije: 3D (dodirni za 2D)'
  };
}

/**
 * Computes Car Navigation camera padding so the vehicle icon sits cleanly in the
 * lower quarter/fifth of the screen (~78–82% from top in 3D, ~76% in 2D) while
 * staying 35–50 px above any bottom navigation / HUD bar.
 */
export function computeCarNavPadding(opts) {
  const o = opts || {};
  const vh = Number.isFinite(Number(o.viewportHeight)) && Number(o.viewportHeight) > 0
    ? Number(o.viewportHeight)
    : 800;
  const is2d = o.viewMode === '2d';
  const frac = is2d ? 0.52 : 0.58;
  const desiredTop = Math.round(vh * frac);
  const bottomUiH = Number.isFinite(Number(o.bottomUiHeightPx)) && Number(o.bottomUiHeightPx) > 0
    ? Number(o.bottomUiHeightPx)
    : 0;
  const clearancePx = Number.isFinite(Number(o.clearancePx)) && Number(o.clearancePx) >= 0
    ? Number(o.clearancePx)
    : 44;
  // MapLibre projects center to y = (vh + padTop) / 2.
  // Keep vehicle arrow bottom edge (y + 18px) at least clearancePx above bottomUiH.
  const minBottomSpace = bottomUiH + clearancePx + 18;
  const maxSafeTop = Math.max(0, Math.round(vh - 2 * minBottomSpace));
  const top = Math.max(0, Math.min(desiredTop, maxSafeTop));
  return { top, bottom: 0, left: 0, right: 0 };
}

/**
 * Heading-aware route snapping for active Car Navigation:
 * - Projects GPS position onto active route segments while penalizing opposite-lane
 *   and perpendicular overpass/intersection jumps based on travel heading & monotonic hintIdx.
 * - Hysteresis: snaps cleanly onto the road centerline within <= 35 m (holds until 40 m),
 *   and releases immediately to raw GPS + offRoute=true above > 40 m to trigger rerouting.
 * - Locks last valid road bearing when vehicle speed < 3 km/h (traffic light anti-spin).
 */
export function snapCarToRoute(opts) {
  const o = opts || {};
  const pos = o.pos;
  const pts = Array.isArray(o.routePts) ? o.routePts : [];
  const n = pts.length;

  if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lng) || n < 2) {
    const fb = Number.isFinite(o.lastLockedBearingDeg) ? normAngle360(o.lastLockedBearingDeg) : (Number.isFinite(o.headingDeg) ? normAngle360(o.headingDeg) : 0);
    return {
      snapped: false, offRoute: false, idx: 0, t: 0, d: Infinity,
      pt: pos || { lat: 0, lng: 0 }, doneD: 0, remD: 0,
      segBearing: fb, displayPos: pos || { lat: 0, lng: 0 },
      displayBearing: fb, lockedBearing: fb, bearingLocked: false
    };
  }

  const toRad = (d) => d * Math.PI / 180;
  const ky = 111320;
  const kx = Math.cos(toRad(pos.lat)) * 111320;
  const cumD = o.cumD;
  const hintIdx = Number.isFinite(o.hintIdx) ? Math.max(0, Math.min(n - 2, Math.floor(o.hintIdx))) : null;
  const speedMps = (o.speedMps != null && Number.isFinite(Number(o.speedMps)) && Number(o.speedMps) >= 0) ? Number(o.speedMps) : null;
  const hasGpsHdg = o.headingDeg != null && Number.isFinite(Number(o.headingDeg)) && Number(o.headingDeg) >= 0;
  const hasLocked = o.lastLockedBearingDeg != null && Number.isFinite(Number(o.lastLockedBearingDeg));
  const refHeading = (hasGpsHdg && (speedMps == null || speedMps >= 1.2))
    ? normAngle360(o.headingDeg)
    : (hasLocked ? normAngle360(o.lastLockedBearingDeg) : null);

  const segBearingAt = (i) => {
    const a = pts[i];
    let b = pts[Math.min(n - 1, i + 1)];
    for (let k = i + 1; k < n; k++) {
      const cand = pts[k];
      const dx = (cand.lng - a.lng) * kx;
      const dy = (cand.lat - a.lat) * ky;
      b = cand;
      if (dx * dx + dy * dy >= 36) break; // >= 6m chord avoids noisy micro-vertex angles
    }
    const dx = (b.lng - a.lng) * kx;
    const dy = (b.lat - a.lat) * ky;
    if (dx * dx + dy * dy < 1e-6) return refHeading != null ? refHeading : 0;
    return normAngle360(Math.atan2(dx, dy) * 180 / Math.PI);
  };

  const scan = (i0, i1) => {
    let best = null;
    for (let i = i0; i <= i1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = (b.lng - a.lng) * kx;
      const dy = (b.lat - a.lat) * ky;
      const l2 = dx * dx + dy * dy;
      const px = (pos.lng - a.lng) * kx;
      const py = (pos.lat - a.lat) * ky;
      const u = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const qx = px - u * dx;
      const qy = py - u * dy;
      const d = Math.hypot(qx, qy);
      const sb = segBearingAt(i);

      let penalty = 0;
      if (refHeading != null) {
        const angDiff = Math.abs(shortestAngleDelta(refHeading, sb));
        if (angDiff > 95) {
          penalty = 45 + (angDiff - 95) * 0.6; // reject opposite lane / overpass return leg
        } else if (angDiff > 45) {
          penalty = (angDiff - 45) * 0.35; // slight cost for perpendicular cross-street
        }
      }
      if (hintIdx != null && i >= hintIdx && i <= hintIdx + 12) {
        penalty -= 4; // monotonic forward continuity on overlapping ramps/loops
      }

      const score = d + penalty;
      if (!best || score < best.score) {
        best = {
          idx: i,
          t: u,
          d,
          score,
          segBearing: sb,
          pt: { lat: a.lat + u * (b.lat - a.lat), lng: a.lng + u * (b.lng - a.lng) }
        };
      }
    }
    return best;
  };

  let res = hintIdx != null ? scan(Math.max(0, hintIdx - 4), Math.min(n - 2, hintIdx + 40)) : null;
  if (!res || res.d > 90) {
    const full = scan(0, n - 2);
    if (!res || (full && full.score + 20 < res.score)) res = full;
  }

  const totalD = cumD && cumD.length === n ? cumD[n - 1] : 0;
  const segLen = cumD && cumD.length === n && res.idx < n - 1 ? (cumD[res.idx + 1] - cumD[res.idx]) : 0;
  const doneD = cumD && cumD.length === n ? (cumD[res.idx] + res.t * segLen) : 0;
  const remD = Math.max(0, totalD - doneD);

  const accM = o.accuracyM != null && Number.isFinite(Number(o.accuracyM)) && Number(o.accuracyM) > 0 ? Number(o.accuracyM) : null;
  const weakGps = accM != null && accM > 150;
  const wasSnapped = Boolean(o.wasSnapped !== undefined ? o.wasSnapped : o.prevSnapped);
  const hdgDelta = hasGpsHdg ? Math.abs(shortestAngleDelta(normAngle360(o.headingDeg), res.segBearing)) : null;
  const hasMovingHdg = hasGpsHdg && (speedMps == null || speedMps >= CAR_BEARING_LOCK_SPEED_MPS);
  let snapped = false;
  if (!weakGps) {
    if (wasSnapped) {
      snapped = res.d <= 32 && (!hasMovingHdg || hdgDelta <= 110);
    } else if (hasMovingHdg) {
      snapped = res.d <= CAR_SNAP_IN_M && hdgDelta <= 55;
    } else {
      snapped = res.d <= 8;
    }
  }
  const offRoute = weakGps ? (res.d > accM * 1.3) : (res.d > CAR_SNAP_OUT_M);
  const isStationary = speedMps != null && speedMps < CAR_BEARING_LOCK_SPEED_MPS;
  const bearingLocked = !!(isStationary && hasLocked);

  const displayPos = snapped ? res.pt : { lat: pos.lat, lng: pos.lng };
  let displayBearing;
  if (bearingLocked) {
    displayBearing = normAngle360(o.lastLockedBearingDeg);
  } else if (snapped) {
    displayBearing = res.segBearing;
  } else if (hasMovingHdg) {
    displayBearing = normAngle360(o.headingDeg);
  } else if (hasLocked) {
    displayBearing = normAngle360(o.lastLockedBearingDeg);
  } else if (hasGpsHdg) {
    displayBearing = normAngle360(o.headingDeg);
  } else {
    displayBearing = res.segBearing;
  }

  return {
    snapped,
    offRoute,
    idx: res.idx,
    t: res.t,
    d: res.d,
    pt: res.pt,
    doneD,
    remD,
    segBearing: Math.round(res.segBearing * 10) / 10,
    displayPos,
    displayBearing: Math.round(displayBearing * 10) / 10,
    lockedBearing: Math.round(displayBearing * 10) / 10,
    bearingLocked
  };
}
