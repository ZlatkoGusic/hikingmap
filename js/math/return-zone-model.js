// ViaPeak — Pure Return Zone Cutoff, Pace & Decision Math (js/math/ only, 0 DOM/window/storage/fetch)
import { haversineApproxM } from './geo.js';
import { computeSolarHorizon } from './solar-horizon.js';
import { computeCivilTwilightEndMs, parseStrictFiniteNum } from './point-info-present.js';
import { aggregateWeatherHour } from './weather.js';
import { ROUTE_PLAN_PACES, toblerSpeedKmh } from './route-plan-calc.js';

export const RETURN_ZONE_MARGINS = Object.freeze([0, 30, 60]);
export const RETURN_ZONE_PACE_MODES = Object.freeze(['auto', 'easy', 'std', 'fast']);
export const RETURN_ZONE_STORM_MAX_DIST_M = 25000;
export const RETURN_ZONE_STORM_MAX_AGE_MS = 6 * 3600000;
export const RETURN_ZONE_PACE_MIN = 0.55;
export const RETURN_ZONE_PACE_MAX = 1.5;

const STORM_CODES = new Set([95, 96, 99]);

export function computeTomorrowStartMs(nowMs, tzOffsetMin = null, hour = 8) {
  const base = parseStrictFiniteNum(nowMs);
  if (base === null) return null;
  const h = Number.isFinite(Number(hour)) ? Number(hour) : 8;
  const tz = parseStrictFiniteNum(tzOffsetMin);
  if (tz !== null) {
    const shift = tz * 60000;
    const d = new Date(base + shift);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, h, 0, 0, 0) - shift;
  }
  const d = new Date(base);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, 0, 0, 0).getTime();
}

export function parseOpenMeteoLocalIsoMs(isoStr, offsetSec = 0) {
  if (typeof isoStr !== 'string' || !isoStr.trim()) return null;
  const s = isoStr.trim();
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (!m) return null;
  const utcMs = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  const off = Number.isFinite(Number(offsetSec)) ? Number(offsetSec) : 0;
  return utcMs - off * 1000;
}

export function evaluateStormCutoff(weatherSnapshot, baseLat, baseLng, nowMs, limitMs) {
  const empty = { eligible: false, triggered: false, reason: 'missing', stormMs: null, ageMin: null, distKm: null };
  if (!weatherSnapshot || typeof weatherSnapshot !== 'object') return empty;
  const raw = weatherSnapshot.raw;
  const hourly = raw && raw.hourly;
  if (!hourly || !Array.isArray(hourly.time) || !hourly.time.length) return empty;
  const ll = weatherSnapshot.ll;
  const wLat = parseStrictFiniteNum(ll && ll.lat);
  const wLng = parseStrictFiniteNum(ll && (ll.lng !== undefined ? ll.lng : ll.lon));
  const bLat = parseStrictFiniteNum(baseLat);
  const bLng = parseStrictFiniteNum(baseLng);
  if (wLat === null || wLng === null || bLat === null || bLng === null) return empty;

  const distM = haversineApproxM(bLat, bLng, wLat, wLng);
  const distKm = +(distM / 1000).toFixed(1);
  if (!Number.isFinite(distM) || distM > RETURN_ZONE_STORM_MAX_DIST_M) {
    return { eligible: false, triggered: false, reason: 'far', stormMs: null, ageMin: null, distKm };
  }

  const fetchedAtMs = parseStrictFiniteNum(weatherSnapshot.fetchedAtMs);
  const curMs = parseStrictFiniteNum(nowMs);
  if (fetchedAtMs === null || curMs === null) {
    return { eligible: false, triggered: false, reason: 'stale', stormMs: null, ageMin: null, distKm };
  }
  const ageMs = curMs - fetchedAtMs;
  const ageMin = Math.max(0, Math.round(ageMs / 60000));
  if (ageMs > RETURN_ZONE_STORM_MAX_AGE_MS || ageMs < -3600000) {
    return { eligible: false, triggered: false, reason: 'stale', stormMs: null, ageMin, distKm };
  }

  const offsetSec = Number.isFinite(Number(raw.offsetSec)) ? Number(raw.offsetSec) : 0;
  const maxMs = parseStrictFiniteNum(limitMs) ?? (curMs + 18 * 3600000);
  const minMs = curMs - 30 * 60000;

  for (let i = 0; i < hourly.time.length; i++) {
    const slotMs = parseOpenMeteoLocalIsoMs(hourly.time[i], offsetSec);
    if (slotMs === null || slotMs < minMs) continue;
    if (slotMs >= maxMs) break;
    const agg = aggregateWeatherHour(hourly, i, 'prosjek');
    const isThunder = STORM_CODES.has(Math.round(agg.code));
    const isHeavyRain = agg.mm >= 4;
    const isStrongGust = agg.gusts >= 55;
    if (isThunder || isHeavyRain || isStrongGust) {
      const cause = isThunder ? 'thunder' : (isHeavyRain ? 'rain' : 'gusts');
      return {
        eligible: true,
        triggered: true,
        reason: 'storm',
        cause,
        stormMs: Math.max(curMs, slotMs),
        code: Math.round(agg.code),
        mm: +agg.mm.toFixed(1),
        gusts: Math.round(agg.gusts),
        ageMin,
        distKm
      };
    }
  }
  return { eligible: true, triggered: false, reason: 'clear', stormMs: null, ageMin, distKm };
}

export function resolveReturnCutoff(params = {}) {
  const lat = parseStrictFiniteNum(params.lat);
  const lng = parseStrictFiniteNum(params.lng);
  const nowMs = parseStrictFiniteNum(params.nowMs);
  if (lat === null || lng === null || nowMs === null) return null;

  const tzOffsetMin = parseStrictFiniteNum(params.tzOffsetMin);
  const marginRaw = parseStrictFiniteNum(params.marginMin);
  const marginMin = marginRaw !== null ? Math.max(0, Math.min(180, Math.round(marginRaw))) : 30;
  const solar = computeSolarHorizon(lat, lng, nowMs, params.horizonProfile || null, { tzOffsetMin });

  const astroStatus = solar ? solar.astroStatus : 'normal';
  const astroSunsetMs = solar && Number.isFinite(solar.astroSunsetMs) ? solar.astroSunsetMs : null;
  const topoSunsetMs = solar && solar.hasTopo && Number.isFinite(solar.topoSunsetMs) ? solar.topoSunsetMs : null;
  const hasTopo = Boolean(solar && solar.hasTopo && topoSunsetMs !== null);
  const sunsetMs = hasTopo ? topoSunsetMs : astroSunsetMs;
  const eveningLossMin = hasTopo && astroSunsetMs !== null
    ? Math.max(0, Math.round((astroSunsetMs - topoSunsetMs) / 60000))
    : 0;

  const civilTwilightEndMs = computeCivilTwilightEndMs(lat, lng, nowMs, { tzOffsetMin, astroSunsetMs });
  const storm = evaluateStormCutoff(params.weatherSnapshot, lat, lng, nowMs, sunsetMs ?? (nowMs + 18 * 3600000));
  const useStorm = Boolean(params.useStormCutoff);
  const stormActive = Boolean(
    useStorm && storm.eligible && storm.triggered && Number.isFinite(storm.stormMs) &&
    (sunsetMs === null || storm.stormMs < sunsetMs)
  );

  const cutoffMs = stormActive ? storm.stormMs : sunsetMs;
  const cutoffReason = stormActive ? 'storm' : (hasTopo ? 'topo_sunset' : 'astro_sunset');
  const isPolarNight = astroStatus === 'polar-night';
  const isPolarDay = astroStatus === 'polar-day';
  const isAfterSunset = isPolarNight || (cutoffMs !== null && nowMs >= cutoffMs);

  let budgetMin = 0;
  let safeDeadlineMs = null;
  if (!isAfterSunset) {
    if (cutoffMs !== null) {
      safeDeadlineMs = cutoffMs - marginMin * 60000;
      budgetMin = Math.max(0, (safeDeadlineMs - nowMs) / 60000);
    } else if (isPolarDay) {
      safeDeadlineMs = nowMs + 720 * 60000;
      budgetMin = 720;
    }
  }

  let twilightBudgetMin = 0;
  if (!stormActive && !isAfterSunset && Number.isFinite(civilTwilightEndMs) && civilTwilightEndMs > nowMs) {
    twilightBudgetMin = Math.max(budgetMin, (civilTwilightEndMs - nowMs) / 60000);
  }

  return {
    nowMs,
    astroStatus,
    hasTopo,
    astroSunsetMs,
    topoSunsetMs,
    sunsetMs,
    eveningLossMin,
    civilTwilightEndMs,
    cutoffMs,
    safeDeadlineMs,
    cutoffReason,
    marginMin,
    budgetMin,
    twilightBudgetMin,
    isAfterSunset,
    stormActive,
    storm
  };
}

export function estimateRecentPaceFactor(points, opts = {}) {
  const list = Array.isArray(points) ? points : [];
  const valid = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || typeof p !== 'object') continue;
    const lat = parseStrictFiniteNum(p.lat);
    const lng = parseStrictFiniteNum(p.lng !== undefined ? p.lng : p.lon);
    const t = parseStrictFiniteNum(p.t !== undefined ? p.t : p.ts);
    if (lat === null || lng === null || t === null) continue;
    const alt = parseStrictFiniteNum(p.alt !== undefined ? p.alt : p.eleM);
    valid.push({ lat, lng, t, alt });
  }
  if (valid.length < 2) {
    return { factor: 1.0, isAuto: false, source: 'fallback', sampleCount: 0, distM: 0, durationMin: 0 };
  }
  valid.sort((a, b) => a.t - b.t);
  const nowMs = parseStrictFiniteNum(opts.nowMs) ?? valid[valid.length - 1].t;
  const windowMs = Number(opts.windowMs) > 0 ? Number(opts.windowMs) : 30 * 60000;
  const minT = nowMs - windowMs;

  let segments = 0;
  let totalDistM = 0;
  let totalSec = 0;
  let weightedRatio = 0;

  for (let i = 1; i < valid.length; i++) {
    const a = valid[i - 1];
    const b = valid[i];
    if (b.t < minT || a.t > nowMs + 60000) continue;
    const dtSec = (b.t - a.t) / 1000;
    if (dtSec < 4 || dtSec > 600) continue;
    const dM = haversineApproxM(a.lat, a.lng, b.lat, b.lng);
    if (!Number.isFinite(dM) || dM < 8) continue;
    const speedKmh = (dM / dtSec) * 3.6;
    if (speedKmh < 0.6 || speedKmh > 14) continue;
    const grade = (a.alt !== null && b.alt !== null && dM >= 15)
      ? Math.max(-0.45, Math.min(0.45, (b.alt - a.alt) / dM))
      : 0;
    const neutralKmh = toblerSpeedKmh(grade, 1.0);
    const ratio = speedKmh / Math.max(0.4, neutralKmh);
    segments++;
    totalDistM += dM;
    totalSec += dtSec;
    weightedRatio += ratio * dtSec;
  }

  const durationMin = +(totalSec / 60).toFixed(1);
  if (segments >= 3 && totalDistM >= 150 && totalSec >= 180) {
    const raw = weightedRatio / totalSec;
    const clamped = Math.max(RETURN_ZONE_PACE_MIN, Math.min(RETURN_ZONE_PACE_MAX, raw));
    return {
      factor: +clamped.toFixed(3),
      isAuto: true,
      source: 'gps',
      sampleCount: segments,
      distM: Math.round(totalDistM),
      durationMin
    };
  }
  return {
    factor: 1.0,
    isAuto: false,
    source: 'fallback',
    sampleCount: segments,
    distM: Math.round(totalDistM),
    durationMin
  };
}

export function resolveReturnPace(paceMode, recentTrack, opts = {}) {
  const mode = RETURN_ZONE_PACE_MODES.includes(paceMode) ? paceMode : 'auto';
  if (mode !== 'auto') {
    const found = ROUTE_PLAN_PACES.find((p) => p.id === mode);
    const factor = found ? found.factor : 1.0;
    const label = mode === 'easy' ? 'Lagano' : (mode === 'fast' ? 'Brzo' : 'Normalno');
    return { mode, factor, isAuto: false, source: 'manual', label, sampleCount: 0, distM: 0, durationMin: 0 };
  }
  const est = estimateRecentPaceFactor(recentTrack, opts);
  return {
    mode: 'auto',
    ...est,
    label: est.isAuto ? ('Auto ' + est.factor.toFixed(2).replace(/0$/, '') + '×') : 'Normalno'
  };
}

export function computeDecisionMetrics(params = {}) {
  const isAfterSunset = Boolean(params.isAfterSunset);
  const cutoffMs = parseStrictFiniteNum(params.cutoffMs);
  const nowMs = parseStrictFiniteNum(params.nowMs);
  const marginMin = Math.max(0, parseStrictFiniteNum(params.marginMin) ?? 30);
  const retRaw = parseStrictFiniteNum(params.returnMinFromUser);
  const returnMin = retRaw !== null ? Math.max(0, retRaw) : 0;

  let budgetMin = parseStrictFiniteNum(params.budgetMin);
  if (budgetMin === null) {
    budgetMin = (cutoffMs !== null && nowMs !== null)
      ? ((cutoffMs - nowMs) / 60000 - marginMin)
      : 0;
  }
  const safeBudgetMin = isAfterSunset ? 0 : Math.max(0, budgetMin);
  const decisionMin = isAfterSunset ? 0 : (budgetMin - returnMin);

  let status = 'safe';
  if (isAfterSunset) status = 'after_sunset';
  else if (decisionMin <= 0) status = 'risk';
  else if (decisionMin < 30) status = 'warn';

  return {
    status,
    decisionMin,
    budgetMin: safeBudgetMin,
    returnMin
  };
}
