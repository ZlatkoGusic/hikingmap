// ViaPeak — Alpska Topo forest track (dots-only) and two-mode hiking trail MapLibre layer specs (zero imports)

const TRAIL_CENTER_LOW_WIDTH_OFF = ['interpolate', ['linear'], ['zoom'], 10, 0.85, 11.5, 0.90, 12, 0.98, 13, 1.05];
const TRAIL_CENTER_LOW_WIDTH_ON = ['interpolate', ['linear'], ['zoom'], 10, 1.05, 11, 1.15, 12, 1.25, 13, 1.35];
const TRAIL_DETAIL_DASH_WIDTH_OFF = ['interpolate', ['linear'], ['zoom'], 13, 1.05, 14, 1.15];
const TRAIL_DETAIL_DASH_WIDTH_ON = ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60];
const TRAIL_DASH_WIDTH_OFF = ['interpolate', ['linear'], ['zoom'], 13, 1.05, 14, 1.15, 16, 1.25];
const TRAIL_DASH_WIDTH_ON = ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60, 16, 1.85];

const TRAIL_CENTER_LOW_OP_OFF = ['interpolate', ['linear'], ['zoom'], 10, 0.0, 11.4, 0.08, 12, 0.30, 13, 0.44];
const TRAIL_DETAIL_DASH_OP_OFF = ['interpolate', ['linear'], ['zoom'], 13, 0.46, 14, 0.54];
const TRAIL_DASH_OP_OFF = ['interpolate', ['linear'], ['zoom'], 13, 0.46, 14.5, 0.58];

/**
 * Single source of truth for hiking trail (`at-trail-*`) paint properties (`line-opacity`,
 * `line-width`, `line-color`) across initial style assembly and live `setPaintProperty` toggles
 * (zero drift between initial OFF and ON -> OFF, zero `setStyle` rebuilds).
 *
 * - Default (`highlighted === false`): casing & yellow highlight at 0; center/dashes invisible
 *   below Z11.5 then soft graphite (`0.30 -> 0.58` opacity, `0.85 -> 1.25 px`) so relief and
 *   contours breathe cleanly.
 * - Highlighted (`highlighted === true`): full field contrast dark relief casing + yellow glow
 *   + crisp dark dashes already from Z10/Z11.
 */
export function getAlpTopoHikingTrailPaints(highlighted = false, themeId = 'day', P = null) {
  const on = !!highlighted;
  const isNight = themeId === 'night';
  const casingColor = (P && P.trailCasing) || (isNight ? '#14110b' : '#3a2d14');
  const highlightColor = (P && P.trailHighlight) || (isNight ? '#e8c83c' : '#ffe531');
  const centerOnColor = (P && P.trailCenter) || (isNight ? '#12151a' : '#111111');
  const centerOffColor = (P && P.trailCenterOff) || (isNight ? '#8e97a3' : '#3a3e42');
  const activeCenterColor = on ? centerOnColor : centerOffColor;

  return {
    'at-trail-detail-casing': {
      'line-color': casingColor,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 11, 4.4, 12, 5.2, 13, 5.8, 14, 6.4],
      'line-opacity': on ? ['interpolate', ['linear'], ['zoom'], 10, 0.80, 12, 0.72, 14, 0.62] : 0
    },
    'at-trail-casing': {
      'line-color': casingColor,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 5.8, 14, 6.4, 16, 7.4],
      'line-opacity': on ? 0.62 : 0
    },
    'at-trail-detail-highlight': {
      'line-color': highlightColor,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.4, 11, 3.1, 12, 3.8, 13, 4.4, 14, 5.0],
      'line-opacity': on ? ['interpolate', ['linear'], ['zoom'], 10, 0.92, 12, 0.95, 14, 0.96] : 0
    },
    'at-trail-highlight': {
      'line-color': highlightColor,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4.4, 14, 5.0, 16, 5.8],
      'line-opacity': on ? 0.96 : 0
    },
    'at-trail-detail-center-low': {
      'line-color': activeCenterColor,
      'line-width': on ? TRAIL_CENTER_LOW_WIDTH_ON : TRAIL_CENTER_LOW_WIDTH_OFF,
      'line-opacity': on ? 0.88 : TRAIL_CENTER_LOW_OP_OFF
    },
    'at-trail-detail-dash': {
      'line-color': activeCenterColor,
      'line-width': on ? TRAIL_DETAIL_DASH_WIDTH_ON : TRAIL_DETAIL_DASH_WIDTH_OFF,
      'line-opacity': on ? 0.98 : TRAIL_DETAIL_DASH_OP_OFF
    },
    'at-trail-dash': {
      'line-color': activeCenterColor,
      'line-width': on ? TRAIL_DASH_WIDTH_ON : TRAIL_DASH_WIDTH_OFF,
      'line-opacity': on ? 0.98 : TRAIL_DASH_OP_OFF
    }
  };
}

/**
 * Backwards-compatible opacity-only view derived directly from `getAlpTopoHikingTrailPaints`.
 */
export function getAlpTopoHikingTrailOpacities(highlighted = false) {
  const paints = getAlpTopoHikingTrailPaints(highlighted);
  const out = {};
  const ids = Object.keys(paints);
  for (let i = 0; i < ids.length; i++) {
    out[ids[i]] = paints[ids[i]]['line-opacity'];
  }
  return out;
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
  const dotsColor = isNight ? trackNight.dots : ((P && P.trackDots) || '#6b5a44');
  const trailPaints = getAlpTopoHikingTrailPaints(hikingTrailsHighlight, themeId, P);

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
    // Default (OFF): invisible/whisper below Z11.5, then soft graphite dashes without yellow band.
    // Highlighted (ON): reinforced dark relief casing + bright yellow glow under crisp dark dashes.
    {
      id: 'at-trail-detail-casing',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 14,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...trailPaints['at-trail-detail-casing'] }
    },
    {
      id: 'at-trail-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...trailPaints['at-trail-casing'] }
    },
    {
      id: 'at-trail-detail-highlight',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 14,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...trailPaints['at-trail-detail-highlight'] }
    },
    {
      id: 'at-trail-highlight',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...trailPaints['at-trail-highlight'] }
    },
    {
      id: 'at-trail-detail-center-low',
      type: 'line',
      source: 'alptopo-detail-trails',
      minzoom: 10,
      maxzoom: 13,
      filter: trailFilter,
      layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...trailPaints['at-trail-detail-center-low'] }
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
        ...trailPaints['at-trail-detail-dash'],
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
        ...trailPaints['at-trail-dash'],
        'line-dasharray': [3.4, 2.0]
      }
    }
  ];
}
