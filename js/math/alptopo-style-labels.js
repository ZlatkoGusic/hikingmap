// ViaPeak — Alpska Topo symbol label MapLibre layer specs (contours, roads, waterways, POIs, peaks, settlements) (zero imports)

/**
 * Builds all Alpska Topo symbol & typography layers (sections 4a–4l) in exact priority order.
 */
export function buildAlpTopoLabelLayers({ P, atVis, exprs }) {
  const {
    nameExpr,
    hasNameExpr,
    peakEleNum,
    peakLabelExpr,
    poiMajorClasses,
    poiMedClasses,
    poiIconExpr,
    poiTextColorExpr,
    poiMajorSortKeyExpr,
    poiMinorSortKeyExpr
  } = exprs;

  return [
    // ==================== 4. ALPSKA TOPO LABELS (EXACT EXISTING ZOOM TIERS + UPRIGHT NOTO SANS) ====================
    // 4a) 100m Index Contour Elevation Numbers (<= 500 m scale: Z_L >= 13.5 => Z_ML >= 12.5)
    {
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
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9.0, 14.5, 9.6, 16.5, 10.2],
        'text-keep-upright': true,
        'text-max-angle': 30,
        'text-padding': 8
      },
      paint: {
        'text-color': P.contourLabel,
        'text-halo-color': 'rgba(243, 239, 220, 0.88)',
        'text-halo-width': 1.4
      }
    },

    // 4a2) Junction-to-junction road & trail segment distance labels (red m/km text along trails/tracks, Z >= 13)
    {
      id: 'at-road-seg-dist',
      type: 'symbol',
      source: 'alptopo-seg-distances',
      minzoom: 13,
      layout: {
        visibility: atVis,
        'symbol-placement': 'line-center',
        'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 50],
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 14.5, 11.5, 16, 12.5],
        'text-keep-upright': true,
        'text-rotation-alignment': 'map',
        'text-pitch-alignment': 'viewport',
        'text-max-angle': 35,
        'text-offset': [0, -0.75],
        'text-padding': 18
      },
      paint: {
        'text-color': '#c62828',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.8,
        'text-halo-blur': 0.3
      }
    },

    // 4b) Rivers (<= 2 km scale: Z_ML >= 10.5) & Streams (<= 500 m scale: Z_ML >= 12.6)
    {
      id: 'at-waterway-river-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      minzoom: 10.5,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['river', 'canal']]], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-placement': 'line',
        'symbol-spacing': 340,
        'text-field': nameExpr,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 10.4, 13, 11.4, 16, 12.8],
        'text-keep-upright': true,
        'text-max-angle': 35,
        'text-padding': 10
      },
      paint: { 'text-color': P.textRiver }
    },
    {
      id: 'at-waterway-stream-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      minzoom: 12.6,
      filter: ['all', ['==', ['get', 'class'], 'stream'], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-placement': 'line',
        'symbol-spacing': 360,
        'text-field': nameExpr,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12.6, 9.6, 15, 10.8],
        'text-keep-upright': true,
        'text-max-angle': 35,
        'text-padding': 10
      },
      paint: { 'text-color': P.textStream }
    },

    // 4c) Lakes (<= 5 km scale: Z_ML >= 9.5)
    {
      id: 'at-water-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'water_name',
      minzoom: 9.5,
      filter: ['all', hasNameExpr, ['!=', nameExpr, 'Bačevo']],
      layout: {
        visibility: atVis,
        'text-field': nameExpr,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 11.4, 12, 12.8, 15, 14.6],
        'text-max-width': 8,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 12
      },
      paint: { 'text-color': P.textLake }
    },

    // 4d) Localities (<= 200 m scale: Z_ML >= 13.8)
    {
      id: 'at-place-locality',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 13.8,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['locality', 'isolated_dwelling']]], hasNameExpr],
      layout: {
        visibility: atVis,
        'text-field': nameExpr,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13.8, 10.4, 16, 11.4],
        'text-max-width': 9,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 8
      },
      paint: { 'text-color': P.textLocality }
    },

    // 4e) Secondary POIs (visible from ~1 km scale: Z_ML >= 12 via alptopo-detail-pois, handing off seamlessly to openmaptiles at Z14)
    {
      id: 'at-poi-detail-minor',
      type: 'symbol',
      source: 'alptopo-detail-pois',
      minzoom: 12,
      maxzoom: 14,
      filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMedClasses]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': poiMinorSortKeyExpr,
        'icon-image': poiIconExpr,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.68, 14, 0.85],
        'icon-padding': 2,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.8, 14, 10.6],
        'text-offset': [0, 1.4],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 4
      },
      paint: { 'text-color': poiTextColorExpr }
    },
    {
      id: 'at-poi-minor',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 14,
      filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMedClasses]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': poiMinorSortKeyExpr,
        'icon-image': poiIconExpr,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.85, 16, 0.98],
        'icon-padding': 2,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.6, 16, 11.4],
        'text-offset': [0, 1.4],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 4
      },
      paint: { 'text-color': poiTextColorExpr }
    },

    // 4f) Major Hiking POIs (huts, shelters, springs, viewpoints, camps, guideposts — visible from ~1 km scale: Z_ML >= 12)
    {
      id: 'at-poi-detail-major',
      type: 'symbol',
      source: 'alptopo-detail-pois',
      minzoom: 12,
      maxzoom: 14,
      filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMajorClasses]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': poiMajorSortKeyExpr,
        'icon-image': poiIconExpr,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.72, 14, 0.90],
        'icon-padding': 1,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.2, 14, 11.2],
        'text-offset': [0, 1.55],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 3
      },
      paint: { 'text-color': poiTextColorExpr }
    },
    {
      id: 'at-poi-major',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 14,
      filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMajorClasses]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': poiMajorSortKeyExpr,
        'icon-image': poiIconExpr,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.90, 16, 1.05],
        'icon-padding': 1,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11.2, 16, 12.0],
        'text-offset': [0, 1.55],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 3
      },
      paint: { 'text-color': poiTextColorExpr }
    },

    // 4g) Hamlets & Suburbs (<= 1 km scale: Z_ML >= 11.6)
    {
      id: 'at-place-hamlet',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 11.6,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['hamlet', 'suburb']]], hasNameExpr],
      layout: {
        visibility: atVis,
        'icon-image': 'at-hamlet-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11.6, 0.85, 15, 1.05],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 11.4, 14, 12.8, 17, 14.0],
        'text-offset': [0, 0.72],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 10
      },
      paint: { 'text-color': P.textHamlet }
    },

    // 4h) Mountain Peaks — All peaks visible by ~1 km scale (Z_ML >= 12), prominent summits even earlier, ~1.8x crisp 2x icons
    // Tier 3 (<= 1 km: Z_ML >= 12): all remaining named peaks & spot elevations
    {
      id: 'at-peak-tier3',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 12,
      filter: ['all', ['<', peakEleNum, 850], ['any', hasNameExpr, ['>', peakEleNum, 0]]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['-', 10000, peakEleNum],
        'icon-image': 'at-peak-2',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.70, 14, 0.84, 16, 0.96],
        'icon-padding': 1,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.6, 15, 11.8, 17, 12.4],
        'text-offset': [0, 1.05],
        'text-anchor': 'top',
        'text-max-width': 8,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 4
      },
      paint: { 'text-color': P.textPeak }
    },
    // Tier 2 (<= 1.2 km: Z_ML >= 11.6): prominent named peaks 850–1199 m
    {
      id: 'at-peak-tier2',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 11.6,
      filter: ['all', hasNameExpr, ['>=', peakEleNum, 850], ['<', peakEleNum, 1200]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['-', 10000, peakEleNum],
        'icon-image': 'at-peak-2',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11.6, 0.72, 12, 0.76, 14, 0.90, 16, 1.02],
        'icon-padding': 1,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 10.6, 14, 11.6, 17, 12.6],
        'text-offset': [0, 1.05],
        'text-anchor': 'top',
        'text-max-width': 8,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 4
      },
      paint: { 'text-color': P.textPeak }
    },
    // Tier 1 (<= 2 km: Z_ML >= 10.5): dominant named summits >= 1200 m
    {
      id: 'at-peak-tier1',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 10.5,
      filter: ['all', hasNameExpr, ['>=', peakEleNum, 1200]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['-', 10000, peakEleNum],
        'icon-image': 'at-peak-1',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.68, 12, 0.78, 14, 0.92, 16, 1.05],
        'icon-padding': 1,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11.2, 13, 12.2, 16, 13.4],
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 5
      },
      paint: { 'text-color': P.textPeak }
    },

    // 4i) Villages (<= 5 km scale: Z_ML >= 9.5)
    {
      id: 'at-place-village',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 9.5,
      filter: ['all', ['==', ['get', 'class'], 'village'], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['to-number', ['get', 'rank'], 50],
        'icon-image': 'at-village-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.85, 14, 1.1],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 12.0, 12, 13.4, 15, 15.0, 17, 16.0],
        'text-offset': [0, 0.78],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 14
      },
      paint: { 'text-color': P.textVillage }
    },

    // 4j) Towns (major rank <= 8 at <= 10 km: Z_ML >= 8.5; all towns at <= 5 km: Z_ML >= 9.5)
    {
      id: 'at-place-town-all',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 9.5,
      filter: ['all', ['==', ['get', 'class'], 'town'], ['>', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['to-number', ['get', 'rank'], 30],
        'icon-image': 'at-town-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.9, 14, 1.15],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 14.2, 12, 16.0, 15, 17.8, 17, 19.0],
        'text-offset': [0, 0.85],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 14
      },
      paint: { 'text-color': P.textTown }
    },
    {
      id: 'at-place-town-major',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 8.5,
      filter: ['all', ['==', ['get', 'class'], 'town'], ['<=', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['to-number', ['get', 'rank'], 10],
        'icon-image': 'at-town-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 8.5, 0.88, 13, 1.12],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 8.5, 14.0, 11, 15.6, 14, 17.4, 17, 19.0],
        'text-offset': [0, 0.85],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 14
      },
      paint: { 'text-color': P.textTown }
    },

    // 4k) Cities (highest settlement priority at every zoom)
    {
      id: 'at-place-city',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 4,
      filter: ['all', ['==', ['get', 'class'], 'city'], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['to-number', ['get', 'rank'], 5],
        'icon-image': 'at-city-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.85, 10, 1.05, 15, 1.2],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 14.8, 9, 17.2, 13, 19.6, 17, 21.8],
        'text-offset': [0, 0.92],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 14
      },
      paint: { 'text-color': P.textCity }
    },

    // 4l) Countries (>= 20 km scale: Z_ML <= 8.5)
    {
      id: 'at-place-country',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 2,
      maxzoom: 8.5,
      filter: ['all', ['==', ['get', 'class'], 'country'], hasNameExpr],
      layout: {
        visibility: atVis,
        'text-field': ['upcase', nameExpr],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13.5, 6, 14.8, 8, 16.0],
        'text-letter-spacing': 0.14,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 20
      },
      paint: { 'text-color': P.textCountry }
    }
  ];
}
