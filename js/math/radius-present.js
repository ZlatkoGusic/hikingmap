// ViaPeak — Alat #4: Pure Radius Presentation, Marker Zone & Spotlight GeoJSON Math
// Pure ESM math module: zero window/DOM/storage/fetch/top-level await, zero NaN/Infinity.
import { haversineApproxM } from './geo.js';
import { formatAreaM2, formatMeasureDist } from './measure-calc.js';
import { clampRadiusM, computeRadiusMetrics } from './radius-calc.js';

const MINUS = '\u2212';
const CARDINAL_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const WORLD_OUTER_RING = Object.freeze([[-179.9, -85], [179.9, -85], [179.9, 85], [-179.9, 85], [-179.9, -85]]);

export const RADIUS_SPOTLIGHT_OPACITY = Object.freeze({ day: 0.07, sat: 0.07, night: 0.16 });

function finNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normCoords(pt) {
  if (!pt || typeof pt !== 'object') return null;
  const lat = finNum(pt.lat);
  const lon = finNum(pt.lon !== undefined ? pt.lon : pt.lng);
  if (lat == null || lon == null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6) return null;
  return { lat, lon };
}

function normAzDeg(az) {
  const n = finNum(az);
  return n == null ? 0 : (((n % 360) + 360) % 360);
}

function azToCard8(azDeg) {
  return CARDINAL_8[Math.round(normAzDeg(azDeg) / 45) % 8];
}

export function formatRadiusHalfLabel(radiusM) {
  const half = clampRadiusM(radiusM) * 0.5;
  return half < 1000 ? (Math.round(half) + ' m') : ((half / 1000).toFixed(1) + ' km');
}

export function formatRadiusOriginLabel(originMode) {
  return originMode === 'gps' ? 'Moj GPS' : 'Tačka na mapi';
}

export function formatRadiusMarkerCount(count) {
  const c = Math.max(0, Math.round(finNum(count) || 0));
  return (c % 10 === 1 && c % 100 !== 11) ? (c + ' marker') : (c + ' markera');
}

export function countMarkersInRadius(center, radiusM, markers) {
  const empty = { count: 0, nearestDistM: null, nearestName: null, inside: [] };
  const c = normCoords(center);
  if (!c || !Array.isArray(markers) || markers.length === 0) return empty;
  const r = clampRadiusM(radiusM);
  const inside = [];
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    const mc = normCoords(m);
    if (!mc) continue;
    const d = haversineApproxM(c.lat, c.lon, mc.lat, mc.lon);
    if (!Number.isFinite(d) || d > r) continue;
    const name = typeof m.name === 'string' && m.name.trim() ? m.name.trim() : '';
    inside.push({ lat: mc.lat, lon: mc.lon, name, distM: d });
  }
  if (inside.length === 0) return empty;
  inside.sort((a, b) => a.distM - b.distM);
  return { count: inside.length, nearestDistM: inside[0].distM, nearestName: inside[0].name || null, inside };
}

function formatPeakDisplayName(rawName) {
  const s = typeof rawName === 'string' ? rawName.trim() : '';
  if (!s) return 'Najviša';
  return s.length > 16 ? (s.slice(0, 15).trimEnd() + '…') : s;
}

export function formatRadiusPeakLine(highestPoint) {
  if (!highestPoint || typeof highestPoint !== 'object') return 'Najviša tačka · Bez DEM-a';
  const elev = finNum(highestPoint.elevM);
  if (elev == null || !normCoords(highestPoint)) return 'Najviša tačka · Bez DEM-a';
  const az = normAzDeg(highestPoint.azDeg);
  const azStr = String(Math.round(az) % 360).padStart(3, '0') + '° ' + (highestPoint.cardinal || azToCard8(az));
  const distStr = formatMeasureDist(Math.max(0, finNum(highestPoint.distM) || 0));
  return '▲ ' + formatPeakDisplayName(highestPoint.name) + ' · ' + Math.round(elev) + ' m · ' + azStr + ' · ' + distStr;
}

function ringSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += (ring[i][0] * ring[i + 1][1]) - (ring[i + 1][0] * ring[i][1]);
  return sum * 0.5;
}

export function buildSpotlightPolygon(ringCoords) {
  if (!Array.isArray(ringCoords) || ringCoords.length < 4) return null;
  const clean = [];
  for (let i = 0; i < ringCoords.length; i++) {
    const p = ringCoords[i];
    if (!Array.isArray(p) || p.length < 2) return null;
    const lng = finNum(p[0]), lat = finNum(p[1]);
    if (lng == null || lat == null || lat < -85.05 || lat > 85.05 || lng < -180 || lng > 180) return null;
    clean.push([lng, lat]);
  }
  const first = clean[0], last = clean[clean.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-9 || Math.abs(first[1] - last[1]) > 1e-9) clean.push([first[0], first[1]]);
  if (clean.length < 4) return null;
  const hole = ringSignedArea(clean) > 0 ? clean.slice().reverse() : clean;
  return {
    type: 'Feature',
    properties: { kind: 'spotlight' },
    geometry: { type: 'Polygon', coordinates: [WORLD_OUTER_RING.map((c) => [c[0], c[1]]), hole] }
  };
}

export function buildRadiusPresentation(snap) {
  const safeSnap = snap || {};
  const radiusM = clampRadiusM(safeSnap.radiusM);
  const metrics = safeSnap.metrics && Number.isFinite(safeSnap.metrics.radiusM)
    ? safeSnap.metrics
    : computeRadiusMetrics(radiusM);
  const originLabel = formatRadiusOriginLabel(safeSnap.originMode);
  const isLoading = safeSnap.demStatus === 'loading';
  const t = safeSnap.terrain;
  const hasDem = Boolean(t && t.validCount > 0 && finNum(t.minElevM) != null && finNum(t.maxElevM) != null);
  const centerElev = hasDem ? finNum(t.centerElevM) : null;
  const hasCenterElev = centerElev != null;
  const minM = hasDem ? Math.round(t.minElevM) : null;
  const maxM = hasDem ? Math.round(t.maxElevM) : null;
  const ctrM = hasCenterElev ? Math.round(centerElev) : null;
  const areaText = metrics.areaText || formatAreaM2(metrics.areaM2);
  const circumText = metrics.circumferenceText || formatMeasureDist(metrics.circumferenceM);

  const glanceHero = 'R ' + metrics.radiusText + ' · ' + areaText;
  const glanceSub = hasDem
    ? ('Centar ' + (hasCenterElev ? ctrM + ' m' : '—') + ' · Raspon ' + minM + '–' + maxM + ' m')
    : (originLabel + ' · ' + (isLoading ? 'Učitavam reljef…' : 'Bez DEM-a'));
  const deepHero = 'Radijus ' + metrics.radiusText;
  const deepSub = hasCenterElev
    ? ('Centar ' + ctrM + ' m · ' + originLabel)
    : (hasDem ? originLabel : (originLabel + ' · ' + (isLoading ? 'Učitavam reljef…' : 'Bez DEM-a')));
  const areaBox = { label: 'POVRŠINA', value: areaText, sub: 'Obim ' + circumText };

  let reliefBox;
  if (hasDem) {
    const up = hasCenterElev ? Math.max(0, Math.round(t.maxElevM - centerElev)) : null;
    const dn = hasCenterElev ? Math.max(0, Math.round(centerElev - t.minElevM)) : null;
    reliefBox = {
      label: 'RELJEF',
      value: minM + ' – ' + maxM + ' m',
      sub: hasCenterElev ? ('+' + up + ' / ' + MINUS + dn + ' m') : ('Δ ' + Math.round(t.reliefSpanM || 0) + ' m')
    };
  } else {
    reliefBox = { label: 'RELJEF', value: '—', sub: isLoading ? 'Učitavam…' : 'Bez DEM-a' };
  }

  const mInfo = safeSnap.markersInfo || null;
  const mCount = mInfo ? Math.max(0, Math.round(finNum(mInfo.count) || 0)) : Math.max(0, Math.round(finNum(safeSnap.markersInCount) || 0));
  const nearestDist = mInfo ? finNum(mInfo.nearestDistM) : null;
  const zoneBox = {
    label: 'U ZONI',
    value: formatRadiusMarkerCount(mCount),
    sub: mCount > 0 ? (nearestDist != null ? ('Najbliži ' + formatMeasureDist(nearestDist)) : 'Sačuvani markeri') : 'Prazna zona'
  };

  const hp = t && (t.highestPoint || t.peak) ? (t.highestPoint || t.peak) : null;
  const validPeak = Boolean(hp && finNum(hp.elevM) != null && normCoords(hp));
  const peakText = validPeak
    ? formatRadiusPeakLine(hp)
    : (isLoading ? 'Najviša tačka · Učitavam…' : 'Najviša tačka · Bez DEM-a');

  return {
    radiusM: metrics.radiusM, radiusText: metrics.radiusText,
    halfRingLabel: formatRadiusHalfLabel(metrics.radiusM), originLabel, hasDem,
    glanceHero, glanceSub, deepHero, deepSub, areaBox, reliefBox, zoneBox,
    peakClickable: validPeak, peakText, peakMapLabel: validPeak ? (Math.round(hp.elevM) + ' m') : ''
  };
}

export function formatRadiusSummaryCopyText(snap) {
  const c = normCoords(snap && snap.center);
  if (!c) return '';
  const p = buildRadiusPresentation(snap);
  const lines = [
    'ViaPeak ' + p.deepHero + ' · ' + p.areaBox.value + ' · ' + p.areaBox.sub,
    'Centar: ' + c.lat.toFixed(5) + '°, ' + c.lon.toFixed(5) + '° (' + p.originLabel + ') · ' + p.zoneBox.value
  ];
  if (p.hasDem) lines.push('Reljef: ' + p.reliefBox.value + ' (' + p.reliefBox.sub + ') · ' + p.peakText);
  else if (p.peakClickable) lines.push(p.peakText);
  return lines.join('\n');
}
