// ViaPeak — Alpska Topo peak and settlement MapLibre symbol layers (sections 4g–4l) (zero imports)

/**
 * Builds the hamlet & suburb label layer (`at-place-hamlet`) with soft terrain halo.
 * Placed below major alpine POIs and peaks so huts, springs, and summits win collisions.
 */
export function buildAlpTopoHamletLabelLayer({ P, atVis, nameExpr, hasNameExpr }) {
  const haloLight = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  return {
    id: 'at-place-hamlet',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'place',
    minzoom: 11.6,
    filter: ['all', ['in', ['get', 'class'], ['literal', ['hamlet', 'suburb']]], hasNameExpr],
    layout: {
      visibility: atVis,
      'symbol-sort-key': ['to-number', ['get', 'rank'], 70],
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
      'text-padding': 12
    },
    paint: {
      'text-color': P.textHamlet,
      'text-halo-color': haloLight,
      'text-halo-width': 1.5,
      'text-halo-blur': 0.65
    }
  };
}

/**
 * Builds Alpska Topo symbol layers for mountain peaks (tiers 3 -> 2 -> 1),
 * villages, towns, cities, and countries with soft terrain halos and generous collision padding.
 */
export function buildAlpTopoPlaceLabelLayers({
  P,
  atVis,
  nameExpr,
  hasNameExpr,
  peakEleNum,
  peakLabelExpr
}) {
  const haloLight = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  const haloStrong = (P && P.haloStrong) || 'rgba(255, 253, 247, 0.94)';

  return [
    // 4h) Mountain Peaks — All peaks visible by ~1 km scale (Z_ML >= 12), prominent summits earlier
    // Generous text-padding prevents adjacent high-alpine peak overlaps (e.g. Lupoglav 2102 m / 2047 m)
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
        'icon-padding': 2,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.4, 15, 11.6, 17, 12.2],
        'text-offset': [0, 1.05],
        'text-anchor': 'top',
        'text-max-width': 8,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 9
      },
      paint: {
        'text-color': P.textPeak,
        'text-halo-color': haloLight,
        'text-halo-width': 1.55,
        'text-halo-blur': 0.65
      }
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
        'icon-padding': 2,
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
        'text-padding': 10
      },
      paint: {
        'text-color': P.textPeak,
        'text-halo-color': haloStrong,
        'text-halo-width': 1.65,
        'text-halo-blur': 0.65
      }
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
        'text-padding': 12
      },
      paint: {
        'text-color': P.textPeak,
        'text-halo-color': haloStrong,
        'text-halo-width': 1.75,
        'text-halo-blur': 0.7
      }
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
        'text-padding': 16
      },
      paint: {
        'text-color': P.textVillage,
        'text-halo-color': haloStrong,
        'text-halo-width': 1.65,
        'text-halo-blur': 0.7
      }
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
        'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 14.0, 12, 15.8, 15, 17.6, 17, 18.8],
        'text-offset': [0, 0.85],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 16
      },
      paint: {
        'text-color': P.textTown,
        'text-halo-color': haloStrong,
        'text-halo-width': 1.85,
        'text-halo-blur': 0.75
      }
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
        'text-size': ['interpolate', ['linear'], ['zoom'], 8.5, 13.8, 11, 15.4, 14, 17.2, 17, 18.8],
        'text-offset': [0, 0.85],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 16
      },
      paint: {
        'text-color': P.textTown,
        'text-halo-color': haloStrong,
        'text-halo-width': 1.9,
        'text-halo-blur': 0.75
      }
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
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 14.8, 9, 17.0, 13, 19.4, 17, 21.6],
        'text-offset': [0, 0.92],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 16
      },
      paint: {
        'text-color': P.textCity,
        'text-halo-color': haloStrong,
        'text-halo-width': 2.0,
        'text-halo-blur': 0.8
      }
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
      paint: {
        'text-color': P.textCountry,
        'text-halo-color': haloLight,
        'text-halo-width': 1.8,
        'text-halo-blur': 0.8
      }
    }
  ];
}
