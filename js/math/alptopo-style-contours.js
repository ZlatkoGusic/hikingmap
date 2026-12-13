// ViaPeak — Alpska Topo elevation-adaptive GPU contour lines & engraved labels (Layer 0, zero imports)

const ELE_NUM_EXPR = ['to-number', ['get', 'ele'], 0];
const POSITIVE_ELE_FILTER = ['>', ELE_NUM_EXPR, 0];

function resolveContourPalette(P, themeId) {
  if (themeId === 'night') {
    const n = (P && P.contourNight) || {};
    return {
      minorValley: n.minorValley || '#6b553b',
      minorMid: n.minorLow || '#7d6040',
      minorRock: n.minorRock || '#636d7c',
      minorIce: n.minorIce || '#567ea3',
      indexValley: n.indexValley || '#987952',
      indexMid: n.indexLow || '#b08657',
      indexRock: n.indexRock || '#8d99ab',
      indexIce: n.indexIce || '#7faed9',
      labelValley: n.labelValley || '#b5936a',
      labelMid: n.labelLow || '#cca170',
      labelRock: n.labelRock || '#aeb9c9',
      labelIce: n.labelIce || '#a3c8eb',
      haloValley: n.haloValley || 'rgba(16, 20, 22, 0.90)',
      haloMid: n.haloLow || 'rgba(18, 21, 24, 0.90)',
      haloRock: n.haloRock || 'rgba(16, 20, 27, 0.90)',
      haloIce: n.haloIce || 'rgba(15, 22, 31, 0.92)'
    };
  }
  return {
    minorValley: (P && P.contourMinorValley) || '#9e8f6b',
    minorMid: (P && P.contourMinor) || '#a6824e',
    minorRock: (P && P.contourMinorRock) || '#7c7e80',
    minorIce: (P && P.contourMinorIce) || '#6c99bf',
    indexValley: (P && P.contourIndexValley) || '#746442',
    indexMid: (P && P.contourIndex) || '#7c592a',
    indexRock: (P && P.contourIndexRock) || '#53565a',
    indexIce: (P && P.contourIndexIce) || '#3b6d9a',
    labelValley: (P && P.contourLabelValley) || '#635434',
    labelMid: (P && P.contourLabel) || '#6b4b1f',
    labelRock: (P && P.contourLabelRock) || '#45484d',
    labelIce: (P && P.contourLabelIce) || '#2d5c86',
    haloValley: (P && P.contourLabelHaloValley) || 'rgba(242, 240, 224, 0.90)',
    haloMid: (P && P.contourLabelHalo) || 'rgba(246, 239, 222, 0.90)',
    haloRock: (P && P.contourLabelHaloRock) || 'rgba(232, 231, 228, 0.90)',
    haloIce: (P && P.contourLabelHaloIce) || 'rgba(242, 248, 254, 0.92)'
  };
}

/**
 * Continuous 4-belt hypsometric contour color ramp aligned with `alptopo-relief-palette.js`:
 * 0–1200 m (warm olive/earth) -> 1200–1900 m (warm sienna/ochre)
 * -> 1900–2700 m (cool mineral slate) -> 2700 m+ (glacier ice-blue).
 */
function buildAdaptiveContourColorExpr(valleyColor, midColor, rockColor, iceColor) {
  return [
    'interpolate',
    ['linear'],
    ELE_NUM_EXPR,
    0, valleyColor,
    1200, midColor,
    1900, rockColor,
    2700, iceColor
  ];
}

/**
 * Builds elevation-adaptive GPU contour line layers (`at-contour-minor` + `at-contour-index`)
 * with clean overview Z10–Z11.5 discipline, crisp Z12–Z15 readability, `ele > 0` filtering,
 * and smooth zoom-only opacity/width curves (MapLibre v6 compliant, no unsupported `pitch` in paint).
 */
export function buildAlpTopoContourLineLayers({ P, atVis, themeId = 'day' }) {
  const c = resolveContourPalette(P, themeId);
  return [
    {
      id: 'at-contour-minor',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      minzoom: 12,
      filter: ['all', ['==', ['get', 'level'], 0], POSITIVE_ELE_FILTER],
      layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': buildAdaptiveContourColorExpr(c.minorValley, c.minorMid, c.minorRock, c.minorIce),
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.38, 13.5, 0.48, 15, 0.58],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.0, 12.8, 0.21, 14.5, 0.35]
      }
    },
    {
      id: 'at-contour-index',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      minzoom: 10,
      filter: ['all', ['>=', ['get', 'level'], 1], POSITIVE_ELE_FILTER],
      layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': buildAdaptiveContourColorExpr(c.indexValley, c.indexMid, c.indexRock, c.indexIce),
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.65, 11.5, 0.72, 12.5, 0.85, 14, 1.02, 15, 1.15],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.15, 11.5, 0.25, 12.5, 0.46, 14.5, 0.58]
      }
    }
  ];
}

/**
 * Builds "engraved" index contour elevation labels (`at-contour-labels`) strictly on `level >= 1`
 * and `ele > 0`, using pre-cached 'Noto Sans Regular', tight `text-max-angle`, generous mid-zoom
 * spacing, and elevation-matched terrain halos.
 */
export function buildAlpTopoContourLabelLayer({ P, atVis, themeId = 'day' }) {
  const c = resolveContourPalette(P, themeId);
  return {
    id: 'at-contour-labels',
    type: 'symbol',
    source: 'contours',
    'source-layer': 'contours',
    minzoom: 12.5,
    filter: ['all', ['>=', ['get', 'level'], 1], POSITIVE_ELE_FILTER],
    layout: {
      visibility: atVis,
      'symbol-placement': 'line',
      'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 12.5, 420, 14.5, 340, 16, 280],
      'text-field': ['to-string', ['get', 'ele']],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9.2, 14.5, 10.0, 16.5, 10.8],
      'text-keep-upright': true,
      'text-max-angle': 22,
      'text-padding': 10
    },
    paint: {
      'text-color': buildAdaptiveContourColorExpr(c.labelValley, c.labelMid, c.labelRock, c.labelIce),
      'text-halo-color': buildAdaptiveContourColorExpr(c.haloValley, c.haloMid, c.haloRock, c.haloIce),
      'text-halo-width': 1.7,
      'text-halo-blur': 0.7
    }
  };
}
