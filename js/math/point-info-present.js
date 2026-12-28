// ViaPeak — Pure Point-Info Presentation Math (Level 3: pure browser-free ESM, <= 220 lines)
// Strict Null-Island/GPS/Elev guards, exact -6 deg civil twilight, deterministic sun visibility,
// terrain shadow vs open horizon copy, smart slope/relief/temp-diff classification.

import { haversineApproxM, normAngle360 } from './geo.js';
import { calcSunPosition } from './compass.js';
import { formatTimeHm, formatDurationHm } from './solar-horizon.js';
import { tempDeltaC, formatSlopeDegPct } from './dem-terrain.js';
import { mt } from './tools-i18n.js';

export const CIVIL_TWILIGHT_ALT_DEG = -6;
export const POINT_INFO_SOLAR_SVG = Object.freeze({ width: 220, height: 34, padX: 6, baseY: 29, topY: 5 });

const COMPASS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const VALID_COMPASS = new Set(COMPASS_8);

export function parseStrictFiniteNum(val) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function parseValidElevM(val) {
  const n = parseStrictFiniteNum(val);
  return (n !== null && n >= -500 && n <= 9000) ? n : null;
}

export function isValidPointCoords(pt) {
  if (!pt || typeof pt !== 'object') return false;
  const lat = parseStrictFiniteNum(pt.lat);
  const lng = parseStrictFiniteNum(pt.lng !== undefined ? pt.lng : pt.lon);
  return lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function isValidGpsFix(fix) {
  if (!isValidPointCoords(fix)) return false;
  const lat = Number(fix.lat);
  const lng = Number(fix.lng !== undefined ? fix.lng : fix.lon);
  return !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6);
}

function sphericalBearingDeg(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const p1 = lat1 * r, p2 = lat2 * r, dl = (lng2 - lng1) * r;
  return normAngle360((Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * 180) / Math.PI);
}

function formatHeaderDist(distM) {
  if (distM < 1000) return Math.round(distM) + ' m';
  return (distM >= 10000 ? (distM / 1000).toFixed(1) : (distM / 1000).toFixed(2)) + ' km';
}

function resolveDayStartMs(dateMs, tzOffsetMin) {
  if (tzOffsetMin !== null) {
    const shift = tzOffsetMin * 60000;
    const d = new Date(dateMs + shift);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - shift;
  }
  const d = new Date(dateMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

function refineDownwardCrossing(t0, t1, evalMargin) {
  let lo = t0, hi = t1;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) * 0.5;
    if (evalMargin(mid) >= 0) lo = mid; else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export function computeCivilTwilightEndMs(lat, lng, dateInput, opts = {}) {
  const la = parseStrictFiniteNum(lat);
  const lo = parseStrictFiniteNum(lng);
  const baseMs = dateInput instanceof Date ? parseStrictFiniteNum(dateInput.getTime()) : parseStrictFiniteNum(dateInput);
  if (la === null || lo === null || la < -90 || la > 90 || lo < -180 || lo > 180 || baseMs === null) return null;

  const tzOffsetMin = parseStrictFiniteNum(opts.tzOffsetMin);
  const evalMargin = (ms) => calcSunPosition(la, lo, new Date(ms)).alt - CIVIL_TWILIGHT_ALT_DEG;
  const sunsetMs = parseStrictFiniteNum(opts.astroSunsetMs);

  if (sunsetMs !== null) {
    let prevT = sunsetMs, prevM = evalMargin(prevT);
    if (prevM < 0) return sunsetMs;
    let minM = prevM;
    for (let i = 1; i <= 150; i++) {
      const t = sunsetMs + i * 120000, m = evalMargin(t);
      if (prevM >= 0 && m < 0) return refineDownwardCrossing(prevT, t, evalMargin);
      if (m > minM + 0.25) return null;
      if (m < minM) minM = m;
      prevT = t; prevM = m;
    }
    return null;
  }

  const dayStart = resolveDayStartMs(baseMs, tzOffsetMin);
  let prevT = dayStart, prevM = evalMargin(prevT), lastCross = null;
  for (let i = 1; i <= 390; i++) {
    const t = dayStart + i * 240000, m = evalMargin(t);
    if (prevM >= 0 && m < 0) lastCross = refineDownwardCrossing(prevT, t, evalMargin);
    prevT = t; prevM = m;
  }
  return lastCross;
}

export function buildPointInfoHeader(targetPt, targetElevM, userFix, userElevM, loading = false, lang = 'bs') {
  const tEle = parseValidElevM(targetElevM), uEle = parseValidElevM(userElevM);
  const heroText = loading ? '…' : (tEle !== null ? Math.round(tEle) + ' m' : '—');
  if (!isValidGpsFix(userFix) || !isValidPointCoords(targetPt)) {
    return { heroText, subText: mt('b.waitGps', lang), hasGps: false, distM: null, deltaElevM: null, bearingDeg: null, compass: null };
  }
  const uLat = Number(userFix.lat), uLng = Number(userFix.lng !== undefined ? userFix.lng : userFix.lon);
  const tLat = Number(targetPt.lat), tLng = Number(targetPt.lng !== undefined ? targetPt.lng : targetPt.lon);
  const distM = haversineApproxM(uLat, uLng, tLat, tLng);
  const bearingDeg = Math.round(sphericalBearingDeg(uLat, uLng, tLat, tLng)) % 360;
  const compass = COMPASS_8[Math.round(bearingDeg / 45) % 8];
  const deltaElevM = (tEle !== null && uEle !== null) ? Math.round(tEle - uEle) : null;
  const parts = [formatHeaderDist(distM)];
  if (deltaElevM !== null) parts.push((deltaElevM >= 0 ? '+' : '-') + Math.abs(deltaElevM) + ' m');
  parts.push(bearingDeg + '° ' + compass);
  return { heroText, subText: parts.join(' · '), hasGps: true, distM, deltaElevM, bearingDeg, compass };
}

export function classifyPointInfoSlope(slope, lang = 'bs') {
  const deg = parseStrictFiniteNum(slope && slope.slopeDeg);
  if (deg === null || deg < 0) {
    return { value: '—', sub: mt('m.noDem', lang), level: 'unknown', slopeDeg: null, slopePct: null, aspectCompass: null };
  }
  const pctRaw = parseStrictFiniteNum(slope && slope.slopePct);
  const slopePct = pctRaw !== null ? pctRaw : Math.tan((deg * Math.PI) / 180) * 100;
  const rawDir = slope && typeof slope.aspectCompass === 'string' ? slope.aspectCompass.trim().toUpperCase() : '';
  const dir = VALID_COMPASS.has(rawDir) ? rawDir : null;
  const value = formatSlopeDegPct(deg, slopePct);
  if (deg < 3) return { value, sub: mt('p.slopeFlat', lang), level: 'flat', slopeDeg: deg, slopePct, aspectCompass: null };
  if (deg < 15) return { value, sub: dir ? (mt('p.slopeGentle', lang) + ' · ' + dir) : mt('p.slopeGentle', lang), level: 'gentle', slopeDeg: deg, slopePct, aspectCompass: dir };
  if (deg < 30) return { value, sub: dir ? (mt('p.slopeMod', lang) + ' · ' + dir) : mt('p.slopeMod', lang), level: 'moderate', slopeDeg: deg, slopePct, aspectCompass: dir };
  return { value, sub: dir ? (mt('p.slopeSteep', lang) + ' · ' + dir) : mt('p.slopeSteep', lang), level: 'steep', slopeDeg: deg, slopePct, aspectCompass: dir };
}

export function classifyPointInfoRelief(tpi, slope = null, lang = 'bs') {
  if (!tpi || typeof tpi !== 'object' || typeof tpi.id !== 'string') return { id: 'unknown', value: '—', sub: mt('m.noDem', lang) };
  const deg = parseStrictFiniteNum(slope && slope.slopeDeg);
  if (tpi.id === 'ridge') return { id: 'ridge', value: mt('p.ridgeVal', lang), sub: mt('p.ridgeSub', lang) };
  if (tpi.id === 'valley') return { id: 'valley', value: mt('p.valleyVal', lang), sub: mt('p.valleySub', lang) };
  if (tpi.id === 'flat' || tpi.id === 'plateau' || (tpi.id === 'slope' && deg !== null && deg < 3)) {
    return { id: 'flat', value: mt('p.flatVal', lang), sub: mt('p.flatSub', lang) };
  }
  if (tpi.id === 'slope') return { id: 'slope', value: mt('p.slopeVal', lang), sub: mt('p.slopeSub', lang) };
  return { id: 'unknown', value: '—', sub: mt('m.noDem', lang) };
}

export function computePointInfoTempDiff(targetElevM, userElevM, hasGpsFix, lang = 'bs') {
  if (!hasGpsFix) return { value: '—', sub: mt('b.waitGps', lang), deltaTempC: null, state: 'no-gps' };
  const tEle = parseValidElevM(targetElevM), uEle = parseValidElevM(userElevM);
  if (tEle === null || uEle === null) return { value: '—', sub: mt('p.noElev', lang), deltaTempC: null, state: 'no-elev' };
  const dt = tempDeltaC(tEle - uEle);
  if (!Number.isFinite(dt)) return { value: '—', sub: mt('p.noElev', lang), deltaTempC: null, state: 'no-elev' };
  if (Math.abs(dt) < 0.3) return { value: '~0 °C', sub: mt('p.tempSame', lang), deltaTempC: dt, state: 'same' };
  if (dt <= -0.3) return { value: '−' + Math.abs(dt).toFixed(1) + ' °C', sub: mt('p.tempDelta', lang), deltaTempC: dt, state: 'cooler' };
  return { value: '+' + Math.abs(dt).toFixed(1) + ' °C', sub: mt('p.tempDelta', lang), deltaTempC: dt, state: 'warmer' };
}

export function buildPointInfoSolarPresentation(solar, coords, opts = {}) {
  if (!solar || typeof solar !== 'object') return null;
  const lang = opts.lang || 'bs';
  const tzArg = parseStrictFiniteNum(opts.tzOffsetMin);
  const nowMs = parseStrictFiniteNum(opts.nowMs) ?? parseStrictFiniteNum(solar.nowMs);
  const hasCoords = isValidPointCoords(coords);
  const lat = hasCoords ? Number(coords.lat) : null;
  const lng = hasCoords ? Number(coords.lng !== undefined ? coords.lng : coords.lon) : null;

  const hasTopo = Boolean(solar.hasTopo);
  const astroRise = parseStrictFiniteNum(solar.astroSunriseMs), astroSet = parseStrictFiniteNum(solar.astroSunsetMs);
  const topoRise = parseStrictFiniteNum(solar.topoSunriseMs), topoSet = parseStrictFiniteNum(solar.topoSunsetMs);
  const useTopoTimes = hasTopo && topoRise !== null && topoSet !== null;
  const sunriseMs = useTopoTimes ? topoRise : astroRise;
  const sunsetMs = useTopoTimes ? topoSet : astroSet;
  const sunriseText = sunriseMs !== null ? formatTimeHm(sunriseMs, tzArg) : '—';
  const sunsetText = sunsetMs !== null ? formatTimeHm(sunsetMs, tzArg) : '—';
  const durMin = hasTopo ? parseStrictFiniteNum(solar.directSunMin) : parseStrictFiniteNum(solar.astroDaylightMin);
  const durationText = durMin !== null ? formatDurationHm(durMin) : '—';

  const twiMs = (hasCoords && nowMs !== null) ? computeCivilTwilightEndMs(lat, lng, nowMs, { tzOffsetMin: tzArg, astroSunsetMs: astroSet }) : null;
  const twilightText = twiMs !== null ? formatTimeHm(twiMs, tzArg) : null;
  const mrakPart = twilightText ? mt('p.dark', lang, { time: twilightText }) : null;
  const shadowLossMin = hasTopo ? Math.max(0, Math.round(parseStrictFiniteNum(solar.shadowLossMin) || 0)) : 0;
  const metaText = hasTopo
    ? ((shadowLossMin >= 1 ? mt('p.shadowLoss', lang, { min: shadowLossMin }) : mt('p.openHorizon', lang)) + (mrakPart ? (' · ' + mrakPart) : ''))
    : (mrakPart || '—');

  let sunVisible = false, progress = null, cx = null, cy = null, inShade = false;
  if (nowMs !== null && astroRise !== null && astroSet !== null && astroSet > astroRise && nowMs >= astroRise && nowMs <= astroSet) {
    const nowAlt = hasCoords ? calcSunPosition(lat, lng, new Date(nowMs)).alt : parseStrictFiniteNum(solar.nowSunAlt);
    if (nowAlt !== null && nowAlt >= -0.833) {
      const { width, padX, baseY, topY } = POINT_INFO_SOLAR_SVG;
      const maxAlt = Math.max(30, Math.min(90, Math.ceil(((parseStrictFiniteNum(solar.maxSunAltDeg) || 45)) / 10) * 10 + 10));
      progress = Math.max(0, Math.min(1, (nowMs - astroRise) / (astroSet - astroRise)));
      cx = +(padX + progress * (width - 2 * padX)).toFixed(1);
      cy = +(baseY - (Math.max(0, Math.min(maxAlt, nowAlt)) / maxAlt) * (baseY - topY)).toFixed(1);
      sunVisible = Number.isFinite(progress) && Number.isFinite(cx) && Number.isFinite(cy);
      inShade = hasTopo && (nowMs === parseStrictFiniteNum(solar.nowMs) ? !solar.isSunUpTopo : (topoRise !== null && topoSet !== null && (nowMs < topoRise || nowMs > topoSet)));
    }
  }
  return { hasTopo, sunriseText, sunsetText, durationText, twilightText, civilTwilightEndMs: twiMs, shadowLossMin, metaText, sunVisible, progress, cx, cy, inShade };
}
