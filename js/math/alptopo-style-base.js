// ViaPeak — MapLibre sources, raster/vector base layers, and Alpska Topo terrain/water/building/border layers

import { ALPTOPO_DEM_SOURCE, ALPTOPO_VEC_SOURCE } from './constants.js';
import { buildAlpTopoTerrainLayers } from './alptopo-style-terrain.js';
import {
  ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG,
  buildAlpTopoMountainRangesTierGeoJson
} from './alptopo-style-ranges.js';

/**
 * Builds the MapLibre sources dictionary for ViaPeak (vector, DEM, contours, raster bases, GeoJSON overlays).
 */
export function buildAlpTopoStyleSources({
  vecTilesUrl,
  demTilesUrl,
  terrainDemTilesUrl,
  reliefTilesUrl,
  contourTilesUrl
}) {
  return {
    openmaptiles: {
      type: 'vector',
      tiles: [vecTilesUrl],
      minzoom: 0,
      maxzoom: ALPTOPO_VEC_SOURCE.maxzoom,
      attribution: '© OpenFreeMap · © OpenStreetMap'
    },
    // Mid-zoom detail GeoJSON feeds populated from cached Z13/Z14 MVT tiles so hiking trails appear
    // continuously from Z10 (including 3D horizon LOD) and all Z14 POIs appear from Z12 (~1 km), handing off cleanly to openmaptiles.
    'alptopo-detail-trails': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    },
    'alptopo-detail-roads': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    },
    'alptopo-detail-pois': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    },
    // Dynamic worldwide junction-to-junction road & trail segment distance labels (red m/km text along paths/tracks)
    'alptopo-seg-distances': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    },
    // Offline global atlas mountain range axes split by tier with low maxzoom + buffer: 512
    // so zero polylines are clipped across tile borders (guarantees exactly 1 curved label per massif)
    [ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t1.id]: {
      type: 'geojson',
      data: buildAlpTopoMountainRangesTierGeoJson(1),
      maxzoom: ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t1.maxzoom,
      buffer: ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t1.buffer,
      tolerance: ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t1.tolerance
    },
    [ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t2.id]: {
      type: 'geojson',
      data: buildAlpTopoMountainRangesTierGeoJson(2),
      maxzoom: ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t2.maxzoom,
      buffer: ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t2.buffer,
      tolerance: ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG.t2.tolerance
    },
    // Dedicated raster-dem source for 3D map.setTerrain() sharing the exact same Terrarium URL/offline cache
    'terrain-dem': {
      type: 'raster-dem',
      tiles: [terrainDemTilesUrl || demTilesUrl],
      tileSize: ALPTOPO_DEM_SOURCE.tileSize,
      encoding: ALPTOPO_DEM_SOURCE.encoding,
      minzoom: ALPTOPO_DEM_SOURCE.minzoom,
      maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
      attribution: '© Mapzen Terrain'
    },
    // Local hypsometric + cliff raster relief derived from the exact same cached Terrarium DEM tiles (0 extra network)
    'alptopo-relief': {
      type: 'raster',
      tiles: [reliefTilesUrl || 'alptopo-relief://{z}/{x}/{y}'],
      tileSize: ALPTOPO_DEM_SOURCE.tileSize,
      minzoom: ALPTOPO_DEM_SOURCE.minzoom,
      maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
      attribution: '© Mapzen Terrain'
    },
    contours: {
      type: 'vector',
      tiles: [contourTilesUrl],
      minzoom: 10,
      maxzoom: 15
    },
    'base-topo': {
      type: 'raster',
      tiles: ['hike-raster://topo/{z}/{x}/{y}'],
      tileSize: 256,
      maxzoom: 17,
      attribution: '© OpenStreetMap, SRTM | © OpenTopoMap'
    },
    'base-street': {
      type: 'raster',
      tiles: ['hike-raster://street/{z}/{x}/{y}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap'
    },
    'base-sat': {
      type: 'raster',
      tiles: ['hike-raster://sat/{z}/{x}/{y}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Tiles © Esri'
    },
    'overlay-trails': {
      type: 'raster',
      tiles: ['hike-raster://trails/{z}/{x}/{y}'],
      tileSize: 256,
      maxzoom: 18,
      attribution: '© Waymarked Trails'
    },
    'hike-overlays': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    },
    'hike-radius': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    }
  };
}

/**
 * Builds background, raster base layers, clean offline vector base layer, and Alpska Topo
 * landcover, hillshade, contour, water, building, and country border layers in exact draw order.
 */
export function buildBaseAndTerrainLayers({ P, vis, vecVis, atVis, nameExpr, themeId = 'day' }) {
  return [
    // ==================== 0. BACKGROUND ====================
    {
      id: 'app-bg',
      type: 'background',
      paint: { 'background-color': P.ground }
    },

    // ==================== 1. RASTER BASE LAYERS (Topo, Street, Satelit) ====================
    {
      id: 'base-topo-layer',
      type: 'raster',
      source: 'base-topo',
      layout: { visibility: vis('topo') },
      paint: { 'raster-fade-duration': 0 }
    },
    {
      id: 'base-street-layer',
      type: 'raster',
      source: 'base-street',
      layout: { visibility: vis('street') },
      paint: { 'raster-fade-duration': 0 }
    },
    {
      id: 'base-sat-layer',
      type: 'raster',
      source: 'base-sat',
      layout: { visibility: vis('sat') },
      paint: { 'raster-fade-duration': 0 }
    },

    // ==================== 2. CLEAN VECTOR BASE LAYER (Vektor Offline) ====================
    {
      id: 'vec-bg',
      type: 'background',
      layout: { visibility: vecVis },
      paint: { 'background-color': '#eef1e9' }
    },
    {
      id: 'vec-landcover-wood',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wood'],
      layout: { visibility: vecVis },
      paint: { 'fill-color': '#cbe2bc', 'fill-opacity': 0.85 }
    },
    {
      id: 'vec-landcover-grass',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland']]],
      layout: { visibility: vecVis },
      paint: { 'fill-color': '#dcebc8', 'fill-opacity': 0.65 }
    },
    {
      id: 'vec-landuse-res',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
      layout: { visibility: vecVis },
      paint: { 'fill-color': '#e2e0d7', 'fill-opacity': 0.7 }
    },
    {
      id: 'vec-water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      layout: { visibility: vecVis },
      paint: { 'fill-color': '#8cc4e8', 'fill-outline-color': '#6daed9' }
    },
    {
      id: 'vec-waterway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#5da6d6',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 2.2]
      }
    },
    {
      id: 'vec-roads-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
      layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], 'path', '#8d5b34', 'track', '#9c7c58', '#ffffff'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 15, 2.2]
      }
    },
    {
      id: 'vec-roads-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
      layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#e59a3a', 'primary', '#f2bd57', '#ffffff'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 12, 2.6, 16, 5.5]
      }
    },
    {
      id: 'vec-places',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'hamlet']]],
      layout: {
        visibility: vecVis,
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 12, 14, 15, 16],
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport'
      },
      paint: { 'text-color': '#1f2937', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 }
    },

    ...buildAlpTopoTerrainLayers({ P, atVis, themeId })
  ];
}
