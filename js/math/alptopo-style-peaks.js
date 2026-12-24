// ViaPeak — Alpska Topo mountain peak MapLibre symbol layers (tiers 3 -> 2 -> 1) (Layer 0, zero imports)

/**
 * Builds Alpska Topo mountain peak symbol layers (`at-peak-tier3`, `at-peak-tier2`, `at-peak-tier1`)
 * with strict sort-key priority band (110..200: below towns, above villages), enlarged dynamic
 * typography (+20%), strong contrasting halos (1.9–2.0 px), and anti-overlap padding.
 */
export function buildAlpTopoPeakLabelLayers({
  P,
  atVis,
  hasNameExpr,
  peakEleNum,
  peakLabelExpr
}) {
  const haloLight = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  const haloStrong = (P && P.haloStrong) || 'rgba(255, 253, 247, 0.94)';
  // Strict sort-key band 110..200 (city 1..15 < town 20..80 < peak 110..200 < village 300..399 < hamlet 400..499)
  const peakSortKeyExpr = ['-', 200, ['/', ['min', ['max', peakEleNum, 0], 9000], 100]];

  return [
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
        'symbol-sort-key': peakSortKeyExpr,
        'icon-image': 'at-peak-2',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.72, 14, 0.86, 16, 0.98],
        'icon-padding': 2,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12.5, 14, 14.5, 16, 16.0],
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
        'text-halo-width': 1.9,
        'text-halo-blur': 0.65
      }
    },
    // Tier 2: prominent named peaks 850–1199 m
    {
      id: 'at-peak-tier2',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 11.2,
      filter: ['all', hasNameExpr, ['>=', peakEleNum, 850], ['<', peakEleNum, 1200]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': peakSortKeyExpr,
        'icon-image': 'at-peak-2',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11.2, 0.74, 14, 0.92, 16, 1.04],
        'icon-padding': 2,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.2, 12.5, 14, 15.0, 16, 16.5],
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
        'text-halo-width': 1.95,
        'text-halo-blur': 0.65
      }
    },
    // Tier 1: dominant named summits >= 1200 m
    {
      id: 'at-peak-tier1',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 10,
      filter: ['all', hasNameExpr, ['>=', peakEleNum, 1200]],
      layout: {
        visibility: atVis,
        'symbol-sort-key': peakSortKeyExpr,
        'icon-image': 'at-peak-1',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.70, 12, 0.80, 14, 0.94, 16, 1.08],
        'icon-padding': 1,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': peakLabelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 12.0, 14, 15.0, 16, 16.5],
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
        'text-halo-width': 2.0,
        'text-halo-blur': 0.7
      }
    }
  ];
}
