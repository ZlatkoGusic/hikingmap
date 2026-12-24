// ViaPeak — Pure Offline Location Name Picker (Level 0, 0 imports, 0 DOM/window/fetch)

export const OFFLINE_LOCATION_FALLBACK = 'Tačka na karti';

const NAME_KEYS = ['name:bs', 'name:hr', 'name:sr-Latn', 'name:latin', 'name'];

const POI_KINDS = new Set([
  'peak', 'mountain_peak', 'volcano', 'mountain_pass', 'pass', 'saddle',
  'spring', 'drinking_water', 'water_well', 'alpine_hut', 'wilderness_hut',
  'shelter', 'camp_site', 'campsite', 'viewpoint', 'guidepost', 'poi'
]);

const MICRO_PLACE_KINDS = new Set([
  'neighbourhood', 'neighborhood', 'suburb', 'hamlet', 'village',
  'locality', 'isolated_dwelling', 'quarter'
]);

const MACRO_PLACE_KINDS = new Set(['town', 'city']);

const WATER_KINDS = new Set([
  'waterway', 'water', 'river', 'stream', 'lake', 'reservoir', 'pond', 'canal'
]);

const IGNORED_LAYER_RE = /(?:contour|seg-dist|hike-ov-|hike-rad-|^rz-|country|building|road|rail|trail|track|park|landcover|landuse)/i;
const IGNORED_KIND_SET = new Set(['country', 'state', 'continent', 'ocean', 'sea', 'road', 'highway', 'building', 'contour']);

const JUNK_WORDS = new Set(['undefined', 'null', 'nan', 'none', 'unknown', 'unnamed', 'bb', 'b.b.', 'b. b.']);
const PURE_NUM_OR_ELE_RE = /^[+\-\u2212]?\d[\d\s.,]*\s*(?:m|km|ft|\u00b0|%)?$/i;
const HOUSE_NUM_RE = /^\d{1,5}[a-z]?(?:[\s/-]+\d{1,4}[a-z]?)?$/i;
const ROAD_CODE_RE = /^[A-Za-z]{1,2}[\s-]?\d{1,4}(?:[.\-/]\d{1,3})?[a-z]?$/;
const HAS_LETTER_RE = /\p{L}/u;

function cleanText(raw) {
  if (raw == null) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

export function extractLocalizedPlaceName(props, fallbackName = '') {
  if (props && typeof props === 'object') {
    for (let i = 0; i < NAME_KEYS.length; i++) {
      const val = cleanText(props[NAME_KEYS[i]]);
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

function inferKind(c) {
  const explicit = cleanText(c.kind).toLowerCase();
  if (explicit) return explicit;
  const p = c.props && typeof c.props === 'object' ? c.props : null;
  const sub = p ? cleanText(p.subclass).toLowerCase() : '';
  const cls = p ? cleanText(p.class).toLowerCase() : '';
  if (sub && (POI_KINDS.has(sub) || MICRO_PLACE_KINDS.has(sub) || MACRO_PLACE_KINDS.has(sub) || WATER_KINDS.has(sub))) return sub;
  if (cls) return cls;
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

export function pickOfflineLocationName(candidates) {
  if (!Array.isArray(candidates) || !candidates.length) return OFFLINE_LOCATION_FALLBACK;

  let bestT1 = null;
  let bestT2 = null;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c || typeof c !== 'object') continue;
    const lid = cleanText(c.layerId);
    const kind = inferKind(c);
    if (IGNORED_KIND_SET.has(kind)) continue;
    if (lid && IGNORED_LAYER_RE.test(lid) && !isMarkerCandidate(c, kind)) continue;

    const name = extractLocalizedPlaceName(c.props, c.name);
    if (!name) continue;

    const hasDistPx = c.distPx !== null && c.distPx !== undefined && c.distPx !== '' && Number.isFinite(Number(c.distPx));
    const distPx = hasDistPx ? Math.max(0, Number(c.distPx)) : null;
    const hasDistM = c.distM !== null && c.distM !== undefined && c.distM !== '' && Number.isFinite(Number(c.distM));
    const distM = hasDistM ? Math.max(0, Number(c.distM)) : null;

    if (isMarkerCandidate(c, kind)) {
      const ok = hasDistM ? distM <= 80 : (hasDistPx ? distPx <= 36 : false);
      if (!ok) continue;
      const effPx = hasDistPx ? distPx : (distM / 80) * 36;
      const tie = 0;
      if (!bestT1 || effPx < bestT1.effPx - 1e-6 || (Math.abs(effPx - bestT1.effPx) <= 1e-6 && tie < bestT1.tie)) {
        bestT1 = { name, effPx, tie };
      }
      continue;
    }

    if (isPoiCandidate(c, kind)) {
      const ok = hasDistPx ? distPx <= 36 : (hasDistM ? distM <= 80 : true);
      if (!ok) continue;
      const effPx = hasDistPx ? distPx : (hasDistM ? (distM / 80) * 36 : 0);
      const tie = kind === 'peak' || kind === 'mountain_peak' ? 1 : 2;
      if (!bestT1 || effPx < bestT1.effPx - 1e-6 || (Math.abs(effPx - bestT1.effPx) <= 1e-6 && tie < bestT1.tie)) {
        bestT1 = { name, effPx, tie };
      }
      continue;
    }

    const penalty = resolveTier2Penalty(c, kind);
    if (penalty === null) continue;
    const dPx = hasDistPx ? distPx : 0;
    if (dPx > 110) continue;
    const score = dPx + penalty;
    if (!bestT2 || score < bestT2.score - 1e-6) {
      bestT2 = { name, score };
    }
  }

  if (bestT1) return bestT1.name;
  if (bestT2) return bestT2.name;
  return OFFLINE_LOCATION_FALLBACK;
}
