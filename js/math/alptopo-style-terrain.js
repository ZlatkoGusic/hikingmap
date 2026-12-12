// ViaPeak — Alpska Topo GPU terrain, hillshade, contour, water, building, and border layers (zero imports)

/**
 * Builds Alpska Topo section 3 layers (landcover, parks, hillshade, contours,
 * water bodies/waterways, buildings, and national borders) in exact draw order.
 */
export function buildAlpTopoTerrainLayers({ P, atVis }) {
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

    // Subtle GPU Terrarium micro-hillshade (preserves Z13–Z17 crispness without double-darkening at-relief)
    {
      id: 'at-hillshade',
      type: 'hillshade',
      source: 'terrarium-dem',
      minzoom: 6,
      layout: { visibility: atVis },
      paint: {
        'hillshade-illumination-direction': 315,
        'hillshade-illumination-anchor': 'map',
        'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, 0.16, 10, 0.20, 13, 0.22, 16, 0.18],
        'hillshade-shadow-color': P.hsDark,
        'hillshade-highlight-color': P.hsHighlight,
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
