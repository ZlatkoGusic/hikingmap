// ViaPeak — Alpska Topo hiking trail, track, road, and railway MapLibre layer specs

import { buildAlpTopoTrailLayers } from './alptopo-style-trails.js';

/**
 * Builds Alpska Topo transportation layers (hiking trails, forest tracks, minor/tertiary/
 * secondary/primary roads, and railways) preserving exact draw order and 3D LOD parity.
 */
export function buildAlpTopoRoadLayers({
  P,
  atVis,
  trailFilter,
  hikingTrailsHighlight = false,
  themeId = 'day'
}) {
  const minorFade = ['interpolate', ['linear'], ['zoom'], 11, 0.78, 11.6, 1.0];
  const tertiaryFade = ['interpolate', ['linear'], ['zoom'], 9, 0.80, 9.6, 1.0];

  return [
    ...buildAlpTopoTrailLayers({ P, atVis, trailFilter, hikingTrailsHighlight, themeId }),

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
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6],
        'line-opacity': minorFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6],
        'line-opacity': minorFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9],
        'line-opacity': minorFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9],
        'line-opacity': minorFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8],
        'line-opacity': tertiaryFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8],
        'line-opacity': tertiaryFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9],
        'line-opacity': tertiaryFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9],
        'line-opacity': tertiaryFade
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.85, 9, 2.45, 11, 3.25, 13, 4.15, 15, 5.4, 17, 7.4]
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.0, 9, 1.4, 11, 1.95, 13, 2.6, 15, 3.7, 17, 5.4]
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
        'line-color': P.railCasing || '#353535',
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
        'line-color': P.railDash || '#ffffff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 14, 1.5],
        'line-dasharray': [3, 3]
      }
    }
  ];
}
