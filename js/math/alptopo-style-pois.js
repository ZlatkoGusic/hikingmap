// ViaPeak — Alpska Topo POI symbol MapLibre layer specs (sections 4e–4f) (Layer 0, zero imports)

/**
 * Builds secondary POI layers (`at-poi-detail-minor`, `at-poi-minor`) placed BELOW major
 * alpine POIs and peaks in MapLibre's collision stack so huts, shelters, springs, and peaks win.
 */
export function buildAlpTopoMinorPoiLayers({
  P,
  atVis,
  nameExpr,
  poiMedClasses,
  poiIconExpr,
  poiTextColorExpr,
  poiMinorSortKeyExpr
}) {
  const haloColor = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  return [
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
        'text-padding': 6
      },
      paint: {
        'text-color': poiTextColorExpr,
        'text-halo-color': haloColor,
        'text-halo-width': 1.35,
        'text-halo-blur': 0.55
      }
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
        'text-padding': 6
      },
      paint: {
        'text-color': poiTextColorExpr,
        'text-halo-color': haloColor,
        'text-halo-width': 1.35,
        'text-halo-blur': 0.55
      }
    }
  ];
}

/**
 * Builds major alpine hiking POI layers (`at-poi-detail-major`, `at-poi-major`: huts, shelters,
 * springs, passes, viewpoints, camps, guideposts) with high collision priority and soft terrain halos.
 */
export function buildAlpTopoMajorPoiLayers({
  P,
  atVis,
  nameExpr,
  poiMajorClasses,
  poiIconExpr,
  poiTextColorExpr,
  poiMajorSortKeyExpr
}) {
  const haloColor = (P && P.haloStrong) || 'rgba(255, 253, 247, 0.94)';
  return [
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
        'text-padding': 5
      },
      paint: {
        'text-color': poiTextColorExpr,
        'text-halo-color': haloColor,
        'text-halo-width': 1.5,
        'text-halo-blur': 0.55
      }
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
        'text-padding': 5
      },
      paint: {
        'text-color': poiTextColorExpr,
        'text-halo-color': haloColor,
        'text-halo-width': 1.5,
        'text-halo-blur': 0.55
      }
    }
  ];
}
