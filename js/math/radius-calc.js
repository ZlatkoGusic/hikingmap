// ViaPeak — Alat #4: Pure Geodesic Radius, Spherical Cap & DEM Envelope Math (v156)
// Pure ESM math module: zero globals, zero DOM, zero top-level await, zero NaN/Infinity on edge cases.

import { destinationPoint } from './geo.js';
import { formatAreaM2, formatMeasureDist } from './measure-calc.js';
import { mt } from './tools-i18n.js';

const EARTH_R_M = 6371008.8;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const CARDINAL_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const RADIUS_MIN_M = 50;
export const RADIUS_MAX_M = 50000;
export const RADIUS_STEPS_M = [50, 100, 250, 500, 1000, 2000, 3000, 5000, 10000, 15000, 25000, 50000];
export const RADIUS_PRESETS_M = [500, 1000, 2000, 5000, 10000];

const finNum = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

function validCenter(center) {
  if (!center) return null;
  const lat = finNum(center.lat);
  const lng = finNum(center.lng);
  if (lat == null || lng == null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function clampRadiusM(radiusM) {
  const n = finNum(radiusM);
  if (n == null) return 1000;
  if (n < RADIUS_MIN_M) return RADIUS_MIN_M;
  if (n > RADIUS_MAX_M) return RADIUS_MAX_M;
  return n;
}

export function stepRadiusM(currentM, dir) {
  const cur = clampRadiusM(currentM);
  const d = Number(dir) || 0;
  if (d > 0) {
    for (let i = 0; i < RADIUS_STEPS_M.length; i++) {
      if (RADIUS_STEPS_M[i] > cur + 1e-6) return RADIUS_STEPS_M[i];
    }
    return RADIUS_MAX_M;
  }
  if (d < 0) {
    for (let i = RADIUS_STEPS_M.length - 1; i >= 0; i--) {
      if (RADIUS_STEPS_M[i] < cur - 1e-6) return RADIUS_STEPS_M[i];
    }
    return RADIUS_MIN_M;
  }
  return cur;
}

/**
 * Exact spherical geodesic circle ring of `steps` segments (default 72) around `{ lat, lng }`.
 * Returns a closed array of `[lng, lat]` coordinates (length = `steps + 1`, ring[0] === ring[steps]).
 */
export function buildGeodesicCircleRing(center, radiusM, steps = 72) {
  const c = validCenter(center);
  if (!c) return [];
  const r = clampRadiusM(radiusM);
  const n = Math.max(12, Math.min(256, Math.round(Number(steps) || 72)));
  const ring = [];
  for (let i = 0; i < n; i++) {
    const azDeg = (i * 360) / n;
    const pt = destinationPoint(c.lat, c.lng, r, azDeg);
    ring.push([pt.lng, pt.lat]);
  }
  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

/**
 * Computes tight geodesic bounding box `[[minLng, minLat], [maxLng, maxLat]]` for a circle.
 */
export function computeGeodesicBounds(center, radiusM) {
  const ring = buildGeodesicCircleRing(center, radiusM, 72);
  if (!ring.length) return null;
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const lng = ring[i][0], lat = ring[i][1];
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [[minLng, minLat], [maxLng, maxLat]];
}

/**
 * Exact spherical-cap area, circumference and diameter.
 * Uses 4*pi*R^2*sin^2(r / 2R) = 2*pi*R^2*(1 - cos(r/R)) for full precision at small radii.
 */
export function computeRadiusMetrics(radiusM) {
  const r = clampRadiusM(radiusM);
  const theta = r / EARTH_R_M;
  const sinHalf = Math.sin(theta / 2);
  const areaM2 = 4 * Math.PI * EARTH_R_M * EARTH_R_M * sinHalf * sinHalf;
  const circumferenceM = 2 * Math.PI * EARTH_R_M * Math.sin(theta);
  const diameterM = 2 * r;
  return {
    radiusM: r,
    areaM2,
    circumferenceM,
    diameterM,
    radiusText: formatMeasureDist(r),
    areaText: formatAreaM2(areaM2),
    circumferenceText: formatMeasureDist(circumferenceM),
    diameterText: formatMeasureDist(diameterM)
  };
}

/**
 * Deterministic 64-point equal-density Vogel/Fibonacci disk + rim sampling grid:
 * index 0: center (1) + indices 1..47: golden-angle Vogel interior (47) + indices 48..63: rim every 22.5 deg (16).
 */
export function buildRadiusSamplePoints(center, radiusM) {
  const c = validCenter(center);
  if (!c) return [];
  const r = clampRadiusM(radiusM);
  const pts = [{ lat: c.lat, lng: c.lng, distM: 0, azDeg: 0 }];
  for (let k = 0; k < 47; k++) {
    const distM = r * Math.sqrt((k + 0.5) / 55);
    const azDeg = ((((k * GOLDEN_ANGLE_RAD * 180) / Math.PI) % 360) + 360) % 360;
    const p = destinationPoint(c.lat, c.lng, distM, azDeg);
    pts.push({ lat: p.lat, lng: p.lng, distM, azDeg });
  }
  for (let i = 0; i < 16; i++) {
    const azDeg = i * 22.5;
    const p = destinationPoint(c.lat, c.lng, r, azDeg);
    pts.push({ lat: p.lat, lng: p.lng, distM: r, azDeg });
  }
  return pts;
}

function azToCardinal8(azDeg) {
  const a = ((((Number(azDeg) || 0) % 360) + 360) % 360);
  return CARDINAL_8[Math.round(a / 45) % 8];
}

/**
 * Summarizes offline DEM elevations across radial sample points.
 * Returns null if no valid elevation sample exists (zero NaN/Infinity).
 */
export function analyzeRadiusTerrain(samples) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  let validCount = 0;
  let minElevM = Infinity;
  let maxElevM = -Infinity;
  let centerElevM = null;
  let highest = null;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const e = finNum(s && s.elevM);
    if (e == null) continue;
    const distM = finNum(s.distM);
    const safeDist = distM != null && distM >= 0 ? distM : 0;
    const azDeg = finNum(s.azDeg) || 0;
    const lat = finNum(s.lat);
    const lng = finNum(s.lng);
    if (i === 0 || safeDist === 0) {
      if (centerElevM == null) centerElevM = e;
    }
    validCount++;
    if (e < minElevM) minElevM = e;
    if (e > maxElevM || (e === maxElevM && highest && safeDist < highest.distM)) {
      maxElevM = e;
      highest = {
        lat: lat != null ? lat : 0,
        lng: lng != null ? lng : 0,
        elevM: e,
        distM: safeDist,
        azDeg: ((((azDeg % 360) + 360) % 360)),
        cardinal: azToCardinal8(azDeg)
      };
    }
  }

  if (validCount === 0 || !highest) return null;
  const reliefSpanM = Math.max(0, maxElevM - minElevM);
  const deltaToMaxM = centerElevM != null ? (maxElevM - centerElevM) : null;

  return {
    centerElevM,
    minElevM,
    maxElevM,
    reliefSpanM,
    deltaToMaxM,
    highestPoint: highest,
    validCount
  };
}

/**
 * Formats a clean clipboard summary for the Radius instrument.
 */
export function formatRadiusCopyText(center, metrics, terrain, markersInCount, lang = 'bs') {
  const c = validCenter(center);
  if (!c || !metrics) return '';
  const mCount = Math.max(0, Math.round(Number(markersInCount) || 0));
  const lines = [
    mt('r.copyCalcHdr', lang, { r: metrics.radiusText, d: metrics.diameterText, c: metrics.circumferenceText, a: metrics.areaText }),
    mt('r.copyCalcCtr', lang, { lat: c.lat.toFixed(5), lon: c.lng.toFixed(5), n: mCount })
  ];
  if (terrain && terrain.highestPoint) {
    const hp = terrain.highestPoint;
    const peakWhere = hp.distM < 40
      ? mt('r.copyCalcCenter', lang)
      : (hp.cardinal + ' · ' + formatMeasureDist(hp.distM));
    const validN = Math.max(0, Math.round(Number(terrain.validCount) || 0));
    lines.push(mt('r.copyCalcDem', lang, {
      min: Math.round(terrain.minElevM),
      max: Math.round(terrain.maxElevM),
      span: Math.round(terrain.reliefSpanM),
      elev: Math.round(hp.elevM),
      where: peakWhere,
      n: validN
    }));
  }
  return lines.join('\n');
}

const COMPASS_CARDINALS = Object.freeze({
  0: { label: 'N 0°', shortLabel: 'N' },
  90: { label: 'E 90°', shortLabel: 'E' },
  180: { label: 'S 180°', shortLabel: 'S' },
  270: { label: 'W 270°', shortLabel: 'W' }
});

/**
 * Generates geodesic compass ring ticks (every 15 deg: 24 LineStrings) and perimeter labels
 * (every 30 deg: 12 Points — 4 cardinals N 0°/E 90°/S 180°/W 270° + 8 intermediate degrees).
 * Pure spherical math using destinationPoint, zero DOM, zero NaN/Infinity.
 */
export function buildRadiusCompassFeatures(center, radiusM) {
  const c = validCenter(center);
  if (!c) return { type: 'FeatureCollection', features: [] };
  const r = clampRadiusM(radiusM);
  const features = [];

  for (let deg = 0; deg < 360; deg += 15) {
    const isCard = deg % 90 === 0;
    const isMajor = !isCard && deg % 30 === 0;
    const tier = isCard ? 'cardinal' : (isMajor ? 'major' : 'minor');
    const insetFrac = isCard ? 0.08 : (isMajor ? 0.06 : 0.035);
    const outer = destinationPoint(c.lat, c.lng, r, deg);
    const inner = destinationPoint(c.lat, c.lng, r * (1 - insetFrac), deg);
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [[inner.lng, inner.lat], [outer.lng, outer.lat]]
      },
      properties: { kind: 'tick', tier, deg }
    });
  }

  for (let deg = 0; deg < 360; deg += 30) {
    const card = COMPASS_CARDINALS[deg] || null;
    const tier = card ? 'cardinal' : 'major';
    const pos = destinationPoint(c.lat, c.lng, r * 1.065, deg);
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [pos.lng, pos.lat]
      },
      properties: {
        kind: 'label',
        tier,
        deg,
        label: card ? card.label : (deg + '°'),
        shortLabel: card ? card.shortLabel : (deg + '°')
      }
    });
  }

  return { type: 'FeatureCollection', features };
}

