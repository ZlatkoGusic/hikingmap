// ViaPeak — Map viewport geometry, rotated crosshair/bounds, GPS follow camera, North alignment & Smart Nav button

import { normAngle180 } from './geo.js';

/**
 * Maps the screen-center crosshair (width/2, height/2) back into unrotated
 * map container coordinates when the map pane is rotated around
 * (width/2, height * rotOrigY) by mapAngRad radians.
 */
export function calcRotatedCrossPoint(width, height, rotOrigY, mapAngRad) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const oy = Number.isFinite(rotOrigY) ? rotOrigY : 0.5;
  const ang = Number.isFinite(mapAngRad) ? mapAngRad : 0;
  const px = w / 2;
  const py = h * oy;
  const dys = (0.5 - oy) * h;
  return {
    x: px + dys * Math.sin(ang),
    y: py + dys * Math.cos(ang)
  };
}

/**
 * Returns an immutable coordinate copy preferring the point frozen when a
 * menu opened over the live crosshair coordinate (prevents compass rotation
 * or GPS drift while a menu covers the screen from shifting the chosen spot).
 */
export function resolveFrozenMenuPoint(frozenPt, livePt) {
  const src = (frozenPt && Number.isFinite(frozenPt.lat) && Number.isFinite(frozenPt.lng))
    ? frozenPt
    : livePt;
  if (!src || !Number.isFinite(src.lat) || !Number.isFinite(src.lng)) return null;
  return { lat: src.lat, lng: src.lng };
}

/**
 * Computes the exact axis-aligned unrotated container pixel bounds that enclose all 4 corners
 * of a viewport rotated by `mapAngRad` around pivot `(viewW / 2, viewH * rotOrigY)`.
 * Eliminates diagonal tile-clipping cuts when `rotOrigY !== 0.5` (e.g. heading-up 0.68 pivot).
 */
export function computeRotatedViewportPixelBounds(viewW, viewH, rotOrigY, mapAngRad, marginPx) {
  const W = Math.max(1, Number(viewW) || 1);
  const H = Math.max(1, Number(viewH) || 1);
  const origY = Number.isFinite(Number(rotOrigY)) ? Math.max(0, Math.min(1, Number(rotOrigY))) : 0.5;
  const ang = Number.isFinite(Number(mapAngRad)) ? Number(mapAngRad) : 0;
  const m = Number.isFinite(Number(marginPx)) ? Math.max(0, Number(marginPx)) : 64;

  const px = W * 0.5;
  const py = H * origY;
  const ca = Math.cos(-ang);
  const sa = Math.sin(-ang);

  const corners = [
    [-m, -m],
    [W + m, -m],
    [-m, H + m],
    [W + m, H + m]
  ];

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < 4; i++) {
    const dx = corners[i][0] - px;
    const dy = corners[i][1] - py;
    const ux = px + dx * ca - dy * sa;
    const uy = py + dx * sa + dy * ca;
    if (ux < minX) minX = ux;
    if (ux > maxX) maxX = ux;
    if (uy < minY) minY = uy;
    if (uy > maxY) maxY = uy;
  }

  const fMinX = Math.floor(minX);
  const cMaxX = Math.ceil(maxX);
  const fMinY = Math.floor(minY);
  const cMaxY = Math.ceil(maxY);
  return {
    minX: fMinX,
    maxX: cMaxX,
    minY: fMinY,
    maxY: cMaxY,
    width: Math.max(1, cMaxX - fMinX),
    height: Math.max(1, cMaxY - fMinY),
    minDx: fMinX - W * 0.5,
    maxDx: cMaxX - W * 0.5,
    minDy: fMinY - H * 0.5,
    maxDy: cMaxY - H * 0.5
  };
}

/**
 * Computes the compass needle SVG rotation (degrees) for a given map bearing.
 * When map bearing is +60° (clockwise), North points -60° (counterclockwise).
 */
export function calcNorthNeedleDeg(bearing) {
  const b = Number(bearing) || 0;
  const deg = normAngle180(-b);
  return Math.abs(deg) < 0.05 ? 0 : deg;
}

/**
 * Computes the strictly bearing-only state transition when the user clicks the North/Compass button.
 * Preserves center, zoom, pitch, locLock, and follow untouched; disables compass heading-up rotation (mapRot).
 */
export function computeNorthAlignState(state = {}, opts = {}) {
  const duration = opts.duration != null ? Math.max(0, Number(opts.duration)) : 300;
  return {
    easeToOpts: { bearing: 0, duration },
    nextMapRot: false,
    nextLocLock: !!(state && state.locLock),
    nextFollow: !!(state && state.follow),
    needleDeg: 0
  };
}

/**
 * Computes camera padding and transition mode ('jumpTo' vs 'easeTo') for GPS follow.
 * Locks the user location arrow strictly in the lower third via fixed top padding
 * (`Math.round(viewportHeight * 0.35)`), and uses instant `jumpTo` on routine GPS
 * ticks / active navigation / heading-up so overlapping `easeTo` animations and
 * 60 FPS compass bearing updates never collide or cause the arrow to drift/bounce.
 */
export function computeGpsFollowCameraAction(opts = {}) {
  const calOn = !!(opts && opts.calOn);
  const viewportH = Math.max(200, Number(opts && opts.viewportHeight) || 800);
  const topPad = calOn ? 0 : Math.round(viewportH * 0.35);
  const padding = { top: topPad, bottom: 0, left: 0, right: 0 };
  const animateRequested = !!(opts && opts.animateRequested);
  const isGpsTick = !!(opts && opts.isGpsTick);
  const navActive = !!(opts && opts.navActive);
  const headingUp = !!(opts && opts.headingUp);
  const movedM = Number.isFinite(Number(opts && opts.movedM)) ? Number(opts.movedM) : 0;
  const curPadTop = Number.isFinite(Number(opts && opts.currentPaddingTop)) ? Number(opts.currentPaddingTop) : 0;
  const alreadyPadded = Math.abs(curPadTop - topPad) <= 2;

  let mode = animateRequested ? 'easeTo' : 'jumpTo';
  if (calOn) {
    mode = animateRequested ? 'easeTo' : 'jumpTo';
  } else if (isGpsTick) {
    // Routine GPS follow ticks use jumpTo so the red arrow stays rock-solid in the lower third
    if (!animateRequested || navActive || headingUp || movedM <= 120 || alreadyPadded) {
      mode = 'jumpTo';
    }
  }

  return {
    padding,
    mode,
    cancelPrev: true
  };
}

/**
 * Maps marker options onto a clean, low MapLibre DOM z-index band so that:
 * - Regular map markers: 5
 * - Emphasized / snapped markers: 8
 * - User location marker (red GPS arrow): 10
 * - Map tooltips & `.maplibregl-popup`: 30 (strictly ABOVE user location marker)
 * - App info cards (`#ip`, `#nav`, `#sheet`): >= 1050 (strictly ABOVE everything on `#map`)
 */
export function calcBridgeMarkerZIndex(opts = {}) {
  if (opts && opts.isTooltip) return 30;
  const off = Number(opts && opts.zIndexOffset) || 0;
  if ((opts && opts.isUserLocation) || off >= 900) return 10;
  if (off > 0) return 8;
  return 5;
}

/**
 * Pure 4-state resolver for the unified smart GPS/Compass navigation button (#tLocBtn):
 * - State A ('free-rot'):       !gpsFollow && Math.abs(normBearing) > 2  -> white + live rotating compass needle
 * - State B ('free-north'):     !gpsFollow && Math.abs(normBearing) <= 2 -> white + GPS crosshair
 * - State C ('follow-north'):   gpsFollow && !headingUp                  -> green + white GPS crosshair
 * - State D ('follow-heading'): gpsFollow && headingUp                   -> green + white/red compass icon
 */
export function resolveSmartNavButtonState(opts = {}) {
  const gpsFollow = !!(opts && (opts.locLock || opts.follow));
  const headingUp = !!(opts && opts.mapRot);
  const threshold = opts && opts.bearingThreshold != null ? Math.max(0, Number(opts.bearingThreshold)) : 2;
  const normBearing = normAngle180(Number(opts && opts.bearing) || 0);
  const isRotated = Math.abs(normBearing) > threshold;
  const needleDeg = calcNorthNeedleDeg(normBearing);

  if (!gpsFollow) {
    if (isRotated) {
      return {
        state: 'free-rot',
        code: 'A',
        variant: 'white',
        icon: 'compass-needle',
        needleDeg,
        isRotated: true,
        label: 'Poravnaj kartu na sjever'
      };
    }
    return {
      state: 'free-north',
      code: 'B',
      variant: 'white',
      icon: 'gps-target',
      needleDeg: 0,
      isRotated: false,
      label: 'Moja lokacija (centriraj na GPS)'
    };
  }

  if (!headingUp) {
    return {
      state: 'follow-north',
      code: 'C',
      variant: 'green',
      icon: 'gps-target-active',
      needleDeg: 0,
      isRotated: false,
      label: 'GPS praćenje · Sjever gore (dodirni za Kompas)'
    };
  }

  return {
    state: 'follow-heading',
    code: 'D',
    variant: 'green',
    icon: 'compass-active',
    needleDeg,
    isRotated,
    label: 'GPS + Kompas aktivan (dodirni za Sjever gore)'
  };
}

/**
 * Pure click transition planner for the unified 4-state smart navigation button (#tLocBtn).
 */
export function computeSmartNavButtonAction(opts = {}) {
  const current = resolveSmartNavButtonState(opts);
  const duration = opts && opts.duration != null ? Math.max(0, Number(opts.duration)) : 300;

  if (current.state === 'free-rot') {
    return {
      fromState: 'free-rot',
      action: 'align-north-only',
      nextLocLock: false,
      nextFollow: false,
      nextMapRot: false,
      centerOnUser: false,
      lowerThird: false,
      preservePitch: true,
      easeToOpts: { bearing: 0, duration },
      expectedNextState: 'free-north'
    };
  }

  if (current.state === 'free-north') {
    return {
      fromState: 'free-north',
      action: 'enable-follow-north',
      nextLocLock: true,
      nextFollow: false,
      nextMapRot: false,
      centerOnUser: true,
      lowerThird: true,
      preservePitch: true,
      easeToOpts: null,
      expectedNextState: 'follow-north'
    };
  }

  if (current.state === 'follow-north') {
    return {
      fromState: 'follow-north',
      action: 'enable-heading-up',
      nextLocLock: true,
      nextFollow: false,
      nextMapRot: true,
      centerOnUser: true,
      lowerThird: true,
      preservePitch: true,
      easeToOpts: null,
      expectedNextState: 'follow-heading'
    };
  }

  return {
    fromState: 'follow-heading',
    action: 'disable-heading-up-keep-follow',
    nextLocLock: true,
    nextFollow: false,
    nextMapRot: false,
    centerOnUser: false,
    lowerThird: true,
    preservePitch: true,
    easeToOpts: { bearing: 0, duration },
    expectedNextState: 'follow-north'
  };
}

/**
 * Computes the automatic navigation state immediately on map dragstart:
 * disables GPS follow and Heading-Up, resolving immediately to State A (rotated) or State B (north).
 */
export function computeDragStartNavState(bearing, bearingThreshold = 2) {
  return {
    nextLocLock: false,
    nextFollow: false,
    nextMapRot: false,
    buttonState: resolveSmartNavButtonState({
      locLock: false,
      follow: false,
      mapRot: false,
      bearing,
      bearingThreshold
    })
  };
}
