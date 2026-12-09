// ViaPeak — MapLibre sources, raster/vector base layers, and Alpska Topo terrain/water/building/border layers

import { ALPTOPO_DEM_SOURCE, ALPTOPO_VEC_SOURCE } from './constants.js';

/**
 * Builds the MapLibre sources dictionary for ViaPeak (vector, DEM, contours, raster bases, GeoJSON overlays).
 */
export function buildAlpTopoStyleSources({
  vecTilesUrl,
  demTilesUrl,
  terrainDemTilesUrl,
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
    'terrarium-dem': {
      type: 'raster-dem',
      tiles: [demTilesUrl],
      tileSize: ALPTOPO_DEM_SOURCE.tileSize,
      encoding: ALPTOPO_DEM_SOURCE.encoding,
      minzoom: ALPTOPO_DEM_SOURCE.minzoom,
      maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
      attribution: '© Mapzen Terrain'
    },
    // Dedicated raster-dem source for 3D map.setTerrain() sharing the exact same Terrarium URL/offline cache
    // so hillshade ('terrarium-dem') and 3D terrain ('terrain-dem') never contend on the same WebGL DEM texture.
    'terrain-dem': {
      type: 'raster-dem',
      tiles: [terrainDemTilesUrl],
      tileSize: ALPTOPO_DEM_SOURCE.tileSize,
      encoding: ALPTOPO_DEM_SOURCE.encoding,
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
export function buildBaseAndTerrainLayers({ P, vis, vecVis, atVis, nameExpr }) {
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

    // ==================== 3. ALPSKA TOPO GPU ====================
    {
      id: 'at-bg',
      type: 'background',
      layout: { visibility: atVis },
      paint: { 'background-color': P.ground }
    },
    {
      id: 'at-landcover-grass',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'grass'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.demLow, 'fill-opacity': 0.52 }
    },
    {
      id: 'at-landcover-farmland',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'farmland'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.demMid, 'fill-opacity': 0.36 }
    },
    {
      id: 'at-landcover-rock',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['rock', 'sand']]],
      layout: { visibility: atVis },
      paint: { 'fill-color': '#dbd2bc', 'fill-opacity': 0.55 }
    },
    {
      id: 'at-landcover-ice',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'ice'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.demHigh, 'fill-opacity': 0.85 }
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
      paint: { 'fill-color': '#ece4d2', 'fill-opacity': 0.58 }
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
        'line-color': '#4d824b',
        'line-width': 1.1,
        'line-opacity': 0.55,
        'line-dasharray': [4, 3]
      }
    },

    // GPU Terrarium Hillshade (NW 315°, seamless scaling from DEM maxzoom 12 to Z19)
    {
      id: 'at-hillshade',
      type: 'hillshade',
      source: 'terrarium-dem',
      minzoom: 6,
      layout: { visibility: atVis },
      paint: {
        'hillshade-illumination-direction': 315,
        'hillshade-illumination-anchor': 'map',
        'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, 0.36, 10, 0.48, 13, 0.52, 16, 0.44],
        'hillshade-shadow-color': P.hsDark,
        'hillshade-highlight-color': P.demHigh,
        'hillshade-accent-color': P.hsMid
      }
    },

    // GPU Contours from maplibre-contour (20m minor + 100m index, exact skripta_v6.py colors)
    {
      id: 'at-contour-minor',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      minzoom: 12,
      filter: ['==', ['get', 'level'], 0],
      layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': P.contourMinor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.55, 13, 0.72, 15, 0.90],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.36, 12.8, 0.76, 14, 0.88]
      }
    },
    {
      id: 'at-contour-index',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      minzoom: 10,
      filter: ['>=', ['get', 'level'], 1],
      layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': P.contourIndex,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.45, 11, 0.55, 12, 0.95, 13, 1.38, 15, 1.60],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.14, 11, 0.20, 12, 0.58, 13, 0.88, 14, 0.94]
      }
    },

    // Permanent & intermittent water bodies, reservoirs & waterways — strictly ABOVE all landcover/landuse/forest/hillshade/contours
    {
      id: 'at-landuse-water-basin',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['==', ['get', 'class'], 'reservoir'],
      layout: { visibility: atVis },
      paint: { 'fill-color': P.lakeFill, 'fill-opacity': 0.92 }
    },
    {
      id: 'at-water-intermittent-fill',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: [
        'all',
        ['==', ['get', 'intermittent'], 1],
        ['!=', ['get', 'id'], 1223774057],
        ['!=', ['id'], 1223774057]
      ],
      layout: { visibility: atVis },
      paint: {
        'fill-color': '#a1d1ee',
        'fill-opacity': 0.38
      }
    },
    {
      id: 'at-water-intermittent-outline',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'water',
      minzoom: 7,
      filter: [
        'all',
        ['==', ['get', 'intermittent'], 1],
        ['!', ['in', ['get', 'class'], ['literal', ['swimming_pool', 'dock']]]],
        ['!=', ['get', 'id'], 1223774057],
        ['!=', ['id'], 1223774057]
      ],
      layout: { visibility: atVis },
      paint: {
        'line-color': P.lakeOutline,
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 13, 1.05],
        'line-opacity': 0.72,
        'line-dasharray': [3, 2]
      }
    },
    {
      id: 'at-water-fill',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: [
        'all',
        ['!=', ['get', 'intermittent'], 1],
        ['!=', ['get', 'id'], 1223774057],
        ['!=', ['id'], 1223774057]
      ],
      layout: { visibility: atVis },
      paint: {
        'fill-color': P.lakeFill,
        'fill-opacity': 1
      }
    },
    {
      id: 'at-water-outline',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'water',
      minzoom: 7,
      filter: [
        'all',
        ['!=', ['get', 'intermittent'], 1],
        ['!', ['in', ['get', 'class'], ['literal', ['swimming_pool', 'dock']]]],
        ['!=', ['get', 'id'], 1223774057],
        ['!=', ['id'], 1223774057]
      ],
      layout: { visibility: atVis },
      paint: { 'line-color': P.lakeOutline, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.55, 13, 1.25] }
    },
    {
      id: 'at-waterway-stream',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      minzoom: 11.5,
      filter: ['in', ['get', 'class'], ['literal', ['stream', 'ditch', 'drain']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.riverMinor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 0.65, 14, 1.25, 16, 1.7]
      }
    },
    {
      id: 'at-waterway-river',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      minzoom: 8,
      filter: ['in', ['get', 'class'], ['literal', ['river', 'canal']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.riverMajor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 11, 1.5, 14, 2.6, 16, 3.6]
      }
    },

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
        'line-color': '#786248',
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.1, 10, 2.0],
        'line-opacity': 0.72,
        'line-dasharray': [5, 2.5, 1.5, 2.5]
      }
    }
  ];
}
