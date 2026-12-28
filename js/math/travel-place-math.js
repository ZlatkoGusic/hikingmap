// ViaPeak — Global Car-Only Place-Entry Math: road tiers, hierarchy parsing, hysteresis & side filter
import { haversineApproxM } from './geo.js';

const HIGHWAY_TYPES = new Set(['motorway', 'trunk', 'motorway_link', 'trunk_link']);
const IGNORE_TYPES = new Set([
  'service', 'track', 'path', 'footway', 'cycleway', 'pedestrian', 'bridleway', 'steps'
]);
const MAJOR_TYPES = new Set(['primary', 'secondary', 'primary_link', 'secondary_link']);
const LOCAL_TYPES = new Set([
  'tertiary', 'unclassified', 'residential', 'road', 'living_street', 'tertiary_link'
]);
const RANK_META = {
  5: { kind: 'DRŽAVA', kindCode: 'drzava' },
  4: { kind: 'REGIJA', kindCode: 'regija' },
  3: { kind: 'GRAD', kindCode: 'grad' },
  2: { kind: 'SELO', kindCode: 'selo' },
  1: { kind: 'NASELJE', kindCode: 'naselje' }
};
const RANK_META_EN = {
  5: { kind: 'COUNTRY', kindCode: 'drzava' },
  4: { kind: 'REGION', kindCode: 'regija' },
  3: { kind: 'CITY', kindCode: 'grad' },
  2: { kind: 'VILLAGE', kindCode: 'selo' },
  1: { kind: 'AREA', kindCode: 'naselje' }
};
const MAX_RECENT = 8;
const KEY_COOLDOWN_MS = 600000;
const SUBURB_COOLDOWN_MS = 60000;
const SUBURB_MIN_DIST_M = 1000;

function cleanName(v) {
  if (typeof v !== 'string') return '';
  let s = v.trim();
  if (!s) return '';
  if (s.includes(' / ')) s = s.split(' / ')[0].trim();
  return s.replace(/\s*\((?:FBiH|RS|BD)\)\s*$/i, '').trim();
}

export function normTravelPlaceName(s) {
  return String(s || '')
    .trim()
    .replace(/^(?:grad|općina|opština|opstina|opcina|city of|municipality of|stadt|commune de|comune di)\s+/i, '')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function sameName(a, b) {
  const na = normTravelPlaceName(a);
  const nb = normTravelPlaceName(b);
  return Boolean(na && nb && na === nb);
}

// Strict Car-only polling gate: active Car nav, on-route snap, acc <= 45m, speed >= 2.8 m/s
export function shouldPollTravelPlace(opts) {
  if (!opts || opts.enabled === false || opts.online !== true || opts.inFlight) return false;
  if (opts.navActive !== true || opts.navProfile !== 'car' || opts.onRoute !== true) return false;
  const accM = Number(opts.accuracyM);
  if (!Number.isFinite(accM) || accM <= 0 || accM > 45) return false;
  const spdMps = Number(opts.speedMps);
  if (!Number.isFinite(spdMps) || spdMps < 2.8) return false;
  if (!opts.initialized) return true;
  const nowMs = Number(opts.nowMs) || 0;
  const lastPollMs = Number(opts.lastPollMs) || 0;
  if (lastPollMs > 0 && (nowMs - lastPollMs) < 12000) return false;
  const movedM = Number(opts.movedM);
  return Number.isFinite(movedM) && movedM >= 350;
}

// Global OSM road tiering from Nominatim jsonv2 (category || class), type & vehicle speed
export function classifyTravelRoad(osmCategory, osmType, speedMps) {
  const cat = String(osmCategory || '').toLowerCase().trim();
  const type = String(osmType || '').toLowerCase().trim();
  const spd = Number.isFinite(Number(speedMps)) ? Number(speedMps) : 0;
  if (cat === 'highway' && IGNORE_TYPES.has(type)) return 'ignore';
  if ((cat === 'highway' && HIGHWAY_TYPES.has(type)) || spd >= 23.6) return 'highway';
  if (cat === 'highway' && MAJOR_TYPES.has(type)) return 'major';
  if (cat === 'highway' && LOCAL_TYPES.has(type)) return spd >= 18.06 ? 'major' : 'local';
  if (cat !== 'highway' && spd >= 16.7) return 'major';
  return 'local';
}

function buildLevelEntry(rank, primary, higherNames, lang = 'bs') {
  const meta = (lang === 'en' ? RANK_META_EN : RANK_META)[rank];
  if (!meta || !primary) return null;
  const subParts = [];
  for (let i = 0; i < higherNames.length; i++) {
    const h = higherNames[i];
    if (!h || sameName(primary, h) || subParts.some((p) => sameName(p, h))) continue;
    subParts.push(h);
    if (subParts.length >= 2) break;
  }
  const parentKey = subParts[0] ? normTravelPlaceName(subParts[0]) : '';
  return {
    rank,
    primary,
    kind: meta.kind,
    kindCode: meta.kindCode,
    secondary: subParts.join(' · '),
    key: meta.kindCode + ':' + normTravelPlaceName(primary) + '|' + parentKey
  };
}

// Parses Nominatim zoom=17 jsonv2 or Photon fallback into road-filtered 5→1 hierarchy
export function parseTravelPlace(raw, opts = null) {
  if (!raw || typeof raw !== 'object') return null;
  const o = opts || {};
  const source = o.source || (raw.address ? 'nominatim' : 'photon');
  const speedMps = Number.isFinite(Number(o.speedMps)) ? Number(o.speedMps) : 0;
  let roadTier = 'local';
  let minAllowedRank = 1;
  let country = '', region = '', city = '', village = '', suburb = '';

  if (source === 'nominatim') {
    roadTier = classifyTravelRoad(raw.category || raw.class || '', raw.type || '', speedMps);
    if (roadTier === 'ignore') return null;
    minAllowedRank = roadTier === 'highway' ? 3 : (roadTier === 'major' ? 2 : 1);
    const a = raw.address;
    if (!a || typeof a !== 'object') return null;
    country = cleanName(a.country);
    city = cleanName(a.city) || cleanName(a.town) || cleanName(a.municipality);
    const countyRaw = cleanName(a.county);
    const countyOk = countyRaw && (!city || !sameName(countyRaw, city)) ? countyRaw : '';
    region = countyOk || cleanName(a.state_district) || cleanName(a.state) || cleanName(a.region);
    if (region && city && sameName(region, city)) {
      const alt = cleanName(a.state_district) || cleanName(a.region) || cleanName(a.state);
      region = alt && !sameName(alt, city) ? alt : '';
    }
    village = cleanName(a.village);
    suburb = cleanName(a.suburb) || cleanName(a.city_district);
  } else {
    roadTier = 'photon';
    minAllowedRank = 3;
    const p = raw.properties && typeof raw.properties === 'object' ? raw.properties : raw;
    country = cleanName(p.country);
    city = cleanName(p.city) || cleanName(p.town);
    const countyRaw = cleanName(p.county);
    const countyOk = countyRaw && (!city || !sameName(countyRaw, city)) ? countyRaw : '';
    region = countyOk || cleanName(p.state);
    if (region && city && sameName(region, city)) region = '';
  }

  const lang = o.lang === 'en' ? 'en' : 'bs';
  const levels = {};
  const rawByRank = {
    5: buildLevelEntry(5, country, [], lang),
    4: buildLevelEntry(4, region, [country], lang),
    3: buildLevelEntry(3, city, [region, country], lang),
    2: buildLevelEntry(2, village, [city, region], lang),
    1: buildLevelEntry(1, suburb, [city, region], lang)
  };
  let best = null;
  for (let r = 5; r >= minAllowedRank; r--) {
    if (rawByRank[r]) { levels[r] = rawByRank[r]; best = rawByRank[r]; }
  }
  if (!best) return null;
  return {
    source, roadTier, minAllowedRank, levels,
    rank: best.rank, primary: best.primary, kind: best.kind, kindCode: best.kindCode,
    secondary: best.secondary, key: best.key
  };
}

// Pure transition evaluator: silent init, rank 5→1 priority, 2-poll village confirm, 8-key 10m cooldown
export function evaluateTravelPlaceChange(state, parsed, nowMs, distFromLastSuburbM = Infinity) {
  const prev = state && typeof state === 'object'
    ? {
        initialized: Boolean(state.initialized),
        levels: state.levels && typeof state.levels === 'object' ? { ...state.levels } : {},
        pendingKey: String(state.pendingKey || ''),
        recent: Array.isArray(state.recent) ? state.recent.slice(-MAX_RECENT) : [],
        lastSuburbMs: Number(state.lastSuburbMs) || 0
      }
    : { initialized: false, levels: {}, pendingKey: '', recent: [], lastSuburbMs: 0 };
  if (!parsed || !parsed.levels || typeof parsed.levels !== 'object') {
    return { show: false, place: null, state: prev, reason: 'empty' };
  }
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  const minRank = Math.max(1, Math.min(5, Number(parsed.minAllowedRank) || 1));

  if (!prev.initialized) {
    const initLevels = { ...prev.levels };
    for (let r = 5; r >= minRank; r--) if (parsed.levels[r]) initLevels[r] = parsed.levels[r];
    return { show: false, place: null, state: { ...prev, initialized: true, levels: initLevels, pendingKey: '' }, reason: 'init' };
  }

  let changed = null;
  for (let r = 5; r >= minRank; r--) {
    const cur = parsed.levels[r];
    if (!cur || !cur.key) continue;
    const old = prev.levels[r];
    if (!old || old.key !== cur.key) { changed = cur; break; }
  }
  if (!changed) return { show: false, place: null, state: { ...prev, pendingKey: '' }, reason: 'unchanged' };

  if (prev.recent.some((e) => e && e.key === changed.key && (now - e.atMs) < KEY_COOLDOWN_MS)) {
    const nextLevels = { ...prev.levels };
    for (let k = changed.rank; k >= minRank; k--) if (parsed.levels[k]) nextLevels[k] = parsed.levels[k];
    return { show: false, place: null, state: { ...prev, levels: nextLevels, pendingKey: '' }, reason: 'cooldown' };
  }
  if (changed.rank <= 2 && prev.pendingKey !== changed.key) {
    return { show: false, place: null, state: { ...prev, pendingKey: changed.key }, reason: 'pending' };
  }
  if (changed.rank === 1 && prev.lastSuburbMs > 0) {
    const distOk = !Number.isFinite(Number(distFromLastSuburbM)) || Number(distFromLastSuburbM) >= SUBURB_MIN_DIST_M;
    if ((now - prev.lastSuburbMs) < SUBURB_COOLDOWN_MS || !distOk) {
      return { show: false, place: null, state: { ...prev, levels: { ...prev.levels, 1: changed }, pendingKey: '' }, reason: 'suburb-throttle' };
    }
  }

  const nextLevels = { ...prev.levels };
  for (let k = changed.rank; k >= 1; k--) if (parsed.levels[k]) nextLevels[k] = parsed.levels[k];
  const nextRecent = prev.recent.filter((e) => e && e.key !== changed.key);
  nextRecent.push({ key: changed.key, atMs: now });
  return {
    show: true,
    place: changed,
    state: {
      initialized: true,
      levels: nextLevels,
      pendingKey: '',
      recent: nextRecent.slice(-MAX_RECENT),
      lastSuburbMs: changed.rank === 1 ? now : prev.lastSuburbMs
    },
    reason: 'show'
  };
}

function forwardBearingDeg(a, b) {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Filters hillside/distant villages (|Δh| > 70m or dist > 550m) & resolves screen side (left|right|center)
export function computePlaceSideAndFilter({ carPos, courseDeg, placePos, carElevM, placeElevM, rank } = {}) {
  const rankNum = Number(rank) || 0;
  const hasCar = carPos && Number.isFinite(Number(carPos.lat)) && Number.isFinite(Number(carPos.lng));
  const hasPlace = placePos && Number.isFinite(Number(placePos.lat)) && Number.isFinite(Number(placePos.lng));
  if (!hasCar || !hasPlace) return { reject: false, reason: '', side: 'center', distM: null, relDeg: null };

  const cPt = { lat: Number(carPos.lat), lng: Number(carPos.lng) };
  const pPt = { lat: Number(placePos.lat), lng: Number(placePos.lng) };
  const distM = haversineApproxM(cPt.lat, cPt.lng, pPt.lat, pPt.lng);

  if (rankNum <= 2) {
    const cEl = carElevM != null ? Number(carElevM) : NaN;
    const pEl = placeElevM != null ? Number(placeElevM) : NaN;
    if (Number.isFinite(cEl) && Number.isFinite(pEl) && Math.abs(pEl - cEl) > 70) {
      return { reject: true, reason: 'elev', side: 'center', distM, relDeg: null };
    }
    if (distM > 550) return { reject: true, reason: 'dist', side: 'center', distM, relDeg: null };
  }

  const crs = courseDeg != null ? Number(courseDeg) : NaN;
  if (rankNum >= 3 || !Number.isFinite(crs) || distM < 120) {
    return { reject: false, reason: '', side: 'center', distM, relDeg: null };
  }
  const relDeg = ((((forwardBearingDeg(cPt, pPt) - crs) % 360) + 540) % 360) - 180;
  const absRel = Math.abs(relDeg);
  const side = (absRel <= 22 || absRel >= 158) ? 'center' : (relDeg < 0 ? 'left' : 'right');
  return { reject: false, reason: '', side, distM, relDeg };
}
