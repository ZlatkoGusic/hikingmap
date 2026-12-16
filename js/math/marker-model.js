// ViaPeak — Pure Tactical Field Marker Model, Telemetry, GeoJSON & GPX 1.1 Round-Trip (0 window, 0 DOM)
import { haversineApproxM, normAngle360 } from './geo.js';

export const MARKER_PROXIMITY_M = 15;

const CARD_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const MARKER_COLORS = [
  { id: 'amber', label: 'Jantar', labelEn: 'Amber', day: '#d96b1f', sat: '#f09b42', night: '#e0a458' },
  { id: 'blue', label: 'Plava', labelEn: 'Blue', day: '#1f70b8', sat: '#4ea3f0', night: '#5ba8e8' },
  { id: 'green', label: 'Zelena', labelEn: 'Green', day: '#267a4b', sat: '#47b876', night: '#4fb87a' },
  { id: 'red', label: 'Crvena', labelEn: 'Red', day: '#c83a32', sat: '#eb5e55', night: '#e26259' },
  { id: 'violet', label: 'Ljubičasta', labelEn: 'Violet', day: '#6f4eb8', sat: '#9d7ef0', night: '#9e82e6' },
  { id: 'slate', label: 'Škriljac', labelEn: 'Slate', day: '#475563', sat: '#7c8fa1', night: '#8a9bae' }
];

export const MARKER_CATEGORIES = [
  { id: 'peak', label: 'Vrh', labelEn: 'Peak', defaultColor: 'amber', gpxSym: 'Summit', gpxType: 'viapeak:peak' },
  { id: 'water', label: 'Izvor', labelEn: 'Water', defaultColor: 'blue', gpxSym: 'Drinking Water', gpxType: 'viapeak:water' },
  { id: 'shelter', label: 'Sklonište', labelEn: 'Shelter', defaultColor: 'amber', gpxSym: 'Shelter', gpxType: 'viapeak:shelter' },
  { id: 'camp', label: 'Kamp', labelEn: 'Camp', defaultColor: 'green', gpxSym: 'Campground', gpxType: 'viapeak:camp' },
  { id: 'hazard', label: 'Opasnost', labelEn: 'Hazard', defaultColor: 'red', gpxSym: 'Danger Area', gpxType: 'viapeak:hazard' },
  { id: 'junction', label: 'Raskrsnica', labelEn: 'Junction', defaultColor: 'slate', gpxSym: 'Crossing', gpxType: 'viapeak:junction' },
  { id: 'view', label: 'Vidikovac', labelEn: 'Viewpoint', defaultColor: 'violet', gpxSym: 'Scenic Area', gpxType: 'viapeak:view' },
  { id: 'pin', label: 'Tačka', labelEn: 'Point', defaultColor: 'amber', gpxSym: 'Flag, Amber', gpxType: 'viapeak:pin' }
];

const CAT_BY_ID = Object.fromEntries(MARKER_CATEGORIES.map(c => [c.id, c]));
const COLOR_BY_ID = Object.fromEntries(MARKER_COLORS.map(c => [c.id, c]));

const LEGACY_CAT_MAP = {
  peak: 'peak', vrh: 'peak', summit: 'peak', mountain: 'peak',
  water: 'water', voda: 'water', izvor: 'water', spring: 'water', 'drinking water': 'water',
  shelter: 'shelter', skloniste: 'shelter', 'sklonište': 'shelter', dom: 'shelter', hut: 'shelter', bed: 'shelter', cave: 'shelter',
  camp: 'camp', kamp: 'camp', campground: 'camp', tent: 'camp', sator: 'camp', 'šator': 'camp',
  hazard: 'hazard', danger: 'hazard', opasnost: 'hazard', 'danger area': 'hazard', aid: 'hazard', warning: 'hazard',
  junction: 'junction', fork: 'junction', raskrsnica: 'junction', crossing: 'junction', bridge: 'junction', parking: 'junction', bus: 'junction',
  view: 'view', vidikovac: 'view', viewpoint: 'view', 'scenic area': 'view', photo: 'view',
  pin: 'pin', tacka: 'pin', 'tačka': 'pin', other: 'pin', food: 'pin', wc: 'pin', flag: 'pin', star: 'pin'
};

export function normalizeMarkerCategory(raw) {
  if (typeof raw !== 'string') return 'pin';
  const cleaned = raw.trim().toLowerCase().replace(/^viapeak:/, '').split(':')[0].trim();
  if (CAT_BY_ID[cleaned]) return cleaned;
  return LEGACY_CAT_MAP[cleaned] || 'pin';
}

export function getMarkerCategory(catId) {
  return CAT_BY_ID[normalizeMarkerCategory(catId)] || CAT_BY_ID.pin;
}

export function normalizeMarkerColor(raw, catId = 'pin') {
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase();
    if (COLOR_BY_ID[key]) return key;
  }
  return getMarkerCategory(catId).defaultColor;
}

export function getMarkerColor(colorId, catId = 'pin') {
  return COLOR_BY_ID[normalizeMarkerColor(colorId, catId)] || COLOR_BY_ID.amber;
}

export function isValidMarkerCoords(lat, lon) {
  const la = Number(lat);
  const lo = Number(lon);
  return Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

function normalizeEle(rawEle) {
  if (rawEle === null || rawEle === undefined || rawEle === '') return null;
  const n = Number(rawEle);
  if (!Number.isFinite(n) || n < -500 || n > 9000) return null;
  return Math.round(n);
}

function normalizeEleSource(rawSrc, ele) {
  if (ele === null) return null;
  if (rawSrc === 'dem' || rawSrc === 'manual' || rawSrc === 'gpx') return rawSrc;
  return 'manual';
}

function normalizeTimestamp(rawTs, fallbackMs) {
  if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 0) return Math.round(rawTs);
  if (typeof rawTs === 'string' && rawTs.trim()) {
    const num = Number(rawTs);
    if (Number.isFinite(num) && num > 0) return Math.round(num);
    const parsed = Date.parse(rawTs);
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return Math.round(Number.isFinite(fallbackMs) ? fallbackMs : 0);
}

export function normalizeMarker(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const lat = Number(raw.lat);
  const lon = raw.lon !== undefined ? Number(raw.lon) : Number(raw.lng);
  if (!isValidMarkerCoords(lat, lon)) return null;

  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : 0;
  const cat = normalizeMarkerCategory(raw.cat || raw.category || raw.type || raw.sym);
  const color = normalizeMarkerColor(raw.color, cat);
  const ele = normalizeEle(raw.ele !== undefined ? raw.ele : raw.alt);
  const eleSource = normalizeEleSource(raw.eleSource, ele);
  const createdAt = normalizeTimestamp(raw.createdAt !== undefined ? raw.createdAt : raw.t, nowMs);
  const updatedAt = normalizeTimestamp(raw.updatedAt, createdAt);
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName || getMarkerCategory(cat).label;
  const note = typeof raw.note === 'string' ? raw.note.trim() : (typeof raw.desc === 'string' ? raw.desc.trim() : '');
  const idRaw = raw.id != null ? String(raw.id).trim() : '';
  const id = idRaw || ('mk_' + createdAt + '_' + Math.abs(Math.round(lat * 1e5)) + '_' + Math.abs(Math.round(lon * 1e5)));

  return {
    id,
    name,
    lat: +lat.toFixed(6),
    lon: +lon.toFixed(6),
    lng: +lon.toFixed(6),
    ele,
    alt: ele,
    eleSource,
    cat,
    color,
    note,
    createdAt,
    t: createdAt,
    updatedAt
  };
}

export function migrateMarkersList(rawList, opts = {}) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  const baseNow = Number.isFinite(opts.nowMs) ? opts.nowMs : 0;
  for (let i = 0; i < rawList.length; i++) {
    const m = normalizeMarker(rawList[i], { nowMs: baseNow ? baseNow + i : 0 });
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

export function generateMarkerAutoName(catId, eleM, existingMarkers = [], excludeId = null) {
  const cat = getMarkerCategory(catId);
  const list = Array.isArray(existingMarkers) ? existingMarkers : [];
  const used = new Set();
  let sameCatCount = 0;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m || (excludeId && m.id === excludeId)) continue;
    if (typeof m.name === 'string' && m.name.trim()) used.add(m.name.trim().toLowerCase());
    if (normalizeMarkerCategory(m.cat) === cat.id) sameCatCount++;
  }
  const ele = normalizeEle(eleM);
  if (ele !== null) {
    const base = cat.label + ' · ' + ele + ' m';
    if (!used.has(base.toLowerCase())) return base;
    for (let n = 2; n < 9999; n++) {
      const cand = base + ' #' + n;
      if (!used.has(cand.toLowerCase())) return cand;
    }
  }
  if (sameCatCount === 0 && !used.has(cat.label.toLowerCase())) return cat.label;
  for (let n = Math.max(2, sameCatCount + 1); n < 9999; n++) {
    const cand = cat.label + ' #' + n;
    if (!used.has(cand.toLowerCase())) return cand;
  }
  return cat.label + ' #2';
}

function sphericalBearingDeg(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const p1 = lat1 * r, p2 = lat2 * r, dl = (lon2 - lon1) * r;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return normAngle360((Math.atan2(y, x) * 180) / Math.PI);
}

function formatMarkerDist(dM) {
  if (!Number.isFinite(dM) || dM < 0) return '—';
  if (dM < 1000) return Math.round(dM) + ' m';
  return (dM >= 10000 ? (dM / 1000).toFixed(1) : (dM / 1000).toFixed(2)) + ' km';
}

export function computeMarkerTelemetry(marker, refPt, refEleM = null) {
  const mLat = Number(marker && marker.lat);
  const mLon = Number(marker && (marker.lon !== undefined ? marker.lon : marker.lng));
  const rLat = Number(refPt && refPt.lat);
  const rLon = Number(refPt && (refPt.lon !== undefined ? refPt.lon : refPt.lng));
  const mEle = normalizeEle(marker && (marker.ele !== undefined ? marker.ele : marker.alt));
  const rEle = normalizeEle(refEleM !== null && refEleM !== undefined ? refEleM : (refPt && (refPt.ele !== undefined ? refPt.ele : refPt.alt)));

  const hasCoords = isValidMarkerCoords(mLat, mLon) && isValidMarkerCoords(rLat, rLon);
  const distM = hasCoords ? haversineApproxM(rLat, rLon, mLat, mLon) : null;
  const bearingDeg = hasCoords ? (Math.round(sphericalBearingDeg(rLat, rLon, mLat, mLon)) % 360) : null;
  const bearingText = bearingDeg !== null ? String(bearingDeg).padStart(3, '0') + '°' : '—';
  const cardinal = bearingDeg !== null ? CARD_8[Math.round(bearingDeg / 45) % 8] : '';
  const deltaEleM = (mEle !== null && rEle !== null) ? (mEle - rEle) : null;
  const deltaEleText = deltaEleM === null ? null : ((deltaEleM > 0 ? '+' : deltaEleM < 0 ? '−' : '') + Math.abs(deltaEleM) + ' m');

  return {
    distM,
    distText: distM !== null ? formatMarkerDist(distM) : '—',
    bearingDeg,
    bearingText,
    cardinal,
    deltaEleM,
    deltaEleText
  };
}

export function findNearbyMarkers(lat, lon, markers = [], opts = {}) {
  if (!isValidMarkerCoords(lat, lon) || !Array.isArray(markers)) return [];
  const radiusM = Number.isFinite(opts.radiusM) ? opts.radiusM : MARKER_PROXIMITY_M;
  const excludeId = opts.excludeId || null;
  const hits = [];
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    if (!m || (excludeId && m.id === excludeId)) continue;
    const mLon = m.lon !== undefined ? m.lon : m.lng;
    if (!isValidMarkerCoords(m.lat, mLon)) continue;
    const d = haversineApproxM(Number(lat), Number(lon), Number(m.lat), Number(mLon));
    if (d <= radiusM) hits.push({ marker: m, distM: d });
  }
  hits.sort((a, b) => a.distM - b.distM);
  return hits;
}

export function filterAndSortMarkers(markers = [], opts = {}) {
  const list = Array.isArray(markers) ? markers : [];
  const catFilter = opts.cat && opts.cat !== 'all' ? normalizeMarkerCategory(opts.cat) : null;
  const sortBy = opts.sortBy || 'dist';
  const refPt = opts.refPt || null;
  const hasRef = refPt && isValidMarkerCoords(refPt.lat, refPt.lon !== undefined ? refPt.lon : refPt.lng);
  const rLon = hasRef ? Number(refPt.lon !== undefined ? refPt.lon : refPt.lng) : 0;

  const filtered = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m) continue;
    if (catFilter && normalizeMarkerCategory(m.cat) !== catFilter) continue;
    const mLon = m.lon !== undefined ? m.lon : m.lng;
    const d = hasRef && isValidMarkerCoords(m.lat, mLon)
      ? haversineApproxM(Number(refPt.lat), rLon, Number(m.lat), Number(mLon))
      : Infinity;
    filtered.push({ m, d });
  }

  filtered.sort((a, b) => {
    if (sortBy === 'recent') return (b.m.updatedAt || b.m.createdAt || 0) - (a.m.updatedAt || a.m.createdAt || 0);
    if (sortBy === 'ele') {
      const ea = a.m.ele != null ? a.m.ele : -Infinity;
      const eb = b.m.ele != null ? b.m.ele : -Infinity;
      return eb !== ea ? eb - ea : String(a.m.name || '').localeCompare(String(b.m.name || ''));
    }
    if (sortBy === 'name') return String(a.m.name || '').localeCompare(String(b.m.name || ''), 'bs');
    return a.d !== b.d ? a.d - b.d : String(a.m.name || '').localeCompare(String(b.m.name || ''));
  });
  return filtered.map(x => x.m);
}

export function markersToGeoJson(markers = [], opts = {}) {
  const list = Array.isArray(markers) ? markers : [];
  const selectedId = opts.selectedId || null;
  const relocatingId = opts.relocatingId || null;
  const snapId = opts.snapId || null;
  const theme = opts.theme === 'night' ? 'night' : (opts.theme === 'sat' ? 'sat' : 'day');
  const features = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m) continue;
    const lon = m.lon !== undefined ? Number(m.lon) : Number(m.lng);
    const lat = Number(m.lat);
    if (!isValidMarkerCoords(lat, lon)) continue;
    if (relocatingId && m.id === relocatingId) continue;
    const cat = normalizeMarkerCategory(m.cat);
    const color = normalizeMarkerColor(m.color, cat);
    const colDef = getMarkerColor(color, cat);
    const isSel = m.id === selectedId || m.id === snapId;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        id: m.id,
        name: m.name || getMarkerCategory(cat).label,
        cat,
        color,
        fill: colDef[theme],
        icon: 'vp-mk-' + cat,
        ele: m.ele != null ? m.ele : null,
        selected: isSel ? 1 : 0
      }
    });
  }
  return { type: 'FeatureCollection', features };
}

