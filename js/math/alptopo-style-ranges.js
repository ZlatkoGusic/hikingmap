// ViaPeak — Global curved atlas mountain range curves (Chaikin smoothing) & MapLibre style layers

import { MOUNTAIN_RANGES_TIER1 } from './alptopo-ranges-world.js';
import { MOUNTAIN_RANGES_TIER2_EUROPE } from './alptopo-ranges-europe.js';
import { MOUNTAIN_RANGES_TIER2_GLOBAL } from './alptopo-ranges-global.js';

export const ALPTOPO_MOUNTAIN_RANGES_SOURCE_ID = 'alptopo-mountain-ranges';
export const ALPTOPO_MOUNTAIN_RANGES_T1_SOURCE_ID = 'alptopo-mountain-ranges-t1';
export const ALPTOPO_MOUNTAIN_RANGES_T2_SOURCE_ID = 'alptopo-mountain-ranges-t2';

// MapLibre v6 GeoJSONSource anti-duplication config:
// buffer: 512 (= 8192 tile units = 1.0 full tile on every side) guarantees zero geojson-vt
// line clipping whenever every polyline's Mercator bbox span < 1.0 tile at maxzoom.
// Because unclipped lines produce the exact same Py() midpoint across adjacent tiles,
// MapLibre's lp(p) ([0, 8192)) accepts the label in exactly ONE tile globally.
export const ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG = Object.freeze({
  t1: Object.freeze({
    id: ALPTOPO_MOUNTAIN_RANGES_T1_SOURCE_ID,
    maxzoom: 2,
    buffer: 512,
    tolerance: 0
  }),
  t2: Object.freeze({
    id: ALPTOPO_MOUNTAIN_RANGES_T2_SOURCE_ID,
    maxzoom: 5,
    buffer: 512,
    tolerance: 0
  })
});

export const ALPTOPO_MOUNTAIN_RANGE_LAYER_IDS = Object.freeze([
  'at-mountain-ranges-t1',
  'at-mountain-ranges-t2'
]);

/**
 * Chaikin corner-cutting curve smoothing (pure math, preserves endpoints, stays inside convex hull).
 * Each iteration replaces interior segments with 25% / 75% points for graceful atlas curvature.
 */
export function smoothChaikinLine(coords, iterations = 2) {
  if (!Array.isArray(coords) || coords.length < 3 || iterations <= 0) {
    return Array.isArray(coords) ? coords.map((p) => [p[0], p[1]]) : [];
  }
  let pts = coords.map((p) => [p[0], p[1]]);
  const iters = Math.min(4, Math.max(0, Math.floor(iterations)));
  for (let it = 0; it < iters; it++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      next.push([
        0.75 * a[0] + 0.25 * b[0],
        0.75 * a[1] + 0.25 * b[1]
      ]);
      next.push([
        0.25 * a[0] + 0.75 * b[0],
        0.25 * a[1] + 0.75 * b[1]
      ]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

/**
 * Returns raw global mountain range axis catalog grouped by tier.
 */
export function getAlpTopoMountainRangeCatalog() {
  return {
    tier1: MOUNTAIN_RANGES_TIER1,
    tier2Europe: MOUNTAIN_RANGES_TIER2_EUROPE,
    tier2Global: MOUNTAIN_RANGES_TIER2_GLOBAL
  };
}

let _cachedRangesGeoJson = null;
let _cachedTier1GeoJson = null;
let _cachedTier2GeoJson = null;

function buildRangeFeature(entry, tier, idx) {
  const [name, continent, rawCoords] = entry;
  const smoothCoords = smoothChaikinLine(rawCoords, 2).map(([lon, lat]) => [
    Math.round(lon * 10000) / 10000,
    Math.round(lat * 10000) / 10000
  ]);
  return {
    type: 'Feature',
    id: tier * 1000 + idx,
    properties: {
      name,
      tier,
      continent
    },
    geometry: {
      type: 'LineString',
      coordinates: smoothCoords
    }
  };
}

/**
 * Builds (and caches once) the per-tier GeoJSON FeatureCollection (tier 1 or tier 2).
 */
export function buildAlpTopoMountainRangesTierGeoJson(tier) {
  if (tier === 1) {
    if (_cachedTier1GeoJson) return _cachedTier1GeoJson;
    const features = [];
    for (let i = 0; i < MOUNTAIN_RANGES_TIER1.length; i++) {
      features.push(buildRangeFeature(MOUNTAIN_RANGES_TIER1[i], 1, i));
    }
    _cachedTier1GeoJson = { type: 'FeatureCollection', features };
    return _cachedTier1GeoJson;
  }
  if (_cachedTier2GeoJson) return _cachedTier2GeoJson;
  const t2 = [...MOUNTAIN_RANGES_TIER2_EUROPE, ...MOUNTAIN_RANGES_TIER2_GLOBAL];
  const features = [];
  for (let i = 0; i < t2.length; i++) {
    features.push(buildRangeFeature(t2[i], 2, i));
  }
  _cachedTier2GeoJson = { type: 'FeatureCollection', features };
  return _cachedTier2GeoJson;
}

/**
 * Builds (and caches once) the combined global GeoJSON FeatureCollection of Chaikin-smoothed
 * mountain range axes (190 features across 6 inhabited continents).
 */
export function buildAlpTopoMountainRangesGeoJson() {
  if (_cachedRangesGeoJson) return _cachedRangesGeoJson;
  const t1 = buildAlpTopoMountainRangesTierGeoJson(1).features;
  const t2 = buildAlpTopoMountainRangesTierGeoJson(2).features;
  _cachedRangesGeoJson = {
    type: 'FeatureCollection',
    features: [...t1, ...t2]
  };
  return _cachedRangesGeoJson;
}

/**
 * Builds Atlas-style curved mountain range symbol layers (Tier 1 macro & Tier 2 massifs).
 * Uses strictly offline 'Noto Sans Italic', smooth zoom fade-in/fade-out on text-opacity,
 * dedicated anti-clipping GeoJSON sources (symbol-avoid-edges: false for seamless cross-tile flow),
 * and sits below peaks/POIs/settlements so summits and towns always win collision checks.
 */
export function buildAlpTopoMountainRangeLayers({ P, atVis, themeId = 'day' }) {
  const isNight = themeId === 'night';
  const textColor = (P && P.textMountainRange) || (isNight ? '#cbbda6' : '#3e352d');
  const haloColor = (P && P.haloMountainRange) || (isNight ? 'rgba(14, 19, 24, 0.88)' : 'rgba(246, 243, 235, 0.78)');
  const haloWidth = isNight ? 1.8 : 1.6;
  const t1PeakOp = isNight ? 0.66 : 0.76;
  const t1MidOp = isNight ? 0.64 : 0.74;
  const t2PeakOp = isNight ? 0.64 : 0.74;
  const t2MidOp = isNight ? 0.60 : 0.70;

  return [
    {
      id: 'at-mountain-ranges-t1',
      type: 'symbol',
      source: ALPTOPO_MOUNTAIN_RANGES_T1_SOURCE_ID,
      minzoom: 4,
      maxzoom: 9.2,
      filter: ['==', ['get', 'tier'], 1],
      layout: {
        visibility: atVis,
        'symbol-placement': 'line-center',
        'symbol-avoid-edges': false,
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Italic'],
        'text-transform': 'uppercase',
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.5, 11.0, 6.5, 13.0, 8.8, 15.0],
        'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 4.5, 0.32, 6.5, 0.44, 8.8, 0.58],
        'text-keep-upright': true,
        'text-max-angle': 32,
        'text-pitch-alignment': 'map',
        'text-rotation-alignment': 'map',
        'text-padding': 8
      },
      paint: {
        'text-color': textColor,
        'text-halo-color': haloColor,
        'text-halo-width': haloWidth,
        'text-halo-blur': 1.2,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 0, 5.4, t1PeakOp, 7.6, t1MidOp, 8.8, 0]
      }
    },
    {
      id: 'at-mountain-ranges-t2',
      type: 'symbol',
      source: ALPTOPO_MOUNTAIN_RANGES_T2_SOURCE_ID,
      minzoom: 7.5,
      maxzoom: 13.0,
      filter: ['==', ['get', 'tier'], 2],
      layout: {
        visibility: atVis,
        'symbol-placement': 'line-center',
        'symbol-avoid-edges': false,
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Italic'],
        'text-transform': 'uppercase',
        'text-size': ['interpolate', ['linear'], ['zoom'], 7.8, 10.5, 10.2, 12.6, 12.6, 14.5],
        'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 7.8, 0.28, 10.2, 0.42, 12.6, 0.54],
        'text-keep-upright': true,
        'text-max-angle': 32,
        'text-pitch-alignment': 'map',
        'text-rotation-alignment': 'map',
        'text-padding': 4
      },
      paint: {
        'text-color': textColor,
        'text-halo-color': haloColor,
        'text-halo-width': haloWidth,
        'text-halo-blur': 1.2,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 7.8, 0, 8.7, t2PeakOp, 11.4, t2MidOp, 12.6, 0]
      }
    }
  ];
}
