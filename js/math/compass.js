// ViaPeak — Compass calibration, celestial alignment, GPS watchdog, trail return & SOS
import { normAngle180, normAngle360, shortestAngleDelta } from './geo.js';
import { getLocaleTag } from './i18n-math.js';

/**
 * Safely formats an SOS text payload; returns null if fix is missing/invalid.
 */
export function formatSosText(fix, utmFn, lang = 'bs') {
  if (!fix || typeof fix.lat !== 'number' || typeof fix.lng !== 'number' || isNaN(fix.lat) || isNaN(fix.lng)) {
    return null;
  }
  const en = lang === 'en';
  const utmStr = typeof utmFn === 'function' ? utmFn(fix.lat, fix.lng) : '';
  const tStr = fix.t ? new Date(fix.t).toLocaleTimeString(getLocaleTag(lang), { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  return (
    (en ? 'EMERGENCY – my location\n' : 'HITNO – moja pozicija\n') +
    fix.lat.toFixed(5) + ', ' + fix.lng.toFixed(5) +
    (fix.acc ? ' (±' + Math.round(fix.acc) + ' m)' : '') +
    (utmStr ? '\nUTM ' + utmStr : '') +
    (fix.alt != null ? (en ? '\nElevation: ' : '\nVisina: ') + Math.round(fix.alt) + ' m' : '') +
    '\nhttps://maps.google.com/?q=' + fix.lat.toFixed(5) + ',' + fix.lng.toFixed(5) +
    (tStr ? (en ? '\nTime: ' : '\nVrijeme: ') + tStr : '')
  );
}

/**
 * Computes exact compass calibration offset (deg in [-180, 180]) so that
 * pointing the phone at `targetAzDeg` yields true heading === `targetAzDeg`:
 *   (rawHeadingDeg + offset + (declOn ? declDeg : 0)) mod 360 === targetAzDeg.
 */
export function computeCompassCalibrationOffset(opts) {
  const o = opts || {};
  const targetAz = Number(o.targetAzDeg);
  const rawHdg = Number(o.rawHeadingDeg);
  if (!Number.isFinite(targetAz) || !Number.isFinite(rawHdg)) return 0;
  const decl = o.declOn === false ? 0 : (Number(o.declDeg) || 0);
  const diff = normAngle180(targetAz - rawHdg - decl);
  return normAngle180(Math.round(diff * 10) / 10);
}

/**
 * Applies calibration offset and optional magnetic declination to raw compass heading.
 */
export function applyCompassHeading(opts) {
  const o = opts || {};
  const rawHdg = Number(o.rawHeadingDeg) || 0;
  if (o.gpsMode) return normAngle360(rawHdg);
  const off = Number(o.hdgOff) || 0;
  const decl = o.declOn === false ? 0 : (Number(o.declDeg) || 0);
  return normAngle360(rawHdg + off + decl);
}

/**
 * Tilt-compensated compass heading (0..360 true/magnetic clockwise from North)
 * from W3C DeviceOrientation Euler Z-X'-Y'' angles (alpha, beta, gamma).
 */
export function calcDeviceOrientationHeading(opts) {
  const o = opts || {};
  if (o.alpha == null || !Number.isFinite(Number(o.alpha))) return null;
  const R = Math.PI / 180;
  const B = Number(o.beta) || 0;
  const A = Number(o.alpha) * R;
  const Br = B * R;
  const G = (Number(o.gamma) || 0) * R;
  const sA = Math.sin(A), cA = Math.cos(A);
  const sB = Math.sin(Br), cB = Math.cos(Br);
  const sG = Math.sin(G), cG = Math.cos(G);
  // Top-of-device vector (0,1,0) projected onto East/North horizontal plane
  const tE = -sA * cB;
  const tN = cA * cB;
  // Back-of-device vector (0,0,-1) projected onto East/North horizontal plane (used when upright)
  const bE = -cA * sG - sA * sB * cG;
  const bN = -sA * sG + cA * sB * cG;
  const tl = Math.hypot(tE, tN) || 1;
  const bl = Math.hypot(bE, bN) || 1;
  const w = Math.max(0, Math.min(1, (B - 55) / 35));
  const h = Math.atan2((1 - w) * tE / tl + w * bE / bl, (1 - w) * tN / tl + w * bN / bl) / R;
  return normAngle360(h + (Number(o.screenAngle) || 0));
}

export function calcSunPosition(lat, lng, dt) {
  const R = Math.PI / 180;
  const date = dt instanceof Date ? dt : new Date(dt || Date.now());
  const d = date.getTime() / 86400000 - 10957.5;
  const L0 = normAngle360(280.46 + 0.9856474 * d);
  const g = normAngle360(357.528 + 0.9856003 * d) * R;
  const lam = (L0 + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
  const eps = (23.439 - 0.0000004 * d) * R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const dec = Math.asin(Math.max(-1, Math.min(1, Math.sin(eps) * Math.sin(lam))));
  const ha = normAngle360(280.46061837 + 360.98564736629 * d) * R + lng * R - ra;
  const phi = lat * R;
  const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)))) / R;
  const az = normAngle360(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / R);
  return { az, alt };
}

export function calcMoonPosition(lat, lng, dt) {
  const R = Math.PI / 180;
  const date = dt instanceof Date ? dt : new Date(dt || Date.now());
  const d = date.getTime() / 86400000 - 10957.5;
  const L = normAngle360(218.3164 + 13.1763965 * d) * R;
  const M = normAngle360(134.9634 + 13.0649930 * d) * R;
  const F = normAngle360(93.2721 + 13.2293502 * d) * R;
  const Ms = normAngle360(357.5291 + 0.9856003 * d) * R;
  const D = normAngle360(297.8502 + 12.1907491 * d) * R;
  const lon = L + (6.2888 * Math.sin(M) + 1.2740 * Math.sin(2 * D - M) + 0.6583 * Math.sin(2 * D) + 0.2136 * Math.sin(2 * M) - 0.1851 * Math.sin(Ms) - 0.1143 * Math.sin(2 * F)) * R;
  const latE = (5.1281 * Math.sin(F) + 0.2806 * Math.sin(M + F) + 0.2777 * Math.sin(M - F) + 0.1732 * Math.sin(2 * D - F)) * R;
  const eps = (23.4393 - 0.0000004 * d) * R;
  const ra = Math.atan2(Math.sin(lon) * Math.cos(eps) - Math.tan(latE) * Math.sin(eps), Math.cos(lon));
  const dec = Math.asin(Math.max(-1, Math.min(1, Math.sin(latE) * Math.cos(eps) + Math.cos(latE) * Math.sin(eps) * Math.sin(lon))));
  const ha = normAngle360(280.46061837 + 360.98564736629 * d) * R + lng * R - ra;
  const phi = lat * R;
  const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)))) / R;
  const az = normAngle360(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / R);
  return { az, alt };
}

export function calcPolarisPosition(lat, lng, dt) {
  const R = Math.PI / 180;
  const date = dt instanceof Date ? dt : new Date(dt || Date.now());
  const d = date.getTime() / 86400000 - 10957.5;
  const yrs = d / 365.25;
  const ra = (37.9546 + 0.140 * yrs) * R;
  const dec = (89.2641 + 0.0042 * yrs) * R;
  const ha = normAngle360(280.46061837 + 360.98564736629 * d) * R + lng * R - ra;
  const phi = lat * R;
  const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)))) / R;
  const az = normAngle360(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / R);
  return { az, alt };
}

export function getSkyCalibrationOptions(lat, lng, dt, lang = 'bs') {
  const en = lang === 'en';
  const now = dt instanceof Date ? dt : new Date(dt || Date.now());
  const s = calcSunPosition(lat, lng, now);
  const m = calcMoonPosition(lat, lng, now);
  const opts = [];
  if (s.alt >= -1) {
    if (s.alt <= 68) opts.push({ k: 'sun', az: s.az, alt: s.alt, lbl: (en ? 'Sun ' : 'Sunce ') + Math.round(s.az) + '°' });
    if (s.alt >= 5 && s.alt <= 78) {
      const shAz = normAngle360(s.az + 180);
      opts.push({ k: 'shadow', az: shAz, alt: s.alt, lbl: (en ? 'Shadow ' : 'Sjena ') + Math.round(shAz) + '°' });
    }
    if (m.alt >= 5 && m.alt <= 68) opts.push({ k: 'moon', az: m.az, alt: m.alt, lbl: (en ? 'Moon ' : 'Mjesec ') + Math.round(m.az) + '°' });
  } else {
    if (m.alt >= 0 && m.alt <= 68) opts.push({ k: 'moon', az: m.az, alt: m.alt, lbl: (en ? 'Moon ' : 'Mjesec ') + Math.round(m.az) + '°' });
    if (lat >= 5) {
      const p = calcPolarisPosition(lat, lng, now);
      opts.push({ k: 'polaris', az: p.az, alt: p.alt, lbl: en ? 'Polaris 0°' : 'Sjevernjača 0°' });
    }
  }
  return { opts, isDay: s.alt >= -1, sun: s, moon: m };
}

/**
 * Decides whether a frozen/stale iOS PWA or mobile GPS watchPosition session
 * should be cleanly restarted on app resume, timeout, or periodic watchdog check.
 */
export function shouldRestartGpsWatch(opts) {
  const o = opts || {};
  if (!o.watchActive || o.permissionDenied || o.isVisible === false) return false;
  const now = Number(o.nowMs) || 0;
  const lastPos = Number(o.lastPosAt) || 0;
  const lastStart = Number(o.lastStartAt) || 0;
  const lastRestart = Number(o.lastRestartAt) || 0;
  const staleMs = Number(o.staleMs) > 0 ? Number(o.staleMs) : 15000;
  const minCooldownMs = Number(o.minCooldownMs) > 0 ? Number(o.minCooldownMs) : 8000;
  const resumeThresholdMs = Number(o.resumeThresholdMs) > 0 ? Number(o.resumeThresholdMs) : 3500;
  const reason = o.reason || 'watchdog';

  if (lastRestart > 0 && now - lastRestart < minCooldownMs) return false;
  const refAt = lastPos > 0 ? lastPos : lastStart;

  if (reason === 'resume') {
    if (o.wasHidden) return true;
    return refAt > 0 && (now - refAt) >= resumeThresholdMs;
  }
  if (reason === 'timeout') {
    return lastStart <= 0 || (now - lastStart) >= minCooldownMs;
  }
  // Periodic watchdog while app is visible
  return refAt > 0 && (now - refAt) >= staleMs;
}

/**
 * Determines whether trail/hiking navigation should replace the turn-by-turn
 * maneuver sign with a live return-to-trail directional compass pointer
 * (active whenever the dashed red return line appears off-trail, and restored
 * to turn-by-turn immediately upon rejoining the trail).
 */
export function getTrailReturnPointer(opts) {
  const o = opts || {};
  const pf = o.navProfile || 'trail';
  const distM = Number(o.offDistM) || 0;
  const thresh = Number(o.redLineThresholdM) > 0 ? Number(o.redLineThresholdM) : 15;
  const prevRot = Number.isFinite(o.prevRotDeg) ? Number(o.prevRotDeg) : 0;
  const brgDeg = normAngle360(Number(o.bearingToTrailDeg) || 0);
  const hdgDeg = normAngle360(Number(o.headingDeg) || 0);
  const headingFresh = !!o.headingFresh;

  if (pf !== 'trail' || o.atEnd || !(distM > thresh)) {
    return {
      active: false,
      rotDeg: prevRot,
      bearingDeg: brgDeg,
      distM,
      headingFresh
    };
  }
  const rel = headingFresh ? (brgDeg - hdgDeg) : brgDeg;
  const delta = (((rel - prevRot) % 360) + 540) % 360 - 180;
  return {
    active: true,
    rotDeg: prevRot + delta,
    bearingDeg: brgDeg,
    distM,
    headingFresh
  };
}

/**
 * Computes a deadzone-stabilized, 0.5°-quantized arrow rotation angle in [-180, 180]
 * relative to mapBearingDeg, preventing 359° <-> 1° wrap-around jumps and sub-degree DOM jitter.
 */
export function computeStableArrowAngle(targetDeg, mapBearingDeg, lastWrittenDeg, deadzoneDeg = 1.5) {
  const hasLast = lastWrittenDeg != null && Number.isFinite(Number(lastWrittenDeg));
  const prev = hasLast ? Number(lastWrittenDeg) : null;
  const tgt = targetDeg == null ? NaN : Number(targetDeg);
  if (!Number.isFinite(tgt)) {
    return { deg: prev !== null ? prev : 0, changed: false };
  }
  const brg = mapBearingDeg != null && Number.isFinite(Number(mapBearingDeg)) ? Number(mapBearingDeg) : 0;
  const dz = deadzoneDeg != null && Number.isFinite(Number(deadzoneDeg)) && Number(deadzoneDeg) >= 0 ? Number(deadzoneDeg) : 1.5;
  const rel = normAngle180(tgt - brg);
  const rawSnapped = Math.round(rel * 2) / 2;
  const snapped = rawSnapped === 0 ? 0 : (rawSnapped === 180 ? -180 : rawSnapped);
  if (prev === null) {
    return { deg: snapped, changed: true };
  }
  if (Math.abs(shortestAngleDelta(prev, rel)) < dz) {
    return { deg: prev, changed: false };
  }
  if (Math.abs(shortestAngleDelta(prev, snapped)) === 0) {
    return { deg: prev, changed: false };
  }
  return { deg: snapped, changed: true };
}

