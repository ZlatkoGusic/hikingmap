// ViaPeak — Pure Offline Location Name Picker (Level 1: geo.js only, 0 DOM/window/fetch)
import { haversineApproxM } from './geo.js';

export const OFFLINE_LOCATION_FALLBACK = 'Tačka na karti';
export const OFFLINE_LOCATION_FALLBACK_EN = 'Map point';

const NAME_KEYS = ['name:bs', 'name:hr', 'name:sr-Latn', 'name:latin', 'name'];
const NAME_KEYS_EN = ['name:en', 'name:latin', 'int_name', 'name'];

const POI_KINDS = new Set([
  'peak', 'mountain_peak', 'volcano', 'mountain_pass', 'pass', 'saddle',
  'spring', 'drinking_water', 'water_well', 'alpine_hut', 'wilderness_hut',
  'shelter', 'camp_site', 'campsite', 'viewpoint', 'guidepost', 'poi'
]);

const HAMLET_LOCALITY_KINDS = new Set([
  'neighbourhood', 'neighborhood', 'suburb', 'hamlet',
  'locality', 'isolated_dwelling', 'quarter'
]);

const MICRO_PLACE_KINDS = new Set([
  'neighbourhood', 'neighborhood', 'suburb', 'hamlet', 'village',
  'locality', 'isolated_dwelling', 'quarter'
]);

const MACRO_PLACE_KINDS = new Set(['town', 'city']);

const WATER_KINDS = new Set([
  'waterway', 'water', 'river', 'stream', 'lake', 'reservoir', 'pond', 'canal'
]);

const IGNORED_LAYER_RE = /(?:contour|seg-dist|hike-ov-|hike-rad-|^rz-|country|state|province|region|continent|ocean|sea|admin|building|road|rail|trail|track|park|landcover|landuse)/i;
const IGNORED_KIND_SET = new Set([
  'country', 'state', 'province', 'region', 'continent', 'ocean', 'sea', 'admin',
  'boundary', 'road', 'highway', 'building', 'contour'
]);

const JUNK_WORDS = new Set(['undefined', 'null', 'nan', 'none', 'unknown', 'unnamed', 'bb', 'b.b.', 'b. b.']);
const PURE_NUM_OR_ELE_RE = /^[+\-\u2212]?\d[\d\s.,]*\s*(?:m|km|ft|\u00b0|%)?$/i;
const HOUSE_NUM_RE = /^\d{1,5}[a-z]?(?:[\s/-]+\d{1,4}[a-z]?)?$/i;
const ROAD_CODE_RE = /^[A-Za-z]{1,2}[\s-]?\d{1,4}(?:[.\-/]\d{1,3})?[a-z]?$/;
const HAS_LETTER_RE = /\p{L}/u;

function cleanText(raw) {
  if (raw == null) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

export function extractLocalizedPlaceName(props, fallbackName = '', lang = 'bs') {
  const keys = lang === 'en' ? NAME_KEYS_EN : NAME_KEYS;
  if (props && typeof props === 'object') {
    for (let i = 0; i < keys.length; i++) {
      const val = cleanText(props[keys[i]]);
      if (val && !isJunkLocationName(val)) return val;
    }
  }
  const fb = cleanText(fallbackName);
  return fb && !isJunkLocationName(fb) ? fb : '';
}

export function isJunkLocationName(raw) {
  const s = cleanText(raw);
  if (s.length < 2) return true;
  const low = s.toLowerCase();
  if (JUNK_WORDS.has(low)) return true;
  if (!HAS_LETTER_RE.test(s)) return true;
  if (PURE_NUM_OR_ELE_RE.test(s)) return true;
  if (HOUSE_NUM_RE.test(s)) return true;
  if (ROAD_CODE_RE.test(s)) return true;
  return false;
}

function hasIgnoredPropKind(c) {
  const explicit = cleanText(c.kind).toLowerCase();
  if (explicit && IGNORED_KIND_SET.has(explicit)) return true;
  const p = c.props && typeof c.props === 'object' ? c.props : null;
  if (!p) return false;
  for (const key of ['class', 'subclass', 'place', 'type']) {
    const val = cleanText(p[key]).toLowerCase();
    if (val && IGNORED_KIND_SET.has(val)) return true;
  }
  return false;
}

function inferKind(c) {
  const explicit = cleanText(c.kind).toLowerCase();
  if (explicit && explicit !== 'place') return explicit;
  const p = c.props && typeof c.props === 'object' ? c.props : null;
  const sub = p ? cleanText(p.subclass).toLowerCase() : '';
  const plc = p ? cleanText(p.place).toLowerCase() : '';
  const cls = p ? cleanText(p.class).toLowerCase() : '';
  const typ = p ? cleanText(p.type).toLowerCase() : '';
  for (const v of [sub, plc, cls, typ]) {
    if (v && (POI_KINDS.has(v) || MICRO_PLACE_KINDS.has(v) || MACRO_PLACE_KINDS.has(v) || WATER_KINDS.has(v))) return v;
  }
  if (cls) return cls;
  if (plc) return plc;
  const sl = cleanText(c.sourceLayer).toLowerCase();
  if (sl === 'mountain_peak') return 'peak';
  if (sl === 'poi') return 'poi';
  if (sl === 'waterway') return 'waterway';
  if (sl === 'water_name' || sl === 'water') return 'water';
  if (sl === 'place') return 'locality';
  const lid = cleanText(c.layerId).toLowerCase();
  if (lid.startsWith('at-peak')) return 'peak';
  if (lid.startsWith('at-poi')) return 'poi';
  if (lid.startsWith('at-place-')) return lid.slice('at-place-'.length).split('-')[0];
  if (lid.startsWith('at-waterway')) return 'waterway';
  if (lid.startsWith('at-water')) return 'water';
  if (lid.startsWith('at-mountain-ranges')) return 'mountain_range';
  return '';
}

function isMarkerCandidate(c, kind) {
  return c.source === 'marker' || kind === 'marker';
}

function isPoiCandidate(c, kind) {
  if (POI_KINDS.has(kind)) return true;
  const sl = cleanText(c.sourceLayer).toLowerCase();
  const lid = cleanText(c.layerId).toLowerCase();
  return sl === 'mountain_peak' || sl === 'poi' || lid.startsWith('at-peak') || lid.startsWith('at-poi');
}

function maxDistMForKind(c, kind) {
  if (isMarkerCandidate(c, kind)) return 80;
  if (isPoiCandidate(c, kind)) return 600;
  if (HAMLET_LOCALITY_KINDS.has(kind)) return 1200;
  if (kind === 'village' || WATER_KINDS.has(kind)) return 2500;
  if (kind === 'town') return 4000;
  if (kind === 'city' || kind === 'mountain_range') return 6000;
  return 2500;
}

function resolveCandidateDistM(c, hasTap, tapLat, tapLng) {
  if (c.distM !== null && c.distM !== undefined && c.distM !== '' && Number.isFinite(Number(c.distM))) {
    return Math.max(0, Number(c.distM));
  }
  if (hasTap && c.coords) {
    const cLng = Array.isArray(c.coords) ? Number(c.coords[0]) : Number(c.coords.lng !== undefined ? c.coords.lng : c.coords.lon);
    const cLat = Array.isArray(c.coords) ? Number(c.coords[1]) : Number(c.coords.lat);
    if (Number.isFinite(cLat) && Number.isFinite(cLng)) {
      return haversineApproxM(tapLat, tapLng, cLat, cLng);
    }
  }
  return null;
}

function resolveTier2Penalty(c, kind) {
  const lt = cleanText(c.layerType).toLowerCase();
  const gt = cleanText(c.geomType).toLowerCase();
  let geomPen = 0;
  if (gt === 'polygon' || gt === 'multipolygon' || lt === 'fill') geomPen = 95;
  else if (gt === 'linestring' || gt === 'multilinestring') geomPen = lt === 'symbol' ? 10 : 40;
  else if (gt === 'point' || gt === 'multipoint' || lt === 'symbol') geomPen = 0;

  let kindPen = null;
  if (MICRO_PLACE_KINDS.has(kind)) kindPen = 0;
  else if (MACRO_PLACE_KINDS.has(kind)) kindPen = 12;
  else if (WATER_KINDS.has(kind)) kindPen = 22;
  else if (kind === 'mountain_range') kindPen = 40;
  else {
    const lid = cleanText(c.layerId).toLowerCase();
    if (lid === 'vec-places') kindPen = 6;
  }
  return kindPen === null ? null : geomPen + kindPen;
}

export function pickOfflineLocationName(candidates, ctx = null) {
  const lang = ctx && ctx.lang === 'en' ? 'en' : 'bs';
  const fallback = lang === 'en' ? OFFLINE_LOCATION_FALLBACK_EN : OFFLINE_LOCATION_FALLBACK;
  if (!Array.isArray(candidates) || !candidates.length) return fallback;

  const hasTap = Boolean(ctx && ctx.tapLat !== null && ctx.tapLat !== undefined && ctx.tapLng !== null && ctx.tapLng !== undefined &&
    Number.isFinite(Number(ctx.tapLat)) && Number.isFinite(Number(ctx.tapLng)));
  const tapLat = hasTap ? Number(ctx.tapLat) : NaN;
  const tapLng = hasTap ? Number(ctx.tapLng) : NaN;
  const hasZoom = Boolean(ctx && ctx.zoom !== null && ctx.zoom !== undefined && ctx.zoom !== '' && Number.isFinite(Number(ctx.zoom)));
  const zoom = hasZoom ? Number(ctx.zoom) : null;
  const lowZoom = zoom !== null && zoom < 10;

  let bestT1 = null;
  let bestT2 = null;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c || typeof c !== 'object') continue;
    const lid = cleanText(c.layerId);
    const kind = inferKind(c);
    const isMarker = isMarkerCandidate(c, kind);
    if (!isMarker && (IGNORED_KIND_SET.has(kind) || hasIgnoredPropKind(c))) continue;
    if (!isMarker && lid && IGNORED_LAYER_RE.test(lid)) continue;

    const gt = cleanText(c.geomType).toLowerCase();
    const lt = cleanText(c.layerType).toLowerCase();
    if (!isMarker && zoom !== null && zoom < 12) {
      if (gt === 'polygon' || gt === 'multipolygon' || gt === 'linestring' || gt === 'multilinestring' || lt === 'fill') continue;
    }

    const name = extractLocalizedPlaceName(c.props, c.name, lang);
    if (!name) continue;

    const hasDistPx = c.distPx !== null && c.distPx !== undefined && c.distPx !== '' && Number.isFinite(Number(c.distPx));
    const distPx = hasDistPx ? Math.max(0, Number(c.distPx)) : null;
    const distM = resolveCandidateDistM(c, hasTap, tapLat, tapLng);
    const hasDistM = distM !== null;
    const maxDistM = maxDistMForKind(c, kind);

    if (isMarker) {
      const ok = hasDistM ? distM <= 80 : (hasDistPx ? distPx <= 36 : false);
      if (!ok) continue;
      const effPx = hasDistPx ? distPx : (distM / 80) * 36;
      const tie = 0;
      if (!bestT1 || effPx < bestT1.effPx - 1e-6 || (Math.abs(effPx - bestT1.effPx) <= 1e-6 && tie < bestT1.tie)) {
        bestT1 = { name, effPx, tie };
      }
      continue;
    }

    if (hasDistM && distM > maxDistM) continue;
    if (lowZoom && !hasDistM) continue;

    if (isPoiCandidate(c, kind)) {
      const ok = hasDistPx ? distPx <= 36 : (hasDistM ? distM <= maxDistM : true);
      if (!ok) continue;
      const effPx = hasDistPx ? distPx : (hasDistM ? (distM / maxDistM) * 36 : 0);
      const tie = kind === 'peak' || kind === 'mountain_peak' ? 1 : 2;
      if (!bestT1 || effPx < bestT1.effPx - 1e-6 || (Math.abs(effPx - bestT1.effPx) <= 1e-6 && tie < bestT1.tie)) {
        bestT1 = { name, effPx, tie };
      }
      continue;
    }

    const penalty = resolveTier2Penalty(c, kind);
    if (penalty === null) continue;
    const dPx = hasDistPx ? distPx : (hasDistM ? (distM / maxDistM) * 60 : 0);
    if (dPx > 110) continue;
    const score = dPx + penalty;
    if (!bestT2 || score < bestT2.score - 1e-6) {
      bestT2 = { name, score };
    }
  }

  if (bestT1) return bestT1.name;
  if (bestT2) return bestT2.name;
  return fallback;
}

