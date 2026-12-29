// ViaPeak — Pure Place-Entry Parser & Global OSM Road Tier Classifier (0 DOM, 0 storage, 0 fetch)
const HIGHWAY_TYPES = new Set(['motorway', 'motorway_link', 'trunk_link']);
const MAJOR_TYPES = new Set(['trunk', 'primary', 'primary_link', 'secondary', 'secondary_link']);
const LOCAL_TYPES = new Set(['tertiary', 'tertiary_link', 'unclassified', 'residential', 'road', 'living_street']);
const IGNORE_TYPES = new Set(['service', 'track', 'path', 'footway', 'cycleway', 'pedestrian', 'bridleway', 'steps']);

const ADMIN_CITY_PREFIX_RE = /^(?:grad|općina|opština|opstina|opcina|city of|municipality of|gemeinde|stadtgemeinde|marktgemeinde|comune di|commune de|municipio de)\s+/i;
const NORM_PREFIX_RE = /^(?:grad|općina|opština|opstina|opcina|city of|municipality of|stadt|gemeinde|stadtgemeinde|marktgemeinde|commune de|comune di|municipio de)\s+/i;
const REGION_COUNTY_RE = /\b(?:kanton|canton|županija|zupanija|regija|region)\b/i;

const RANK_META = {
  5: { kind: 'DRŽAVA', kindCode: 'drzava' }, 4: { kind: 'REGIJA', kindCode: 'regija' },
  3: { kind: 'GRAD', kindCode: 'grad' }, 2: { kind: 'SELO', kindCode: 'selo' },
  1: { kind: 'NASELJE', kindCode: 'naselje' }
};
const RANK_META_EN = {
  5: { kind: 'COUNTRY', kindCode: 'drzava' }, 4: { kind: 'REGION', kindCode: 'regija' },
  3: { kind: 'CITY', kindCode: 'grad' }, 2: { kind: 'VILLAGE', kindCode: 'selo' },
  1: { kind: 'AREA', kindCode: 'naselje' }
};

function cleanName(v) {
  if (typeof v !== 'string') return '';
  let s = v.trim();
  if (!s) return '';
  if (s.includes(' / ')) s = s.split(' / ')[0].trim();
  return s.replace(/\s*\((?:FBiH|RS|BD)\)\s*$/i, '').trim();
}

function hasAdminCityPrefix(v) {
  return typeof v === 'string' && ADMIN_CITY_PREFIX_RE.test(v.trim());
}

export function normTravelPlaceName(s) {
  return String(s || '').trim().replace(NORM_PREFIX_RE, '').replace(/[đĐ]/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function sameName(a, b) {
  const na = normTravelPlaceName(a);
  const nb = normTravelPlaceName(b);
  return Boolean(na && nb && na === nb);
}

// Global OSM road tiering: trunk/primary/secondary stay 'major' (never promoted to highway at 70-100 km/h)
export function classifyTravelRoad(osmCategory, osmType, speedMps) {
  let cat = '', type = '', spdRaw = speedMps;
  if (osmCategory && typeof osmCategory === 'object') {
    cat = String(osmCategory.category || osmCategory.class || '').toLowerCase().trim();
    type = String(osmCategory.type || '').toLowerCase().trim();
    spdRaw = osmType;
  } else {
    cat = String(osmCategory || '').toLowerCase().trim();
    type = String(osmType || '').toLowerCase().trim();
  }
  const spd = Number.isFinite(Number(spdRaw)) ? Number(spdRaw) : 0;
  if (cat === 'highway' && IGNORE_TYPES.has(type)) return 'ignore';
  if (cat === 'highway' && HIGHWAY_TYPES.has(type)) return 'highway';
  if (cat === 'highway' && MAJOR_TYPES.has(type)) return 'major';
  if (cat === 'highway' && LOCAL_TYPES.has(type)) return spd >= 18.06 ? 'major' : 'local';
  if (cat !== 'highway' && spd >= 31.5) return 'highway';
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
    rank, primary, kind: meta.kind, kindCode: meta.kindCode,
    secondary: subParts.join(' · '),
    key: meta.kindCode + ':' + normTravelPlaceName(primary) + '|' + parentKey
  };
}

function pickRegion(fields, cityRef) {
  for (let i = 0; i < fields.length; i++) {
    const val = cleanName(fields[i]);
    if (val && (!cityRef || !sameName(val, cityRef))) return val;
  }
  return '';
}

function resolveCityCandidate(rawCity, rawTown, hasUrbanSuburb) {
  const cityAdmin = Boolean(rawCity && hasAdminCityPrefix(rawCity) && !hasUrbanSuburb);
  const townAdmin = Boolean(rawTown && hasAdminCityPrefix(rawTown) && !hasUrbanSuburb);
  if (rawCity && !cityAdmin) return { city: rawCity, isTown: false, adminContext: '', citySuppressed: false };
  if (rawTown && !townAdmin) return { city: rawTown, isTown: true, adminContext: '', citySuppressed: false };
  if (cityAdmin || townAdmin) return { city: '', isTown: false, adminContext: rawCity || rawTown, citySuppressed: true };
  return { city: '', isTown: false, adminContext: '', citySuppressed: false };
}

// Parses Nominatim jsonv2 or Photon reverse payload into road-filtered 5->1 hierarchy
export function parseTravelPlace(raw, opts = null) {
  if (!raw || typeof raw !== 'object') return null;
  const o = opts || {};
  const source = o.source || (raw.address ? 'nominatim' : 'photon');
  const speedMps = Number.isFinite(Number(o.speedMps)) ? Number(o.speedMps) : 0;
  let roadTier = 'local', minAllowedRank = 1;
  let country = '', region = '', city = '', village = '', suburb = '';
  let adminContext = '', isTown = false, hasUrbanSuburb = false, citySuppressed = false;

  if (source === 'nominatim') {
    roadTier = classifyTravelRoad(raw.category || raw.class || '', raw.type || '', speedMps);
    if (roadTier === 'ignore') return null;
    minAllowedRank = roadTier === 'highway' ? 3 : 1;
    const a = raw.address;
    if (!a || typeof a !== 'object') return null;
    country = cleanName(a.country);
    village = cleanName(a.village) || cleanName(a.hamlet) || cleanName(a.locality) || cleanName(a.isolated_dwelling);
    const strongSub = cleanName(a.suburb) || cleanName(a.city_district) || cleanName(a.borough) || cleanName(a.residential);
    const softSub = cleanName(a.quarter) || cleanName(a.neighbourhood);
    suburb = strongSub || (!village ? softSub : '');
    hasUrbanSuburb = Boolean(strongSub || (softSub && !village));
    ({ city, isTown, adminContext, citySuppressed } = resolveCityCandidate(cleanName(a.city), cleanName(a.town), hasUrbanSuburb));
    if (!adminContext) adminContext = cleanName(a.municipality) || cleanName(a.county);
    const countyRaw = cleanName(a.county);
    const countyAsRegion = countyRaw && REGION_COUNTY_RE.test(countyRaw) ? countyRaw : '';
    region = pickRegion([a.state_district, a.state, a.province, a.region, a.canton, countyAsRegion], city);
  } else {
    roadTier = classifyTravelRoad('', '', speedMps);
    minAllowedRank = roadTier === 'highway' ? 3 : 1;
    const p = raw.properties && typeof raw.properties === 'object' ? raw.properties : raw;
    country = cleanName(p.country);
    village = cleanName(p.locality);
    const distName = cleanName(p.district);
    const rawCity = cleanName(p.city), rawTown = cleanName(p.town);
    suburb = distName && (rawCity || rawTown) ? distName : '';
    if (!village && distName && !suburb) village = distName;
    hasUrbanSuburb = Boolean(suburb);
    ({ city, isTown, adminContext, citySuppressed } = resolveCityCandidate(rawCity, rawTown, hasUrbanSuburb));
    const countyRaw = cleanName(p.county);
    if (!adminContext) adminContext = countyRaw;
    const countyAsRegion = countyRaw && REGION_COUNTY_RE.test(countyRaw) ? countyRaw : '';
    region = pickRegion([p.state, countyAsRegion], city);
  }

  // Rule 2: On non-highway roads without urban suburb, village wins & city is subtitle-only (no rank 3 poisoning)
  const subtitleCity = city || adminContext;
  if (roadTier !== 'highway' && village && city && !hasUrbanSuburb) {
    city = '';
    citySuppressed = true;
  }

  const lang = o.lang === 'en' ? 'en' : 'bs';
  const levels = {};
  const rawByRank = {
    5: buildLevelEntry(5, country, [], lang),
    4: buildLevelEntry(4, region, [country], lang),
    3: buildLevelEntry(3, city, [region, country], lang),
    2: buildLevelEntry(2, village, [subtitleCity, region, country], lang),
    1: buildLevelEntry(1, suburb, [subtitleCity, region, country], lang)
  };
  let best = null;
  for (let r = 5; r >= minAllowedRank; r--) {
    if (rawByRank[r]) { levels[r] = rawByRank[r]; best = rawByRank[r]; }
  }
  if (!best) return null;
  return {
    source, roadTier, minAllowedRank, levels,
    rank: best.rank, primary: best.primary, kind: best.kind, kindCode: best.kindCode,
    secondary: best.secondary, key: best.key, isTown, hasUrbanSuburb, citySuppressed
  };
}
