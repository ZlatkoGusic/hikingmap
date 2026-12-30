// ViaPeak — Pure Tactical Field Marker Model, Telemetry & GeoJSON (0 window, 0 DOM, <= 280 lines)
import { haversineApproxM, normAngle360 } from './geo.js';
import {
  MARKER_PROXIMITY_M,
  normalizeMarkerCategory,
  getMarkerCategoryLabel,
  normalizeMarkerColor,
  getMarkerColor,
  normalizeMarkerTags
} from './marker-presets.js';

const CARD_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function isValidMarkerCoords(lat, lon) {
  if (lat === null || lat === undefined || lat === '' || lon === null || lon === undefined || lon === '') return false;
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
  if (rawSrc === 'dem' || rawSrc === 'gps' || rawSrc === 'manual' || rawSrc === 'gpx') return rawSrc;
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
  const rawLat = raw.lat;
  const rawLon = raw.lon !== undefined ? raw.lon : raw.lng;
  if (!isValidMarkerCoords(rawLat, rawLon)) return null;
  const lat = Number(rawLat);
  const lon = Number(rawLon);

  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : 0;
  const cat = normalizeMarkerCategory(raw.cat || raw.category || raw.type || raw.sym);
  const color = normalizeMarkerColor(raw.color, cat);
  const ele = normalizeEle(raw.ele !== undefined ? raw.ele : raw.alt);
  const eleSource = normalizeEleSource(raw.eleSource, ele);
  const createdAt = normalizeTimestamp(raw.createdAt !== undefined ? raw.createdAt : raw.t, nowMs);
  const updatedAt = normalizeTimestamp(raw.updatedAt, createdAt);
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName || getMarkerCategoryLabel(cat, opts.lang || 'bs');
  const note = typeof raw.note === 'string' ? raw.note.trim() : (typeof raw.desc === 'string' ? raw.desc.trim() : '');
  const tags = normalizeMarkerTags(raw.tags);
  const idRaw = raw.id != null ? String(raw.id).trim() : '';
  const id = idRaw || ('mk_' + createdAt + '_' + Math.abs(Math.round(lat * 1e5)) + '_' + Math.abs(Math.round(lon * 1e5)));

  const out = {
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
    tags,
    note,
    createdAt,
    t: createdAt,
    updatedAt
  };
  if (typeof raw.ownerUserId === 'string' && raw.ownerUserId.trim()) out.ownerUserId = raw.ownerUserId.trim();
  if (raw.syncOrigin === 'cloud' || raw.syncOrigin === 'local') out.syncOrigin = raw.syncOrigin;
  return out;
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

// Clean default name without appending elevation (deduplicates with #2, #3 only when needed)
export function generateMarkerAutoName(catId, _eleM, existingMarkers = [], excludeId = null, lang = 'bs') {
  const baseLabel = getMarkerCategoryLabel(catId, lang);
  const list = Array.isArray(existingMarkers) ? existingMarkers : [];
  const used = new Set();
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m || (excludeId && m.id === excludeId)) continue;
    if (typeof m.name === 'string' && m.name.trim()) used.add(m.name.trim().toLowerCase());
  }
  if (!used.has(baseLabel.toLowerCase())) return baseLabel;
  for (let n = 2; n < 9999; n++) {
    const cand = baseLabel + ' #' + n;
    if (!used.has(cand.toLowerCase())) return cand;
  }
  return baseLabel + ' #2';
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
  const rawMLat = marker ? marker.lat : null;
  const rawMLon = marker ? (marker.lon !== undefined ? marker.lon : marker.lng) : null;
  const rawRLat = refPt ? refPt.lat : null;
  const rawRLon = refPt ? (refPt.lon !== undefined ? refPt.lon : refPt.lng) : null;
  const mEle = normalizeEle(marker && (marker.ele !== undefined ? marker.ele : marker.alt));
  const rEle = normalizeEle(refEleM !== null && refEleM !== undefined ? refEleM : (refPt && (refPt.ele !== undefined ? refPt.ele : refPt.alt)));

  const hasCoords = isValidMarkerCoords(rawMLat, rawMLon) && isValidMarkerCoords(rawRLat, rawRLon);
  const mLat = hasCoords ? Number(rawMLat) : 0;
  const mLon = hasCoords ? Number(rawMLon) : 0;
  const rLat = hasCoords ? Number(rawRLat) : 0;
  const rLon = hasCoords ? Number(rawRLon) : 0;
  const distM = hasCoords ? haversineApproxM(rLat, rLon, mLat, mLon) : null;
  const bearingDeg = hasCoords ? (Math.round(sphericalBearingDeg(rLat, rLon, mLat, mLon)) % 360) : null;
  const bearingText = bearingDeg !== null ? String(bearingDeg).padStart(3, '0') + '°' : '—';
  const backBearingDeg = bearingDeg !== null ? ((bearingDeg + 180) % 360) : null;
  const backBearingText = backBearingDeg !== null ? String(backBearingDeg).padStart(3, '0') + '°' : '—';
  const cardinal = bearingDeg !== null ? CARD_8[Math.round(bearingDeg / 45) % 8] : '';
  const deltaEleM = (mEle !== null && rEle !== null) ? (mEle - rEle) : null;
  const deltaEleText = deltaEleM === null ? null : ((deltaEleM > 0 ? '+' : deltaEleM < 0 ? '−' : '') + Math.abs(deltaEleM) + ' m');

  return {
    distM,
    distText: distM !== null ? formatMarkerDist(distM) : '—',
    bearingDeg,
    bearingText,
    backBearingDeg,
    backBearingText,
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
    if (sortBy === 'name') return String(a.m.name || '').localeCompare(String(b.m.name || ''), opts.lang === 'en' ? 'en' : 'bs');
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
    const rawLon = m.lon !== undefined ? m.lon : m.lng;
    if (!isValidMarkerCoords(m.lat, rawLon)) continue;
    const lat = Number(m.lat);
    const lon = Number(rawLon);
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
        name: m.name || getMarkerCategoryLabel(cat, opts.lang || 'bs'),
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
