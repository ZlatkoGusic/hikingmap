// ViaPeak — Pure Topographic & Astronomical Solar Window Math (Level 2: imports ./compass.js, pure browser-free ESM)
// Computes both astronomical (-0.833°) and DEM terrain-occluded sunrise/sunset, direct sun duration,
// shadow loss, multi-crossing gorge intervals, and SVG solar-arc samples using one consistent solar model.

import { calcSunPosition } from './compass.js';
import { normAngle360 } from './geo.js';

export const SOLAR_ASTRO_HORIZON_DEG = -0.833;

/**
 * Linearly interpolates terrain horizon altitude (degrees) at any azimuth [0..360)
 * from a 72-azimuth horizon profile produced by computeHorizonProfile.
 */
export function interpolateHorizonAlt(horizonProfile, azDeg) {
  if (!horizonProfile || !horizonProfile.anglesDeg || !horizonProfile.anglesDeg.length) return NaN;
  const arr = horizonProfile.anglesDeg;
  const n = arr.length;
  const step = Number(horizonProfile.stepDeg) || (360 / n);
  const norm = normAngle360(azDeg);
  const pos = norm / step;
  const i0 = Math.floor(pos) % n;
  const i1 = (i0 + 1) % n;
  const t = pos - Math.floor(pos);
  const a0 = arr[i0];
  const a1 = arr[i1];
  if (Number.isFinite(a0) && Number.isFinite(a1)) return a0 + (a1 - a0) * t;
  if (Number.isFinite(a0)) return a0;
  if (Number.isFinite(a1)) return a1;
  return NaN;
}

/**
 * Formats a minute duration as compact 'Xh Ym' or 'Y min'.
 */
export function formatDurationHm(totalMin) {
  const m = Math.max(0, Math.round(Number(totalMin) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h <= 0) return r + ' min';
  return h + 'h ' + String(r).padStart(2, '0') + 'm';
}

/**
 * Formats a UTC epoch timestamp (ms) into 'HH:MM' in local time or a fixed tzOffsetMin (minutes east of UTC).
 */
export function formatTimeHm(ms, tzOffsetMin = null) {
  if (!Number.isFinite(ms)) return '—';
  if (Number.isFinite(tzOffsetMin)) {
    const shifted = new Date(ms + tzOffsetMin * 60000);
    return String(shifted.getUTCHours()).padStart(2, '0') + ':' + String(shifted.getUTCMinutes()).padStart(2, '0');
  }
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function resolveDayStartMs(dateMs, tzOffsetMin) {
  if (Number.isFinite(tzOffsetMin)) {
    const shift = tzOffsetMin * 60000;
    const d = new Date(dateMs + shift);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - shift;
  }
  const d = new Date(dateMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

function refineCrossing(t0, t1, evalMargin, rising) {
  let lo = t0;
  let hi = t1;
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) * 0.5;
    const m = evalMargin(mid);
    const above = m >= 0;
    if ((rising && above) || (!rising && !above)) hi = mid;
    else lo = mid;
  }
  return (lo + hi) * 0.5;
}

function scanIntervals(dayStartMs, stepMs, stepCount, evalMargin) {
  const intervals = [];
  let prevT = dayStartMs;
  let prevM = evalMargin(prevT);
  let openStart = prevM >= 0 ? prevT : null;

  for (let i = 1; i <= stepCount; i++) {
    const t = dayStartMs + i * stepMs;
    const m = evalMargin(t);
    if (prevM < 0 && m >= 0) {
      openStart = refineCrossing(prevT, t, evalMargin, true);
    } else if (prevM >= 0 && m < 0) {
      const end = refineCrossing(prevT, t, evalMargin, false);
      intervals.push({ startMs: openStart != null ? openStart : dayStartMs, endMs: end });
      openStart = null;
    }
    prevT = t;
    prevM = m;
  }
  if (openStart != null) {
    intervals.push({ startMs: openStart, endMs: dayStartMs + stepCount * stepMs });
  }
  return intervals;
}

function sumIntervalsMin(intervals) {
  let ms = 0;
  for (let i = 0; i < intervals.length; i++) {
    ms += Math.max(0, intervals[i].endMs - intervals[i].startMs);
  }
  return ms / 60000;
}

/**
 * Computes astronomical and (when horizonProfile is available) topographical solar windows
 * for a given point and date using calcSunPosition.
 *
 * @param {number} lat
 * @param {number} lng
 * @param {Date|number} dateInput
 * @param {object|null} [horizonProfile]
 * @param {object} [opts] { tzOffsetMin?: number, stepMin?: number, arcSamples?: number }
 */
export function computeSolarHorizon(lat, lng, dateInput, horizonProfile = null, opts = {}) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;

  const nowMs = dateInput instanceof Date ? dateInput.getTime() : (Number.isFinite(Number(dateInput)) ? Number(dateInput) : Date.now());
  const tzOffsetMin = Number.isFinite(opts.tzOffsetMin) ? Number(opts.tzOffsetMin) : null;
  const stepMin = Number(opts.stepMin) > 0 ? Number(opts.stepMin) : 2;
  const stepMs = stepMin * 60000;
  const stepCount = Math.round(1440 / stepMin);
  const dayStartMs = resolveDayStartMs(nowMs, tzOffsetMin);

  const hasTopo = Boolean(horizonProfile && horizonProfile.validCount > 0 && horizonProfile.anglesDeg);
  const effectiveTopoThresholdDeg = (hAlt) => (
    Number.isFinite(hAlt)
      ? Math.max(SOLAR_ASTRO_HORIZON_DEG, hAlt + SOLAR_ASTRO_HORIZON_DEG)
      : SOLAR_ASTRO_HORIZON_DEG
  );
  const evalSun = (ms) => calcSunPosition(la, lo, new Date(ms));
  const evalAstroMargin = (ms) => evalSun(ms).alt - SOLAR_ASTRO_HORIZON_DEG;
  const evalTopoMargin = (ms) => {
    const pos = evalSun(ms);
    const hAlt = interpolateHorizonAlt(horizonProfile, pos.az);
    return pos.alt - effectiveTopoThresholdDeg(hAlt);
  };

  const astroIntervals = scanIntervals(dayStartMs, stepMs, stepCount, evalAstroMargin);
  const astroDaylightMin = sumIntervalsMin(astroIntervals);

  let astroStatus = 'normal';
  if (astroIntervals.length === 0) astroStatus = 'polar-night';
  else if (astroDaylightMin >= 1439.5) astroStatus = 'polar-day';

  const astroSunriseMs = astroStatus === 'normal' ? astroIntervals[0].startMs : null;
  const astroSunsetMs = astroStatus === 'normal' ? astroIntervals[astroIntervals.length - 1].endMs : null;

  const topoIntervals = hasTopo
    ? scanIntervals(dayStartMs, stepMs, stepCount, evalTopoMargin)
    : astroIntervals;
  const directSunMin = hasTopo ? sumIntervalsMin(topoIntervals) : astroDaylightMin;
  const shadowLossMin = hasTopo ? Math.max(0, astroDaylightMin - directSunMin) : 0;

  const topoSunriseMs = hasTopo && topoIntervals.length ? topoIntervals[0].startMs : null;
  const topoSunsetMs = hasTopo && topoIntervals.length ? topoIntervals[topoIntervals.length - 1].endMs : null;

  const morningLossMin = (hasTopo && Number.isFinite(astroSunriseMs) && Number.isFinite(topoSunriseMs))
    ? Math.max(0, (topoSunriseMs - astroSunriseMs) / 60000)
    : 0;
  const eveningLossMin = (hasTopo && Number.isFinite(astroSunsetMs) && Number.isFinite(topoSunsetMs))
    ? Math.max(0, (astroSunsetMs - topoSunsetMs) / 60000)
    : 0;

  // Solar noon & peak altitude (coarse 10-min scan + local refinement)
  let solarNoonMs = dayStartMs + 12 * 3600000;
  let maxSunAltDeg = -90;
  for (let i = 0; i <= 144; i++) {
    const t = dayStartMs + i * 600000;
    const alt = evalSun(t).alt;
    if (alt > maxSunAltDeg) {
      maxSunAltDeg = alt;
      solarNoonMs = t;
    }
  }

  // Current sun state
  const nowPos = evalSun(nowMs);
  const nowHorizonAlt = hasTopo ? interpolateHorizonAlt(horizonProfile, nowPos.az) : SOLAR_ASTRO_HORIZON_DEG;
  const nowThr = hasTopo ? effectiveTopoThresholdDeg(nowHorizonAlt) : SOLAR_ASTRO_HORIZON_DEG;
  const isSunUpAstro = nowPos.alt >= SOLAR_ASTRO_HORIZON_DEG;
  const isSunUpTopo = hasTopo ? nowPos.alt >= nowThr : isSunUpAstro;

  // Normalized SVG arc samples across astronomical daylight window (or 06:00-18:00 fallback)
  const arcStart = Number.isFinite(astroSunriseMs) ? astroSunriseMs : (dayStartMs + 6 * 3600000);
  const arcEnd = Number.isFinite(astroSunsetMs) ? astroSunsetMs : (dayStartMs + 18 * 3600000);
  const arcSamples = Math.max(12, Math.min(72, Number(opts.arcSamples) || 40));
  const arcPoints = [];
  const span = Math.max(60000, arcEnd - arcStart);
  for (let i = 0; i <= arcSamples; i++) {
    const frac = i / arcSamples;
    const t = arcStart + frac * span;
    const pos = evalSun(t);
    const hRaw = hasTopo ? interpolateHorizonAlt(horizonProfile, pos.az) : 0;
    const hAlt = Number.isFinite(hRaw) ? Math.max(0, hRaw) : 0;
    arcPoints.push({
      frac,
      ms: t,
      az: pos.az,
      sunAlt: pos.alt,
      horizonAlt: hAlt,
      lit: pos.alt >= (hasTopo ? effectiveTopoThresholdDeg(hRaw) : SOLAR_ASTRO_HORIZON_DEG)
    });
  }
  const nowFrac = Math.max(0, Math.min(1, (nowMs - arcStart) / span));

  return {
    hasTopo,
    astroStatus,
    astroSunriseMs,
    astroSunsetMs,
    astroDaylightMin,
    topoSunriseMs,
    topoSunsetMs,
    directSunMin,
    shadowLossMin,
    morningLossMin,
    eveningLossMin,
    solarNoonMs,
    maxSunAltDeg,
    nowMs,
    nowFrac,
    nowSunAz: nowPos.az,
    nowSunAlt: nowPos.alt,
    nowHorizonAlt: Number.isFinite(nowHorizonAlt) ? nowHorizonAlt : SOLAR_ASTRO_HORIZON_DEG,
    isSunUpAstro,
    isSunUpTopo,
    intervals: topoIntervals,
    arcPoints
  };
}
