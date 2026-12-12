// ViaPeak — Alpska Topo elevation-adaptive GPU contour lines & elevation labels (Layer 0, zero imports)

const ELE_NUM_EXPR = ['to-number', ['get', 'ele'], 0];

function resolveContourPalette(P, themeId) {
  if (themeId === 'night') {
    const n = (P && P.contourNight) || {};
    return {
      minorLow: n.minorLow || '#6e5c3e',
      minorRock: n.minorRock || '#64686e',
      minorIce: n.minorIce || '#52789a',
      indexLow: n.indexLow || '#9a8055',
      indexRock: n.indexRock || '#8d9299',
      indexIce: n.indexIce || '#7ca9d1',
      labelLow: n.labelLow || '#b59c72',
      labelRock: n.labelRock || '#adb2b8',
      labelIce: n.labelIce || '#9ec4e6',
      haloLow: n.haloLow || 'rgba(18, 22, 26, 0.90)',
      haloRock: n.haloRock || 'rgba(18, 22, 28, 0.90)',
      haloIce: n.haloIce || 'rgba(16, 22, 30, 0.92)'
    };
  }
  return {
    minorLow: (P && P.contourMinor) || '#a6864c',
    minorRock: (P && P.contourMinorRock) || '#7d7b76',
    minorIce: (P && P.contourMinorIce) || '#6897bf',
    indexLow: (P && P.contourIndex) || '#785826',
    indexRock: (P && P.contourIndexRock) || '#504f4c',
    indexIce: (P && P.contourIndexIce) || '#386b99',
    labelLow: (P && P.contourLabel) || '#6d4f20',
    labelRock: (P && P.contourLabelRock) || '#464542',
    labelIce: (P && P.contourLabelIce) || '#2f5d87',
    haloLow: (P && P.contourLabelHalo) || 'rgba(248, 245, 236, 0.90)',
    haloRock: (P && P.contourLabelHaloRock) || 'rgba(244, 244, 242, 0.90)',
    haloIce: (P && P.contourLabelHaloIce) || 'rgba(246, 250, 255, 0.92)'
  };
}

function buildAdaptiveContourColorExpr(lowColor, rockColor, iceColor) {
  return [
    'interpolate',
    ['linear'],
    ELE_NUM_EXPR,
    1850, lowColor,
    2250, rockColor,
    2850, rockColor,
    3200, iceColor
  ];
}

/**
 * Builds elevation-adaptive GPU contour line layers (`at-contour-minor` + `at-contour-index`)
 * transitioning smoothly from warm earth-ochre lowlands (<=1850 m) to mineral rock (2250–2850 m)
 * and glacial ice-blue snowfields (>=3200 m).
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
      filter: ['==', ['get', 'level'], 0],
      layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': buildAdaptiveContourColorExpr(c.minorLow, c.minorRock, c.minorIce),
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.55, 13.5, 0.70, 15, 0.85],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.35, 13, 0.48, 14.5, 0.58]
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
        'line-color': buildAdaptiveContourColorExpr(c.indexLow, c.indexRock, c.indexIce),
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.05, 12, 1.22, 13.5, 1.40, 15, 1.55],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.72, 12, 0.79, 14, 0.86]
      }
    }
  ];
}

/**
 * Builds elevation-adaptive index contour label layer (`at-contour-labels`) using pre-cached
 * 'Noto Sans Regular' with soft halos matched to lowland/rock/glacier terrain luminance.
 */
export function buildAlpTopoContourLabelLayer({ P, atVis, themeId = 'day' }) {
  const c = resolveContourPalette(P, themeId);
  return {
    id: 'at-contour-labels',
    type: 'symbol',
    source: 'contours',
    'source-layer': 'contours',
    minzoom: 12.5,
    filter: ['>=', ['get', 'level'], 1],
    layout: {
      visibility: atVis,
      'symbol-placement': 'line',
      'symbol-spacing': 320,
      'text-field': ['to-string', ['get', 'ele']],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9.5, 14.5, 10.2, 16.5, 11.0],
      'text-keep-upright': true,
      'text-max-angle': 30,
      'text-padding': 8
    },
    paint: {
      'text-color': buildAdaptiveContourColorExpr(c.labelLow, c.labelRock, c.labelIce),
      'text-halo-color': buildAdaptiveContourColorExpr(c.haloLow, c.haloRock, c.haloIce),
      'text-halo-width': 1.6,
      'text-halo-blur': 0.5
    }
  };
}
