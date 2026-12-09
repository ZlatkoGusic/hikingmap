// ViaPeak — Alpska Topo hiking trail, track, road, and railway MapLibre layer specs (zero imports)

/**
 * Builds Alpska Topo transportation layers (hiking trails, forest tracks, minor/tertiary/
 * secondary/primary roads, and railways) preserving exact draw order and 3D LOD parity.
 */
export function buildAlpTopoRoadLayers({ P, atVis, trailFilter }) {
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
    },

    // Village & rural roads: minor / unclassified / residential / service (skripta_v6.py casing #4a4a4a + fill #faf8f2)
    // Unified minzoom: 11 across alptopo-detail-roads (Z11..Z14 gap-fill) and native openmaptiles (Z11+) with identical filter & width curve
    {
      id: 'at-road-minor-detail-casing',
      type: 'line',
      source: 'alptopo-detail-roads',
      minzoom: 11,
      maxzoom: 14,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadMinorCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6]
      }
    },
    {
      id: 'at-road-minor-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadMinorCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6]
      }
    },
    {
      id: 'at-road-minor-detail-fill',
      type: 'line',
      source: 'alptopo-detail-roads',
      minzoom: 11,
      maxzoom: 14,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadMinorFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9]
      }
    },
    {
      id: 'at-road-minor-fill',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadMinorFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9]
      }
    },

    // Local / connecting roads: tertiary (skripta_v6.py casing #303030 + fill #ffffff, minzoom: 9, 1.5–1.8px at Z10–Z11)
    // Unified across alptopo-detail-roads (Z10..Z14 gap-fill) and native openmaptiles (Z9+) with identical filter & width curve
    {
      id: 'at-road-tertiary-detail-casing',
      type: 'line',
      source: 'alptopo-detail-roads',
      minzoom: 9,
      maxzoom: 14,
      filter: ['==', ['get', 'class'], 'tertiary'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadSecondaryCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8]
      }
    },
    {
      id: 'at-road-tertiary-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 9,
      filter: ['==', ['get', 'class'], 'tertiary'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadSecondaryCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8]
      }
    },
    {
      id: 'at-road-tertiary-detail-fill',
      type: 'line',
      source: 'alptopo-detail-roads',
      minzoom: 9,
      maxzoom: 14,
      filter: ['==', ['get', 'class'], 'tertiary'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadSecondaryFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9]
      }
    },
    {
      id: 'at-road-tertiary-fill',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 9,
      filter: ['==', ['get', 'class'], 'tertiary'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadSecondaryFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9]
      }
    },

    // Regional roads: secondary (skripta_v6.py casing #303030 + fill #ffffff, minzoom: 7.5 for crisp Z8+ visibility)
    {
      id: 'at-road-secondary-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 7.5,
      filter: ['==', ['get', 'class'], 'secondary'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadSecondaryCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.8, 9, 2.3, 11, 3.0, 13, 4.0, 15, 5.4, 17, 7.4]
      }
    },
    {
      id: 'at-road-secondary-fill',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 7.5,
      filter: ['==', ['get', 'class'], 'secondary'],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadSecondaryFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.0, 9, 1.35, 11, 1.85, 13, 2.55, 15, 3.7, 17, 5.4]
      }
    },

    // Primary / Trunk / Motorway (skripta_v6.py casing #262626 + fill #d99b38, minzoom: 5.5 for Z6–Z8+ visibility)
    {
      id: 'at-road-primary-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 5.5,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadPrimaryCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 8, 2.4, 10, 3.2, 12, 4.2, 15, 6.2, 17, 8.6]
      }
    },
    {
      id: 'at-road-primary-fill',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 5.5,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.roadPrimaryFill,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.0, 8, 1.4, 10, 2.0, 12, 2.75, 15, 4.4, 17, 6.4]
      }
    },

    // Railways
    {
      id: 'at-rail-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
      layout: { visibility: atVis },
      paint: {
        'line-color': '#353535',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 14, 2.6]
      }
    },
    {
      id: 'at-rail-dash',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
      layout: { visibility: atVis },
      paint: {
        'line-color': '#ffffff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 14, 1.5],
        'line-dasharray': [3, 3]
      }
    }
  ];
}
