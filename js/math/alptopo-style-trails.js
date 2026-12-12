// ViaPeak — Alpska Topo hiking trail and forest track MapLibre layer specs (zero imports)

/**
 * Builds Alpska Topo hiking trail (`at-trail-*`) and forest track (`at-track-*`) layers
 * preserving exact draw order and 3D LOD parity.
 */
export function buildAlpTopoTrailLayers({ P, atVis, trailFilter }) {
  return [
    // Hiking trails: continuous from Z10 (3D horizon LOD safe) with reinforced dark relief casing + bright yellow glow (#ffe531) + anti-aliased center
    // Mid-zoom [10, 14) layers read from alptopo-detail-trails; native openmaptiles layers start at Z13 (identical minzoom & trailFilter) so 3D distant LOD tiles never vanish or flicker.
    {
      id: 'at-trail-detail-casing',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 14,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#3a2d14',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 11, 4.4, 12, 5.2, 13, 5.8, 14, 6.4],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.80, 12, 0.72, 14, 0.62]
      }
    },
    {
      id: 'at-trail-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#3a2d14',
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 5.8, 14, 6.4, 16, 7.4],
        'line-opacity': 0.62
      }
    },
    {
      id: 'at-trail-detail-highlight',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 14,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trailHighlight,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.4, 11, 3.1, 12, 3.8, 13, 4.4, 14, 5.0],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.92, 12, 0.95, 14, 0.96]
      }
    },
    {
      id: 'at-trail-highlight',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trailHighlight,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4.4, 14, 5.0, 16, 5.8],
        'line-opacity': 0.96
      }
    },
    {
      id: 'at-trail-detail-center-low',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trailCenter,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.05, 11, 1.15, 12, 1.25, 13, 1.35],
        'line-opacity': 0.88
      }
    },
    {
      id: 'at-trail-detail-dash',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 13,
      maxzoom: 14,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': P.trailCenter,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60],
        'line-dasharray': [3.4, 2.0]
      }
    },
    {
      id: 'at-trail-dash',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': P.trailCenter,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60, 16, 1.85],
        'line-dasharray': [3.4, 2.0]
      }
    },

    // Forest tracks / Makadam (unified minzoom: 11 across detail & native openmaptiles with identical filter & width curve for continuous 2D/3D draping)
    {
      id: 'at-track-detail-casing',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 11,
      maxzoom: 14,
      filter: ['==', ['get', 'class'], 'track'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trackCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 12, 2.35, 13, 2.7, 14, 3.0, 16, 3.6]
      }
    },
    {
      id: 'at-track-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['==', ['get', 'class'], 'track'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trackCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 12, 2.35, 13, 2.7, 14, 3.0, 16, 3.6]
      }
    },
    {
      id: 'at-track-detail-fill',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 11,
      maxzoom: 14,
      filter: ['==', ['get', 'class'], 'track'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trackFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.05, 12, 1.25, 13, 1.45, 14, 1.65, 16, 2.0]
      }
    },
    {
      id: 'at-track-fill',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['==', ['get', 'class'], 'track'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.trackFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.05, 12, 1.25, 13, 1.45, 14, 1.65, 16, 2.0]
      }
    }
  ];
}
