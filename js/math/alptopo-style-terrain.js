// ViaPeak — Alpska Topo GPU terrain, hillshade, contour, water, building, and border layers

import { buildAlpTopoContourLineLayers } from './alptopo-style-contours.js';
import { buildAlpTopoWaterLayers } from './alptopo-style-water.js';

/**
 * Builds Alpska Topo section 3 layers (landcover, parks, hillshade, contours,
 * water bodies/waterways, buildings, and national borders) in exact draw order.
 */
export function buildAlpTopoTerrainLayers({ P, atVis, themeId = 'day' }) {
  return [
    // ==================== 3. ALPSKA TOPO GPU ====================
    {
      id: 'at-bg',
      type: 'background',
      layout: { visibility: atVis },
      paint: { 'background-color': P.ground }
    },
    {
      id: 'at-relief',
      type: 'raster',
      source: 'alptopo-relief',
      minzoom: 6,
      layout: { visibility: atVis },
      paint: {
        'raster-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.85, 7, 0.94, 15, 0.92],
        'raster-fade-duration': 120,
        'raster-resampling': 'linear'
      }
    },
    {
      id: 'at-landcover-grass',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'grass'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.demLow, 'fill-opacity': 0.16 }
    },
    {
      id: 'at-landcover-farmland',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'farmland'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.demMid, 'fill-opacity': 0.20 }
    },
    {
      id: 'at-landcover-rock',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['rock', 'sand']]],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.landcoverRock, 'fill-opacity': 0.24 }
    },
    {
      id: 'at-landcover-ice',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'ice'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.landcoverIce, 'fill-opacity': 0.28 }
    },
    {
      id: 'at-forest',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wood'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.forest, 'fill-opacity': P.forestOpacity }
    },
    {
      id: 'at-landcover-wetland',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wetland'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.wetlandWater, 'fill-opacity': 0.42 }
    },
    {
      id: 'at-landuse-residential',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.residentialFill || '#ece4d2', 'fill-opacity': 0.58 }
    },
    {
      id: 'at-park-fill',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      layout: { visibility: atVis },
      paint: { 'fill-color': P.forest, 'fill-opacity': 0.14 }
    },
    {
      id: 'at-park-outline',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'park',
      minzoom: 9,
      layout: { visibility: atVis },
      paint: {
        'line-color': P.parkOutline || '#4d824b',
        'line-width': 1.1,
        'line-opacity': 0.55,
        'line-dasharray': [4, 3]
      }
    },

    // Elevation-adaptive GPU contours from maplibre-contour (20m minor + 100m index)
    ...buildAlpTopoContourLineLayers({ P, atVis, themeId }),

    // Hydrography v2: waterways strictly below opaque reservoirs, intermittent lakes & permanent water bodies
    ...buildAlpTopoWaterLayers({ atVis, themeId }),

    // Buildings (skripta_v6.py OSM_C)
    {
      id: 'at-buildings',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 12.5,
      layout: { visibility: atVis },
      paint: {
        'fill-color': P.buildingFill,
        'fill-outline-color': P.buildingOutline,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0.45, 13.5, 0.92]
      }
    },

    // National & regional borders
    {
      id: 'at-boundary-country',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      layout: { visibility: atVis, 'line-join': 'round' },
      paint: {
        'line-color': P.borderCountry || '#786248',
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.1, 10, 2.0],
        'line-opacity': 0.72,
        'line-dasharray': [5, 2.5, 1.5, 2.5]
      }
    }
  ];
}
