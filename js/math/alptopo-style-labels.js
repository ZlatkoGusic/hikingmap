// ViaPeak — Alpska Topo symbol label MapLibre layer specs (contours, roads, waterways, POIs, peaks, settlements)

import { buildAlpTopoPlaceLabelLayers } from './alptopo-style-labels-places.js';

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

    ...buildAlpTopoPlaceLabelLayers({ P, atVis, nameExpr, hasNameExpr, peakEleNum, peakLabelExpr })
  ];
}
