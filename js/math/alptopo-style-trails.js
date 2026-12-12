// ViaPeak — Alpska Topo forest track (dots-only) and two-mode hiking trail MapLibre layer specs (zero imports)

/**
 * Single source of truth for hiking trail (`at-trail-*`) line-opacity paint values.
 * Used identically by initial style assembly and live MapLibre `setPaintProperty` toggle
 * (zero drift, zero `setStyle` rebuilds).
 *
 * - Default (`highlighted === false`): casing & yellow highlight at 0; clean dark center/dashes always visible.
 * - Highlighted (`highlighted === true`): full dark relief casing + bright yellow glow underneath dark dashes.
 */
export function getAlpTopoHikingTrailOpacities(highlighted = false) {
  const on = !!highlighted;
  return {
    'at-trail-detail-casing': on ? ['interpolate', ['linear'], ['zoom'], 10, 0.80, 12, 0.72, 14, 0.62] : 0,
    'at-trail-casing': on ? 0.62 : 0,
    'at-trail-detail-highlight': on ? ['interpolate', ['linear'], ['zoom'], 10, 0.92, 12, 0.95, 14, 0.96] : 0,
    'at-trail-highlight': on ? 0.96 : 0,
    'at-trail-detail-center-low': on ? 0.88 : 0.78,
    'at-trail-detail-dash': on ? 0.98 : 0.86,
    'at-trail-dash': on ? 0.98 : 0.86
  };
}

/**
 * Builds Alpska Topo forest track (`at-track-*`, always clean round dots strictly below hiking trails
 * and above contours) and two-mode hiking trail (`at-trail-*`) layers preserving exact draw order,
 * complete trailFilter subclasses, and 3D LOD parity.
 */
export function buildAlpTopoTrailLayers({
  P,
  atVis,
  trailFilter,
  hikingTrailsHighlight = false,
  themeId = 'day'
}) {
  const isNight = themeId === 'night';
  const trackNight = (P && P.trackNight) || { dots: '#9c8c72' };
  const dotsColor = isNight ? trackNight.dots : (P.trackDots || '#6b5a44');
  const trailCasingColor = (P && P.trailCasing) || '#3a2d14';
  const trailOp = getAlpTopoHikingTrailOpacities(hikingTrailsHighlight);

  const trackFilter = ['==', ['get', 'class'], 'track'];
  const trackDotsWidth = ['interpolate', ['linear'], ['zoom'], 12, 1.2, 14, 1.6, 16, 1.95, 18, 2.2];

  return [
    // Forest tracks / Šumski putevi — always clean discrete round dots.
    // Complete Z14 network at [12, 14) via alptopo-detail-trails and native openmaptiles at [14, ∞).
    {
      id: 'at-track-detail-dots',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 12,
      maxzoom: 14,
      filter: trackFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': dotsColor,
        'line-width': trackDotsWidth,
        'line-dasharray': [0.15, 2.3],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.35, 12.6, 0.64]
      }
    },
    {
      id: 'at-track-dots',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 14,
      filter: trackFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': dotsColor,
        'line-width': trackDotsWidth,
        'line-dasharray': [0.15, 2.3],
        'line-opacity': 0.64
      }
    },

    // Hiking trails: continuous from Z10 (3D horizon LOD safe).
    // Default (OFF): discrete dark center/dashes without yellow band or heavy brown casing.
    // Highlighted (ON): reinforced dark relief casing + bright yellow glow (#ffe531) under dark dashes.
    {
      id: 'at-trail-detail-casing',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 14,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': trailCasingColor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 11, 4.4, 12, 5.2, 13, 5.8, 14, 6.4],
        'line-opacity': trailOp['at-trail-detail-casing']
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
        'line-color': trailCasingColor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 5.8, 14, 6.4, 16, 7.4],
        'line-opacity': trailOp['at-trail-casing']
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
        'line-opacity': trailOp['at-trail-detail-highlight']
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
        'line-opacity': trailOp['at-trail-highlight']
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
        'line-opacity': trailOp['at-trail-detail-center-low']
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
        'line-dasharray': [3.4, 2.0],
        'line-opacity': trailOp['at-trail-detail-dash']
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
        'line-dasharray': [3.4, 2.0],
        'line-opacity': trailOp['at-trail-dash']
      }
    }
  ];
}
